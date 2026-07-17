"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { SynergyNode, SynergyEdge } from "@/lib/types";

// ── Group → colour palette (dark-friendly, saturated) ──────────────────────
const GROUP_COLORS: Record<string, string> = {
  Commander: "#f59e0b",
  Ramp: "#22c55e",
  Draw: "#3b82f6",
  Removal: "#ef4444",
  Interaction: "#f97316",
  Lands: "#a3a3a3",
  Payoffs: "#a855f7",
  Tribal: "#ec4899",
  Combo: "#14b8a6",
  Other: "#64748b",
};

function groupColor(group: string): string {
  return GROUP_COLORS[group] ?? GROUP_COLORS.Other;
}

const EDGE_TYPE_COLORS: Record<string, string> = {
  combo: "#14b8a6",
  subtype: "#ec4899",
  keyword: "#3b82f6",
};

function edgeColor(types: string[]): string {
  if (types.some((t) => t === "combo")) return EDGE_TYPE_COLORS.combo;
  if (types.some((t) => t.startsWith("subtype:"))) return EDGE_TYPE_COLORS.subtype;
  return EDGE_TYPE_COLORS.keyword;
}

// ── D3 sim node type (extends SynergyNode with sim coords) ─────────────────
interface SimNode extends SynergyNode, d3.SimulationNodeDatum {}
interface SimEdge extends d3.SimulationLinkDatum<SimNode> {
  weight: number;
  types: string[];
}

interface SynergyMapProps {
  nodes: SynergyNode[];
  edges: SynergyEdge[];
  onNodeClick?: (nodeId: string) => void;
}

export function SynergyMap({ nodes, edges, onNodeClick }: SynergyMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<d3.Simulation<SimNode, SimEdge> | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 500 });

  // Track connected nodes for highlighting
  const adjacency = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const e of edges) {
      if (!map.has(e.source)) map.set(e.source, new Set());
      if (!map.has(e.target)) map.set(e.target, new Set());
      map.get(e.source)!.add(e.target);
      map.get(e.target)!.add(e.source);
    }
    return map;
  }, [edges]);

  const orphanIds = useMemo(() => {
    const connected = new Set<string>();
    for (const e of edges) {
      connected.add(e.source);
      connected.add(e.target);
    }
    return new Set(nodes.filter((n) => !connected.has(n.id)).map((n) => n.id));
  }, [nodes, edges]);

  // Resize observer
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) {
        setDimensions({ width, height: Math.max(height, 400) });
      }
    });
    obs.observe(container);
    return () => obs.disconnect();
  }, []);

  // Main d3 effect
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || nodes.length === 0) return;

    const { width, height } = dimensions;

    // Stop previous simulation
    if (simRef.current) {
      simRef.current.stop();
      simRef.current = null;
    }

    const sel = d3.select(svg);
    sel.selectAll("*").remove();

    // Prep data — deep-copy so d3 can mutate positions
    const simNodes: SimNode[] = nodes.map((n) => ({ ...n }));
    const nodeMap = new Map(simNodes.map((n) => [n.id, n]));

    const simEdges: SimEdge[] = edges
      .filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target))
      .map((e) => ({
        source: e.source,
        target: e.target,
        weight: e.weight,
        types: e.types,
      }));

    // Defs for glow filters + clip paths
    const defs = sel.append("defs");

    // Commander glow
    const commanderGlow = defs.append("filter").attr("id", "glow-commander");
    commanderGlow
      .append("feGaussianBlur")
      .attr("stdDeviation", "4")
      .attr("result", "blur");
    commanderGlow
      .append("feMerge")
      .selectAll("feMergeNode")
      .data(["blur", "SourceGraphic"])
      .join("feMergeNode")
      .attr("in", (d) => d);

    // Cluster glow
    const clusterGlow = defs.append("filter").attr("id", "glow-cluster");
    clusterGlow
      .append("feGaussianBlur")
      .attr("stdDeviation", "2.5")
      .attr("result", "blur");
    clusterGlow
      .append("feMerge")
      .selectAll("feMergeNode")
      .data(["blur", "SourceGraphic"])
      .join("feMergeNode")
      .attr("in", (d) => d);

    // Orphan dashed ring pattern is applied via CSS stroke

    // Root group for zoom/pan
    const g = sel.append("g");

    // Zoom behaviour
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 4])
      .on("zoom", (event) => {
        g.attr("transform", event.transform);
      });
    sel.call(zoom);

    // Edges
    const edgeGroup = g.append("g").attr("class", "edges");
    const edgeSel = edgeGroup
      .selectAll<SVGLineElement, SimEdge>("line")
      .data(simEdges)
      .join("line")
      .attr("stroke", (d) => edgeColor(d.types))
      .attr("stroke-width", (d) => Math.min(1 + d.weight * 0.5, 6))
      .attr("stroke-opacity", 0.35);

    // Node groups
    const nodeGroup = g.append("g").attr("class", "nodes");
    const nodeSel = nodeGroup
      .selectAll<SVGGElement, SimNode>("g")
      .data(simNodes, (d) => d.id)
      .join("g")
      .attr("cursor", "pointer")
      .call(
        d3
          .drag<SVGGElement, SimNode>()
          .on("start", (event, d) => {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on("end", (event, d) => {
            if (!event.active) simulation.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          }),
      );

    // Node radius: commander larger, orphans smaller
    const nodeRadius = (d: SimNode) => {
      if (d.is_commander) return 22;
      if (orphanIds.has(d.id)) return 8;
      return 14;
    };

    // Clip paths for card-art circles
    nodeSel.each(function (d) {
      const r = nodeRadius(d);
      defs
        .append("clipPath")
        .attr("id", `clip-${d.id.replace(/[^a-zA-Z0-9]/g, "_")}`)
        .append("circle")
        .attr("r", r);
    });

    // Background circle (for colour ring + glow)
    nodeSel
      .append("circle")
      .attr("r", (d) => nodeRadius(d) + 3)
      .attr("fill", "none")
      .attr("stroke", (d) => groupColor(d.group))
      .attr("stroke-width", (d) => (d.is_commander ? 3 : 2))
      .attr("stroke-dasharray", (d) => (orphanIds.has(d.id) ? "3,3" : "none"))
      .attr("filter", (d) => {
        if (d.is_commander) return "url(#glow-commander)";
        const conns = adjacency.get(d.id);
        if (conns && conns.size >= 4) return "url(#glow-cluster)";
        return "none";
      });

    // Card art image (clipped to circle) with fallback colour fill
    nodeSel
      .append("circle")
      .attr("r", nodeRadius)
      .attr("fill", (d) => groupColor(d.group))
      .attr("fill-opacity", 0.25);

    nodeSel
      .filter((d) => !!d.image_url)
      .append("image")
      .attr("href", (d) => d.image_url!)
      .attr("x", (d) => -nodeRadius(d))
      .attr("y", (d) => -nodeRadius(d))
      .attr("width", (d) => nodeRadius(d) * 2)
      .attr("height", (d) => nodeRadius(d) * 2)
      .attr("preserveAspectRatio", "xMidYMid slice")
      .attr(
        "clip-path",
        (d) => `circle(${nodeRadius(d)}px)`,
      );

    // Label (visible when zoomed or hovered)
    nodeSel
      .append("text")
      .text((d) => d.name)
      .attr("dy", (d) => nodeRadius(d) + 14)
      .attr("text-anchor", "middle")
      .attr("fill", "currentColor")
      .attr("font-size", (d) => (d.is_commander ? 12 : 9))
      .attr("font-weight", (d) => (d.is_commander ? 700 : 400))
      .attr("pointer-events", "none")
      .attr("opacity", (d) => (d.is_commander ? 1 : 0.7));

    // Interaction handlers
    nodeSel
      .on("mouseenter", (_event, d) => {
        setHoveredNode(d.id);
        // Highlight this node and its neighbours
        const neighbours = adjacency.get(d.id) ?? new Set();
        nodeSel.attr("opacity", (n) =>
          n.id === d.id || neighbours.has(n.id) ? 1 : 0.15,
        );
        edgeSel
          .attr("stroke-opacity", (e) => {
            const src = typeof e.source === "object" ? (e.source as SimNode).id : e.source;
            const tgt = typeof e.target === "object" ? (e.target as SimNode).id : e.target;
            return src === d.id || tgt === d.id ? 0.9 : 0.05;
          })
          .attr("stroke-width", (e) => {
            const src = typeof e.source === "object" ? (e.source as SimNode).id : e.source;
            const tgt = typeof e.target === "object" ? (e.target as SimNode).id : e.target;
            return src === d.id || tgt === d.id
              ? Math.min(2 + e.weight * 0.7, 8)
              : Math.min(1 + e.weight * 0.5, 6);
          });
      })
      .on("mouseleave", () => {
        setHoveredNode(null);
        nodeSel.attr("opacity", 1);
        edgeSel
          .attr("stroke-opacity", 0.35)
          .attr("stroke-width", (d) => Math.min(1 + d.weight * 0.5, 6));
      })
      .on("click", (_event, d) => {
        onNodeClick?.(d.id);
      });

    // Force simulation
    const simulation = d3
      .forceSimulation<SimNode>(simNodes)
      .force(
        "link",
        d3
          .forceLink<SimNode, SimEdge>(simEdges)
          .id((d) => d.id)
          .distance((d) => Math.max(60, 160 - d.weight * 12))
          .strength((d) => Math.min(0.1 + d.weight * 0.05, 0.8)),
      )
      .force("charge", d3.forceManyBody().strength(-200).distanceMax(400))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collision", d3.forceCollide<SimNode>().radius((d) => nodeRadius(d) + 6))
      .force("x", d3.forceX(width / 2).strength(0.03))
      .force("y", d3.forceY(height / 2).strength(0.03));

    simulation.on("tick", () => {
      edgeSel
        .attr("x1", (d) => (d.source as SimNode).x!)
        .attr("y1", (d) => (d.source as SimNode).y!)
        .attr("x2", (d) => (d.target as SimNode).x!)
        .attr("y2", (d) => (d.target as SimNode).y!);

      nodeSel.attr("transform", (d) => `translate(${d.x},${d.y})`);
    });

    simRef.current = simulation;

    return () => {
      simulation.stop();
    };
  }, [nodes, edges, dimensions, orphanIds, adjacency, onNodeClick]);

  // Legend data
  const groupsInDeck = useMemo(() => {
    const seen = new Set<string>();
    for (const n of nodes) seen.add(n.group);
    return Array.from(seen).sort();
  }, [nodes]);

  const edgeTypesInDeck = useMemo(() => {
    const seen = new Set<string>();
    for (const e of edges) {
      for (const t of e.types) {
        if (t === "combo") seen.add("combo");
        else if (t.startsWith("subtype:")) seen.add("subtype");
        else if (t.startsWith("keyword:")) seen.add("keyword");
      }
    }
    return Array.from(seen);
  }, [edges]);

  // Tooltip for hovered node
  const hoveredData = useMemo(
    () => nodes.find((n) => n.id === hoveredNode),
    [nodes, hoveredNode],
  );

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-dashed p-12 text-muted-foreground">
        Build a deck to visualize synergies.
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-lg border bg-card">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-4 py-2">
        <h2 className="text-sm font-semibold tracking-tight">Synergy Map</h2>
        <span className="text-xs text-muted-foreground">
          {nodes.length} nodes &middot; {edges.length} edges
        </span>
      </div>

      {/* Graph canvas */}
      <div ref={containerRef} className="relative h-[500px] w-full">
        <svg
          ref={svgRef}
          width={dimensions.width}
          height={dimensions.height}
          viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
          className="h-full w-full"
          style={{ color: "var(--foreground)" }}
        />

        {/* Hover tooltip */}
        {hoveredData && (
          <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-md border bg-popover px-3 py-2 shadow-lg">
            <p className="text-sm font-medium">{hoveredData.name}</p>
            <p className="text-xs text-muted-foreground">
              {hoveredData.group}
              {hoveredData.cmc != null && ` · ${hoveredData.cmc} CMC`}
              {orphanIds.has(hoveredData.id) && " · Orphan (no synergy edges)"}
            </p>
            {adjacency.has(hoveredData.id) && (
              <p className="text-xs text-muted-foreground">
                {adjacency.get(hoveredData.id)!.size} connection(s)
              </p>
            )}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2">
        {groupsInDeck.map((group) => (
          <div key={group} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: groupColor(group) }}
            />
            <span className="text-[10px] text-muted-foreground">{group}</span>
          </div>
        ))}
        {edgeTypesInDeck.length > 0 && (
          <div className="ml-2 flex items-center gap-x-3 border-l pl-3">
            {edgeTypesInDeck.map((t) => (
              <div key={t} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-4"
                  style={{ backgroundColor: EDGE_TYPE_COLORS[t] ?? "#64748b" }}
                />
                <span className="text-[10px] text-muted-foreground capitalize">{t}</span>
              </div>
            ))}
          </div>
        )}
        {orphanIds.size > 0 && (
          <div className="ml-2 flex items-center gap-1.5 border-l pl-3">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-muted-foreground" />
            <span className="text-[10px] text-muted-foreground">
              Orphan ({orphanIds.size})
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

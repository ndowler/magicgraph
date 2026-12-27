const KEY = "tutor_recent_builds";
const MAX = 8;

export interface RecentBuild {
  name: string;
  image_url: string;
  at: number;
}

export function getRecentBuilds(): RecentBuild[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is RecentBuild => typeof r?.name === "string" && typeof r?.at === "number",
    );
  } catch {
    return [];
  }
}

export function recordRecentBuild(name: string, imageUrl: string) {
  if (typeof window === "undefined") return;
  try {
    const list = getRecentBuilds().filter((r) => r.name !== name);
    list.unshift({ name, image_url: imageUrl, at: Date.now() });
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // storage full or unavailable — recents are best-effort
  }
}

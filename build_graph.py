import json

cards = json.load(open('oracle-cards.json'))

COMMANDER = "Krenko, Mob Boss"
cmd = next(c for c in cards if c.get('name')==COMMANDER)
identity = set(cmd['color_identity'])  # {'R'}

def commander_legal(c):
    return c.get('legalities',{}).get('commander')=='legal'

def in_identity(c):
    return set(c.get('color_identity',[])).issubset(identity)

def is_real(c):
    # drop tokens, non-playable layouts
    bad_layouts = {'token','double_faced_token','emblem','art_series','planar','scheme','vanguard'}
    if c.get('layout') in bad_layouts: return False
    if 'paper' not in c.get('games',[]): return False
    return True

pool = [c for c in cards if commander_legal(c) and in_identity(c) and is_real(c)]
print('Full Commander-legal pool in Krenko color identity:', len(pool))

# Build structured graph
nodes = {}   # id -> {type, props}
edges = []   # (src, rel, dst, props)

def add_node(nid, ntype, **props):
    if nid not in nodes:
        nodes[nid] = {'type':ntype, 'props':props}

def add_edge(s, rel, d, **props):
    edges.append({'src':s,'rel':rel,'dst':d,'props':props})

for c in pool:
    cid = 'card:'+c['oracle_id']
    add_node(cid,'Card', name=c['name'], cmc=c.get('cmc'),
             type_line=c.get('type_line'), edhrec_rank=c.get('edhrec_rank'),
             oracle_text=c.get('oracle_text',''),
             image=c.get('image_uris',{}).get('normal'))
    # color identity
    ci = ''.join(sorted(c.get('color_identity',[]))) or 'C'
    add_node('ci:'+ci,'ColorIdentity', symbol=ci)
    add_edge(cid,'HAS_COLOR_IDENTITY','ci:'+ci)
    # types & subtypes from type_line
    tl = c.get('type_line','')
    left = tl.split('—')[0]
    for t in left.replace('Legendary','').replace('Basic','').replace('Snow','').split():
        add_node('type:'+t,'Type',name=t); add_edge(cid,'IS_TYPE','type:'+t)
    if '—' in tl:
        for st in tl.split('—')[1].split():
            add_node('sub:'+st,'Subtype',name=st); add_edge(cid,'HAS_SUBTYPE','sub:'+st)
    # keywords
    for kw in c.get('keywords',[]):
        add_node('kw:'+kw,'Keyword',name=kw); add_edge(cid,'HAS_KEYWORD','kw:'+kw)

# mark the commander node
nodes['card:'+cmd['oracle_id']]['type']='Commander'

graph = {'commander':COMMANDER,'nodes':nodes,'edges':edges}
json.dump(graph, open('graph.json','w'))
print('nodes:',len(nodes),'edges:',len(edges))
from collections import Counter
print('node types:', Counter(n['type'] for n in nodes.values()))
# how many goblins in pool
goblins=[c for c in pool if 'Goblin' in c.get('type_line','')]
print('Goblin cards in pool:', len(goblins))

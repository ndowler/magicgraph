import json
from collections import defaultdict

cards = {c['name']:c for c in json.load(open('oracle-cards.json'))}
ed = json.load(open('edhrec.json'))
COMMANDER = "Krenko, Mob Boss"
cmd = cards[COMMANDER]
identity = set(cmd['color_identity'])

cl = ed['container']['json_dict']['cardlists']
# category headers map to deck-shape buckets
LAND_HEADERS = {'Utility Lands'}
# collect all recommended cards with synergy/inclusion + which EDHREC category
recs = {}
cat_of = {}
for lst in cl:
    header = lst.get('header','')
    for cv in lst.get('cardviews',[]):
        nm = cv['name']
        if nm == COMMANDER: continue
        incl = cv.get('inclusion',0); pot = cv.get('potential_decks',1) or 1
        rate = incl/pot
        score = 0.6*cv.get('synergy',0) + 0.4*rate
        if nm not in recs or score>recs[nm]:
            recs[nm]=score; cat_of[nm]=header

def color_ok(nm):
    c=cards.get(nm)
    return c and set(c.get('color_identity',[])).issubset(identity)

def is_land(nm):
    c=cards.get(nm); return c and 'Land' in c.get('type_line','')
def is_basic(nm):
    c=cards.get(nm); return c and 'Basic' in c.get('type_line','')

# rank nonland recs
nonland = sorted([n for n in recs if color_ok(n) and not is_land(n)],
                 key=lambda n:-recs[n])
util_lands = sorted([n for n in recs if color_ok(n) and is_land(n) and not is_basic(n)],
                    key=lambda n:-recs[n])

# Build a 100-card deck: commander + 99
deck=[COMMANDER]
NONLAND_TARGET=63   # ~63 spells + ~36 lands + commander = 100
for n in nonland:
    if len(deck)-1>=NONLAND_TARGET: break
    if n not in deck: deck.append(n)

# lands: take top utility lands then fill with Mountains
LAND_TARGET=36
land_slots=[]
for n in util_lands:
    if len(land_slots)>=10: break
    land_slots.append(n)
mountains_needed = LAND_TARGET-len(land_slots)
deck += land_slots
deck += ['Mountain']*mountains_needed   # basics are exempt from singleton

# Summaries
def cat(n): return cat_of.get(n,'—')
print(f"DECK for {COMMANDER}: {len(deck)} cards (incl. commander)")
print(f"  spells: {NONLAND_TARGET}, utility lands: {len(land_slots)}, Mountains: {mountains_needed}")
print()
print("Top 15 by score:")
for n in deck[1:16]:
    c=cards[n]
    print(f"  {recs.get(n,0):.3f}  {n:32s} [{cat(n)}]  CMC {c.get('cmc')}")

json.dump({'commander':COMMANDER,'deck':deck,
           'scores':{n:recs.get(n) for n in deck},
           'category':{n:cat_of.get(n) for n in deck}},
          open('deck.json','w'), indent=1)

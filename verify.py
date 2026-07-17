import json
from collections import Counter
cards={c['name']:c for c in json.load(open('oracle-cards.json'))}
d=json.load(open('deck.json'))
deck=d['deck']
identity={'R'}
BANLIST={"Ancestral Recall","Balance","Biorhythm","Black Lotus","Braids, Cabal Minion","Chaos Orb","Coalition Victory","Channel","Dockside Extortionist","Emrakul, the Aeons Torn","Erayo, Soratami Ascendant","Falling Star","Fastbond","Flash","Gifts Ungiven","Golos, Tireless Pilgrim","Griselbrand","Hullbreacher","Iona, Shield of Emeria","Jeweled Lotus","Karakas","Leovold, Emissary of Trest","Library of Alexandria","Limited Resources","Lutri, the Spellchaser","Mana Crypt","Mox Emerald","Mox Jet","Mox Pearl","Mox Ruby","Mox Sapphire","Nadu, Winged Wisdom","Panoptic Mirror","Paradox Engine","Primeval Titan","Prophet of Kruphix","Recurring Nightmare","Rofellos, Llanowar Emissary","Shahrazad","Sundering Titan","Sway of the Stars","Sylvan Primordial","Time Vault","Time Walk","Timetwister","Tinker","Tolarian Academy","Trade Secrets","Upheaval","Worldfire","Yawgmoth's Bargain"}
errors=[]
if len(deck)!=100: errors.append(f"size {len(deck)} != 100")
BASIC={"Mountain","Forest","Island","Plains","Swamp","Wastes"}
nonbasic=[c for c in deck if c not in BASIC]
dupes=[c for c,n in Counter(nonbasic).items() if n>1]
if dupes: errors.append(f"singleton violations: {dupes}")
bad_ci=[c for c in deck if c not in BASIC and not set(cards.get(c,{}).get('color_identity',[])).issubset(identity)]
if bad_ci: errors.append(f"color identity violations: {bad_ci}")
banned=[c for c in deck if c in BANLIST]
if banned: errors.append(f"BANNED present: {banned}")
missing=[c for c in deck if c not in cards]
if missing: errors.append(f"unknown cards: {missing}")
lands=[c for c in deck if "Land" in cards.get(c,{}).get("type_line","")]
print("=== VERIFICATION ===")
print("cards:",len(deck),"| nonbasic unique:",len(set(nonbasic)))
print("lands:",len(lands),"(target ~36)")
print("color identity clean:", not bad_ci)
print("banlist clean:", not banned)
print("singleton ok:", not dupes)
print()
print("FAILURES:" if errors else "ALL CHECKS PASSED")
for e in errors: print("  X",e)

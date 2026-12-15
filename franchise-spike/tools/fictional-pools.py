#!/usr/bin/env python3
"""The pools fictional players are made from (Sean 2026-12-01), from tools/fhm-season.ts POOL_OUT runs.

  python3 tools/fictional-pools.py <POOL_OUT folder> public/presets/pools

NHL: the last five seasons' rookies (2021-22 to 2025-26), each with what he was at draft age (the same
player in an earlier export, 17 to 19, on the NHL curve) where an export has him. A fictional NHL
player starts as a draft prospect: his ratings are a draft-age template's, and he grows toward the
rookie's. Where no export has the rookie at draft age, the average drop from rookie to draft age (of
the ones that have both, by role and rating) stands in.
NCAA: the 2025-26 and 2026-27 freshmen.
"""
import json, os, sys, glob
src, out = sys.argv[1], sys.argv[2]
NHL_ROOKIE_SEASONS = ['2021-22', '2022-23', '2023-24', '2024-25', '2025-26']

def load(p): return json.load(open(p))
nhl = {os.path.basename(f)[4:13]: load(f) for f in glob.glob(os.path.join(src, 'nhl-*.json'))}
draft_age = {}
for season in sorted(nhl):
    for e in nhl[season]['draftAge']:
        draft_age.setdefault(e['fhmId'], e)          # the earliest export that has him at draft age
keep = ('first', 'last', 'nationality', 'city', 'state', 'born', 'age', 'height', 'weight', 'shoots', 'position', 'role', 'attributes', 'ability', 'potential', 'draft', 'season')
rookies, seen = [], set()
for season in sorted(nhl):
    s = nhl[season]['season']
    if s not in NHL_ROOKIE_SEASONS: continue
    for e in nhl[season]['newcomers']:
        if e['fhmId'] in seen: continue
        seen.add(e['fhmId'])
        r = {k: e.get(k) for k in keep}
        d = draft_age.get(e['fhmId'])
        if d and d['season'] < s:
            r['young'] = {'attributes': d['attributes'], 'age': d['age'], 'ability': d['ability'], 'potential': d['potential']}
        rookies.append(r)
# The average drop from rookie to draft age, by role and rating.
gap = {}
for role in 'FDG':
    pairs = [r for r in rookies if r['role'] == role and r.get('young')]
    n = len(pairs[0]['attributes']) if pairs else 0
    gap[role] = [round(sum(r['attributes'][i] - r['young']['attributes'][i] for r in pairs) / len(pairs), 2) if pairs else 0 for i in range(n)]
matched = sum(1 for r in rookies if r.get('young'))
json.dump({'file': 'NHL94 Franchise fictional pool', 'league': 'NHL', 'seasons': NHL_ROOKIE_SEASONS, 'players': rookies, 'draftAgeGap': gap}, open(os.path.join(out, 'nhl.json'), 'w'))
print(f'NHL: {len(rookies)} rookies, {matched} with a draft-age version; gap {gap}')

fresh, seen = [], set()
for f in sorted(glob.glob(os.path.join(src, 'ncaa-*.json'))):
    for e in load(f)['newcomers']:
        if e['fhmId'] in seen: continue
        seen.add(e['fhmId']); fresh.append({k: e.get(k) for k in keep})
json.dump({'file': 'NHL94 Franchise fictional pool', 'league': 'NCAA', 'seasons': ['2025-26', '2026-27'], 'players': fresh}, open(os.path.join(out, 'ncaa.json'), 'w'))
print(f'NCAA: {len(fresh)} freshmen')

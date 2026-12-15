#!/usr/bin/env python3
"""Sean's default team looks built into each prepared NHL season (2026-11-29).

  python3 tools/season-looks.py "<Team Looks/NHL folder>" public/presets

Team Looks/NHL/<team name>/<years>.json, where years is 1974-1994, 1951 or 2025- (by the year each
season starts). For each public/presets/nhl-YYYY-YY season, a team whose name (location + name, as
the season has it) is a folder gets that folder's look for the season, written to the season's
looks.json (a team looks file, the app applying it as a new season sets up, and in Play Now). The
look is tied to the season's team (its short name and FHM id), whatever the file says.
"""
import json, os, re, sys

root, presets = sys.argv[1], sys.argv[2]
RANGE = re.compile(r'^(\d{4})(?:-(\d{4})?)?\.json$')

folders = {}
for team in sorted(os.listdir(root)):
    d = os.path.join(root, team)
    if not os.path.isdir(d): continue
    files = []
    for f in os.listdir(d):
        m = RANGE.match(f)
        if not m: print(f'  skipped (not a year range): {team}/{f}'); continue
        a = int(m.group(1)); b = int(m.group(2)) if m.group(2) else (9999 if f.endswith('-.json') else a)
        files.append((a, b, os.path.join(d, f)))
    folders[team] = sorted(files)

used_folders, used_files = set(), set()
for sid in sorted(p for p in os.listdir(presets) if p.startswith('nhl-')):
    year = int(sid[4:8])
    league = json.load(open(os.path.join(presets, sid, 'league.json')))
    looks = []
    for t in league['teams']:
        full = f"{t['names'][0]} {t['names'][2]}".strip()
        files = folders.get(full)
        if not files: continue
        used_folders.add(full)
        pick = next((p for a, b, p in files if a <= year <= b), None)
        if not pick: continue
        used_files.add(pick)
        look = dict(json.load(open(pick))['looks'][0])
        look['team'] = t['league']['key']
        if (t.get('fhm') or {}).get('teamId') is not None: look['fhmTeamId'] = t['fhm']['teamId']
        else: look.pop('fhmTeamId', None)
        look['from'] = year; look['to'] = year
        looks.append(look)
    out = os.path.join(presets, sid, 'looks.json')
    if looks:
        json.dump({'file': 'NHL94 Franchise team looks', 'version': 1, 'name': f'Default looks {sid[4:]}', 'looks': looks}, open(out, 'w'))
    elif os.path.exists(out):
        open(out, 'w').write('{"file":"NHL94 Franchise team looks","version":1,"name":"none","looks":[]}')
    print(f'{sid}: {len(looks)} teams')

for team in folders:
    if team not in used_folders: print(f'  NO SEASON HAS A TEAM NAMED: {team}')
for files in folders.values():
    for a, b, p in files:
        if p not in used_files: print(f'  never used (no season has the team in those years): {os.path.relpath(p, root)}')

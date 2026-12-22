# The NCAA bulk import setups (Sean, 2026-12-21), for Teams > Import a conference setup: one per tab of
# Create-A-School Pool\ncaa-import-setups.xlsx. Each tab: School and Conference (schools added or
# moved; the rest stay), then Conference, Prestige and Playoff Format ("Use NCHC", or "Use ECAC, all
# teams" for every team of the conference in it, or "Use Hockey East, 12 teams" for that many) by conference.
#
#   python tools/ncaa-import-setups.py "../Create-A-School Pool/ncaa-import-setups.xlsx" public/looks/NCAA_Import_Setups.json
import json, re, sys
import openpyxl

NAMES = {'CCHA': 'Central Collegiate Hockey Association'}   # as the league has it
text = lambda v: '' if v is None else str(v).strip()
conf = lambda v: NAMES.get(text(v), text(v))

setups = []
for s in openpyxl.load_workbook(sys.argv[1]):
    if 'ignore' in s.title.lower(): continue
    rows = [[text(c) for c in (list(r) + [None] * 6)[:6]] for r in s.iter_rows(min_row=2, values_only=True)]
    schools = {r[0]: conf(r[1]) for r in rows if r[0] and r[1]}
    conferences = {}
    for r in rows:
        name, prestige, playoffs = conf(r[3]), r[4], r[5].removeprefix('Use ').strip()
        size = re.search(r',\s*(all|\d+) teams$', playoffs, re.I)
        if size: playoffs = playoffs[:size.start()]
        # A playoff format with no conference beside it is for the conference the row's school joins.
        if not name and playoffs: name = conf(r[1])
        if not name: continue
        c = conferences.setdefault(name, {})
        if prestige: c['prestige'] = prestige
        if playoffs: c['playoffs'] = conf(playoffs)
        if size: c['teams'] = 'all' if size[1].lower() == 'all' else int(size[1])
    setups.append({'name': s.title.strip(), 'schools': schools, 'conferences': conferences})
with open(sys.argv[2], 'w', encoding='utf-8') as f: json.dump({'file': 'NHL94 Franchise import setups', 'format': 1, 'setups': setups}, f, indent=1)
for s in setups: print(s['name'], len(s['schools']), s['conferences'])

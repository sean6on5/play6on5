# NHL 94 Franchise — test build

A season of NHL 94 in the browser: load your files, pick your team, and run the season from a
hub, playing your games in the real game (Genesis Plus GX compiled to WebAssembly) and letting
the rest be simulated, or watching any of them CPU against CPU.

## Run it

Double-click **Start Franchise Test.bat** (it needs [Node.js](https://nodejs.org) 22 or later,
and this folder next to `NOSE4Web Source`). Or:

```
npm install
npm run dev
```

1. **Your files** (remembered in the browser, never uploaded): the ROM (`Genesis '94 (Base).bin`),
   the league file (`nhl94_project.json`), the league structure (`league_structure.json`), the
   schedule (`schedule.json`; optional, one is made from the structure if it's left out) and,
   optionally, the pictures folder (`Original Pictures`).
2. **Start a season** with the team you'll manage, or **Continue** the one in progress.
3. **The hub**:
   - **Today**: your next game (**Play** or **Sim**; the games before its day are simmed first),
     and today's games (**Watch** or **Sim** each), with the last day's results.
   - **Schedule**: your team's 84 games, or the league's day by day. Every result has a box score.
   - **Stats**: your record, skaters and goalies; or the league's standings by division, scoring
     leaders, goals, assists and goalies.
   - **Lines**: your eight lines as the game's Edit Lines has them. Each place offers only the
     players the game allows there; picking a skater already on the line swaps the two.
     **Build all lines from ratings** or go **Back to the league file's lines**.
   - **Settings**: League Settings (including **Difficulty**: Original, Easy, Medium, Hard,
     Expert, a bot that plays the CPU's team in the games you play against it; and **Ratings handicap**,
     which moves skaters' ratings in those games), Controls, downloading the season, changing files, starting
     over.
   - **Advance** (bottom): sims the rest of today's games and moves to the next day. If your game
     today hasn't been played, it asks before simming it.
4. **A game** opens on Ron Barr's matchup screen. Press Start through the matchup screens and
   between periods. When it ends, the box score goes into the season. **Leave the game** and it
   doesn't count; it stays on the schedule.

The season is saved in the browser after every change.

Keys and gamepad buttons are set in Settings › Controls. Defaults follow RetroArch's Genesis layout:

| Genesis | Player 1 keys | Player 2 keys | Gamepad |
|---|---|---|---|
| D-pad | Arrows | I J K L | D-pad and left stick |
| A (hook; goalie dive) | A | F | Xbox X / PlayStation □ |
| B (pass, poke check) | S | G | Xbox A / ✕ |
| C (shoot, check, burst) | D | H | Xbox B / ○ |
| Start | Enter | Space | Menu / Options |

The page uses the NHL '94 Banner font for headings and the NHL '94 Menu font for the rest
(`public/fonts`, copied from the fonts in this folder).

The Speed box (4×, 16×) on the game screen is for watching games quickly.

## International tournaments

An NHL season has the best-on-best tournaments of its year by itself, with their real countries and
formats: the 1972 Summit Series, the Canada Cups (1976, 1981, 1984, 1987, 1991) and World Cups of
Hockey (1996, 2004) before the season, and the Olympics with NHL players (1998, 2002, 2006, 2010,
2014, 2026) and the 4 Nations Face-Off (2025) in February, the NHL stopping for them. In a historic
season, **Settings > League > International breaks** can add an Olympics with NHL players (a winter
Olympic year) or an NHL tournament in September (other years); from 2027-28 the NHL's plan comes by
itself (a World Cup of Hockey in February 2028, 2032, ...; the Olympics in 2030, 2034, ...), and its
countries and format can be changed when it's set up. The day before its first game the hub asks:
pick a country to manage (or none) and its roster, or skip it. Code: `src/franchise/intl.ts`,
`src/app/intl-page.ts`.

National teams take the league's players (who leave their clubs while their country plays) and the
season's international pool, `public/presets/intl/<season>.json`: each country's best players outside
the NHL (the Soviet league, Europe, the WHA), made from the FHM exports by

```
npx tsx tools/intl-pools.ts "../FHM Season Exports" public/presets/intl
```

## Live rosters (2026-27)

Double-click **Update Live Rosters.bat** to make **2026-27 (live)**: the 2026-27 season with today's
NHL rosters, read from the NHL's (unofficial) web API, so trades and signings since the FHM export are
in a new season. Pick **NHL**, then **2026-27 (live)**, on the start page (reload the page if it's
open). Run it again for newer moves before starting a season, not during one: like any prepared
season, a season in progress from 2026-27 (live) loads its league file as it is now.

Ratings get the same point shares adjustment as earlier seasons, from 2026-27 so far and 2025-26 (the
NHL's own stats, read on each run). This season counts by its games, so it weighs more as the season
goes on: 40 games beside a full 82 is a third. A player needs 20 games between the two seasons (2025-26
counts only if he played 20 in it); without them he has his FHM ratings.

Players keep their contracts (a traded player's contract goes with him). Someone the league
file doesn't have is found in FHM's other players (`tools/data/live-rosters-pool-2026-27.json`), else
gets a depth player's ratings and a league-minimum contract. Each run lists its moves in
`public/presets/nhl-2026-27-live/live-report.txt`. Details: `tools/live-rosters.ts`.

**World Juniors:** the same .bat reads the ten countries' 2027 World Juniors rosters from
Wikipedia (`tools/wjc-rosters.ts`). They're the default rosters for the World Juniors in a 2026-27
season, in Tournaments and in Play Now. Players are found in the FHM export and rated as the rest of
the World Juniors pool. If the page can't be read, the rosters from last time are kept.

## League files

- **League file:** any NOSE4Web project file for NHL 94 (Genesis). Its `teams` list can be any
  length; team numbers are their order in the file (01 = first).
- **Pictures folder:** files named as NOSE4Web exports them, `NN_Team_Name_rink_logo.png`,
  `_menu_logo`, `_menu_banner`, `_game_banner`, and `photos/NN_Team_Name/Player_Name.png`.
  NN is the team's number in the league file, so a league can have teams 29, 30 and on.
- A team with no banner files gets banners lettered with its city in the game's style; a team with
  no logo files gets a plain crest in its jersey colours.
- At least six players are featured on the team screens: those with photos first, then the
  best-rated of the rest with the game's generic picture.

## The season (first pieces)

Three league files sit in the project folder, next to the ROM:

- **`league_structure.json`**: the conferences and divisions, games per team (84), games per
  opponent by kind (division 6, conference 4, other conference 2), the order games come off
  when a team has too many (division, conference, ...) or are added when it has too few
  (conference, division, ...), and the season's dates and days without games.
- **`nhl94_project.json`**: each team in the league has a `league` entry: its key (initials),
  conference, division and rival. Teams without one (the All-Stars) aren't in the league.
  NOSE4Web still opens the file and keeps the entries when it saves.
- **`schedule.json`**: every game with its date, home and away team keys and kind. Made by
  `src/franchise/schedule.ts`, which works for any league the structure describes.

Code in `src/franchise/`: `structure.ts`, `schedule.ts`, `sim.ts` (simulating a game nobody
plays, into the same box score shape the game's memory gives), `season.ts` (results, standings,
player and goalie totals), `rng.ts`. Scripts:

```
npx tsx scripts/make-league.ts "../nhl94_project.json" "../Divisions & Rivalries.csv" ".." [seed]
npx tsx scripts/sim-season.ts ".." [seed]
```

The first rebuilds the three files from the CSV (Pittsburgh is moved to the Northeast in the
script, as decided). The second simulates a whole season and prints standings and leaders.

### The sim plays NHL 94, not real hockey

`sim.ts` plays the game NHL 94 plays: the League Settings' period length, the regular season's
10-minute sudden-death overtime and then a tie, only minor penalties, and every stat the game
keeps. Its numbers (`TUNING`) were fitted to **160 games of NHL 94 itself**: random pairings of
the 26 league teams, CPU against CPU, default League Settings, played headless in the same
emulator and read from the game's memory at the final whistle (`data/nhl94-cpu-games.jsonl`).

| Per team per game | NHL 94 (160 games) | Sim |
|---|---|---|
| Goals | 1.27 | 1.26 |
| Shots | 13.9 | 13.7 |
| Power plays / PP goals | 1.12 / 0.17 | 1.16 / 0.17 |
| Checks | 10.7 | 10.8 |
| Passes made / tried | 34.4 / 58.7 | 34.3 / 58.5 |
| Attack zone time | 5:31 | 5:31 |
| Games to overtime / ties | 24% / 4% | 27% / 6% |
| Goals with 0 / 1 / 2 assists | 35% / 33% / 33% | 34% / 32% / 34% |
| Defencemen's share of shots / goals | 11% / 5% | 11% / 5% |
| Ice time per player, lines 1 / 2 / 3 | 10.2 / 3.8 / 1.6 min | 10.3 / 3.8 / 1.6 min |
| Spread of goal differences (SD) | 1.65 | 1.63 |

A simulated season at those settings: about 1.35 goals a team a game, the best teams near
100-105 points and the worst near 50, scoring leaders around 60-65 points.

**20-minute periods have their own tuning** (`TUNING_20`), fitted to an Original Six round robin
played in the game at 20-minute periods (15 games, each pair once:
`data/nhl94-cpu-games-20min-original-six.jsonl`). Longer periods aren't just four 5-minute games:
fatigue spreads the ice time (line 1 about 52% of the time instead of 68%) and scoring per minute
is higher.

| Per team per game, 20-minute periods | NHL 94 (15 games) | Sim |
|---|---|---|
| Goals / shots | 5.03 / 54.6 | 5.06 / 54.6 |
| Ice time per player, lines 1 / 2 / 3 | 31.2 / 18.7 / 7.6 min | 31.1 / 18.6 / 7.7 min |
| Power plays / PP goals | 4.53 / 0.67 | 4.59 / 0.71 |
| Faceoffs (both teams) | 56.3 | 56.4 |
| Spread of goal differences (SD) | 3.23 | 3.32 |

The rating effects and home edge come from the 5-minute fit (15 games are too few to measure
them). 10-minute periods take each number between the two by `tuningFor()` until they're measured.

To refit (for example with people's games instead of the CPU's, or other League Settings):

```
npx tsx tools/collect.ts <league folder> games.jsonl 0 2 160    # and 1 2 160 in a second window
npx tsx tools/fit.ts <league folder> games.jsonl 10 8           # prints TUNING and a comparison
```

For other period lengths: `PERIOD=2` (20 minutes) for `collect.ts`, `PERIOD_SECONDS=1200` for
`fit.ts`; `PLAN=<file.json>` gives `collect.ts` a list of `{ home, away }` matchups;
`FIX_EFFECTS=1` keeps the rating effects when there are few games.

`tools/cpu-game.ts` plays one game headless; `tools/analyze.ts` summarises box scores. The
emulator can skip drawing (`setSkipVideo`) for these runs; the game plays exactly the same.

## Files

| File | What it does |
|---|---|
| `src/main.ts` | The page: files, starting or continuing a season, League Settings, games |
| `src/app/franchise.ts` | The season in progress: today, next game, sim, advance, results, lines, saving |
| `src/app/hub.ts` | The hub's Today, Schedule and Stats pages and the Advance button |
| `src/app/lines-editor.ts` | The Lines page |
| `src/app/player.ts` | The game screen: build the ROM, boot to Ron Barr, play, final box score |
| `src/app/views.ts` | Dates, results, tables and box scores for the pages |
| `src/league-data.ts` | Reads a league: the project file's teams and the picture set |
| `src/matchup-rom.ts` | Builds a game's ROM: league hacks, home and visitors into teams 1 and 2, pictures, photos, Game Setup |
| `src/store.ts` | Remembers the ROM and league files in the browser (IndexedDB) |
| `src/snes-base-patch.ts` | Turns the ROM a player loads into the franchise base ROM: the original NHL '94 (USA, CRC32 42212A77, a 512-byte copier header is dropped) is patched with `public/patches/nhl94-snes-usa-to-franchise-base.bps`; the base itself (CRC32 AF6440E8, SHA-1 97f7820c…) is used as it is; any other ROM is turned away |
| `src/franchise/` | League structure, schedule maker, game sim, season record and standings |
| `scripts/` | `make-league.ts` (league files from the CSV), `sim-season.ts` (a whole season, printed) |
| `tools/` | Playing NHL 94 headless for data, and fitting the sim to it |
| `data/` | `nhl94-cpu-games.jsonl`: the 160 games the sim is fitted to |
| `src/gx.js` | Wrapper around the emulator: load ROM, run a frame, video, audio, pads, RAM, save states |
| `src/boxscore.ts` | Reads the box score from work RAM; `isFinal` spots the end of the game |
| `src/league.ts` | League Settings: defaults, saving, and the game's menu values |
| `src/boot.ts` | Skips to the matchup screen: timed Start presses, then the options written into Game Setup's memory |
| `src/input.ts`, `src/controls.ts` | Rebindable keyboard / gamepad input, and the Controls panel |
| `src/audio.ts` | Sound (AudioWorklet ring buffer) |
| `public/gpgx.wasm` | The emulator, prebuilt |
| `core-build/` | How `gpgx.wasm` is built: `shim.c` (a tiny libretro frontend) and `build.sh` |

## Rebuilding the emulator

`bash core-build/build.sh` compiles `../King of 94 Genesis Source Code` with Zig
(`pip install ziglang`; Emscripten is not needed). It copies the source to a temp folder and makes
three small changes there for a cartridge-only build: no 68000 address-error emulation (needs
setjmp), and no probing for CD images.

## What was learned

- RAM addresses (work RAM `$FF0000`–`$FFFFFF`, kept word-swapped by the core):
  period `$C466` (4 = game over), clock `$C468`, screen `$FFF7`, home and away stat blocks at
  `$C6CE` / `$CA32` (`$364` bytes each), team ids `$C6F7` / `$CA5B`, scoring summary at `$C472`.
  Per-player arrays by roster index: goals `+$B4`, assists `+$CE`, shots `+$E8`, PIM `+$102`,
  hits taken `+$11C`, ice time words `+$136`. For goalies, "goals" and "shots" are goals and shots
  against. These come from the NHL94 Match Viewer project (MIT), `tools/systems/genesis.py`.
- Roster index = the player's position in NOSE4Web's `team.players` (goalies first).
- During intermissions the game simulates other teams' scores through the same RAM, so only read
  stats while play is on, or at the final.
- Writing the matchup into teams 1 and 2 means any number of teams and no special ROM. If the two
  rosters ever need more room than there is, the other 26 teams' player names are shortened to
  make it (they're never seen).
- The intermission ticker ("EA Hockey Night") still shows scores for the ROM's own teams, which
  the game makes up between periods. Left on by choice (it does no harm).
- Room is tight: the base ROM's team data is full. After NOSE4Web's two "free bytes" steps there are
  about 1.4 KB spare for all 28 teams (the ROM grows to 2 MB).
- Game Setup keeps its nine lines as words at `$FFD048`: play mode, players, team 1 (home),
  team 2 (visitors), period length (0-2 = 5/10/20 min), goalies, user records, penalties
  (0 off, 1 on, 2 on except offsides), line changes (0 on, 1 off, 2 auto). Writing the options
  there at the menu gives a game identical to choosing them (RAM compared byte for byte after
  3,000 frames of play). Writing the *teams* there does not work: the game loads a team when its
  menu line changes, so teams come from the ROM's menu defaults instead.
- The period length table has a fourth entry the menu never offers; value 3 is not a menu choice.
- "Auto" line changes reads back as 0 once play starts; the game keeps that choice elsewhere.

## Credits

play6on5 is by **Sean**, and stands on the work of the NHL '94 community. Thank you to everyone
below. If you should be here and aren't, please open an issue.

### Built on

- **King of 94** ([kingof94.web.app](https://kingof94.web.app)): the inspiration for playing NHL '94
  in the browser, and the source of the emulator cores (its builds of snes9x2010 with the SA-1, and
  of Genesis Plus GX).
- **NOSE4Web** by **Tickenest** (GPL-3.0-or-later): the starting point for editing teams and rosters,
  and the ROM editing, SNES hacks, pictures and lines code used from `../NOSE4Web Source`. NOSE4Web is
  based on **NOSE, the NHL Old Skool Editor**, by **wboy**; the colour preview templates in
  `public/templates` (`sprites.idx`, `strip.idx`) come from NOSE's by way of NOSE4Web. See NOSE4Web's
  README for its own credits.
- **McMarkis** (Mhopkinsinc): the SA-1 conversion and 32-team layout the franchise base ROM
  (`public/patches/nhl94-snes-usa-to-franchise-base.bps`) is built on, its score box logos, the
  SNES fighting (his port of the NHLPA 93 fights) and the time on ice count, used with his
  permission; and his SNES disassembly work, which made the widescreen mode possible.
- **bcrt2000** (abdulahmad): his NHL tools ([EA-NHL-Tools](https://github.com/abdulahmad/EA-NHL-Tools)),
  without which the player card sprites would not have been possible, and the NHL94SNES disassembly.

### Game knowledge and hacks

- The **NHL94SNES** disassembly ([github.com/abdulahmad/NHL94SNES](https://github.com/abdulahmad/NHL94SNES))
  by **abdulahmad**, with **chaos**, **StaticEck**, **McMarkis** and **Drezz**, and special thanks
  to **smozoma** and **kingraph**.
- **NHL94SNESVault** ([github.com/Mhopkinsinc/NHL94SNESVault](https://github.com/Mhopkinsinc/NHL94SNESVault))
  by **McMarkis**: the SNES patches behind many of the hacks.
- The **NHL94 Match Viewer** project ([github.com/nhl94dotcom/NHL94MatchViewer](https://github.com/nhl94dotcom/NHL94MatchViewer), MIT):
  most of the fixes and their tests in the game, and the RAM addresses the box scores are read from.
- The **SNES ROM bot** behind the Difficulty levels (`src/snes-rom-bot.ts`) is by **NHL94 Match Viewer** (MIT),
  built on the NHL '94 SNES disassembly by **Abdul Ahmad** ([github.com/abdulahmad/NHL94SNES](https://github.com/abdulahmad/NHL94SNES))
  and on the SA-1 build of the game by **McMarkis** (Mhopkinsinc). Disassembly support: **chaos**, **StaticEck**,
  **McMarkis** and **Drezz**. Special thanks to **smozoma** and **kingraph**.
- **smozoma** (Michael Capewell): hacks from smozROM ([github.com/nhl94dotcom/smozROM](https://github.com/nhl94dotcom/smozROM),
  GPL-3.0-or-later), by way of NOSE4Web.
- **chaos**: the Genesis fighting patch ([github.com/Chaos81/nhl94-patches](https://github.com/Chaos81/nhl94-patches)),
  made with McMarkis and AbdulBCRT, MIT, Copyright (c) 2025 Chaos81 ([`licenses/chaos-fighting-MIT.txt`](public/licenses/chaos-fighting-MIT.txt)); and the puck friction finding.
- **Vancecookcobxin**: the NHL '95 fighting patch data, included in NOSE4Web with credit.
- **TheTome** (the no-icing finding), league members and the NHL94 forums: other fixes and ideas,
  as each hack's description says.

### Emulators

- **snes9x2010** (libretro), descended from Snes9x 1.52: Copyright (c) 1996-2010 Gary Henderson,
  Jerremy Koot and the other Snes9x authors listed in its licence. Free for **non-commercial use
  only**: [`licenses/snes9x-LICENSE.txt`](public/licenses/snes9x-LICENSE.txt). Built from King of 94's
  SNES source with `core-build/snes9x-widescreen.patch` and `core-build/shim-snes.c`; the complete
  source is [`licenses/snes-source.tar.gz`](public/licenses/snes-source.tar.gz).
- **snes_ntsc** by Shay Green (blargg), LGPL-2.1 ([`licenses/snes_ntsc-LGPL-2.1.txt`](public/licenses/snes_ntsc-LGPL-2.1.txt)),
  compiled into `snes9x.wasm`; its source is in the same archive.
- **libretro-common** and `libretro.h`, Copyright (C) 2010-2024 The RetroArch team, MIT.
- **Genesis Plus GX**: Copyright (c) 1998-2003 Charles MacDonald, (c) 2007-2017 Eke-Eke, some
  portions copyright Nicola Salmoria and the MAME team. Not to be sold or used commercially:
  [`licenses/GPGX-LICENSE.txt`](public/licenses/GPGX-LICENSE.txt). Complete source, with this
  project's build script and shim: [`licenses/gpgx-source.tar.gz`](public/licenses/gpgx-source.tar.gz).
- The **Steam Deck / Linux AppImage** (the `steamdeck-appimage` branch) wraps the site in
  **Electron** (MIT), which bundles **Chromium** (its licences ship in the AppImage as
  `LICENSES.chromium.html`).

### Fonts

- **NHL 94 Banner Font** by **Luigi-San** (2012, made with FontStruct),
  [fontstruct.com/fontstructions/show/693738](https://fontstruct.com/fontstructions/show/693738/nhl_94_banner_font),
  licensed [CC BY-ND 3.0](https://creativecommons.org/licenses/by-nd/3.0/). Used unmodified.
- **NHL '94** menu font by **clockwise** (2006).

### Data and artwork

- **Franchise Hockey Manager** (OOTP Developments): the seasons' players, ratings, bios,
  contracts, schedules and team colours come from FHM save data and exports (`tools/fhm-season.ts`),
  gathered with the help of **Puck**, a modder on the NHL Legacy Overhaul server, who also compiled
  the jersey numbers (`tools/jersey-numbers.csv`) from FHM's historical database.
- **NHL rosters and stats** for "2026-27 (live)": the NHL's public (unofficial) API, `api-web.nhle.com`.
- **Wikipedia** ([2027 World Junior Ice Hockey Championships rosters](https://en.wikipedia.org/wiki/2027_World_Junior_Ice_Hockey_Championships_rosters),
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)): who's on each country's 2026-27 World
  Juniors roster, and their numbers (`tools/wjc-rosters.ts`).
- **Hockey-Reference** ([hockey-reference.com](https://www.hockey-reference.com)): league scoring
  averages for simmed games, and the point shares method (`tools/point-shares.ts`).
- **College Hockey News**: the KRACH ratings method ([collegehockeynews.com/info/?d=krach](https://www.collegehockeynews.com/info/?d=krach)).
- **Team logos**: the NHL's own logo files (current and historical) and the schools' logos, used to
  make era looks.
- **Flags** (`public/flags`): [flagcdn.com](https://flagcdn.com) (Flagpedia), public domain flag images.
- Player photos and sprites are the game's own pictures, recoloured.

### Not affiliated

play6on5 is a free, non-commercial fan project. It is not affiliated with or endorsed by Electronic
Arts, the NHL, the NHLPA, the NCAA, Franchise Hockey Manager or OOTP Developments, or any team or
school. NHL '94 is a trademark of Electronic Arts; team names, logos and marks belong to their owners.
No ROM is included: you need your own copy of the game.

## Licences

- play6on5: GPL-3.0-or-later (it uses NOSE4Web's code). The source is this repository,
  [github.com/sean6on5/play6on5](https://github.com/sean6on5/play6on5).
- snes9x2010 and Genesis Plus GX: their own **non-commercial** licences (above), with their source
  served beside them in `public/licenses`. The site must stay free: no charging for it, and no
  selling or bundling it in a commercial product.
- Box score addresses, fixes and the SNES ROM bot: NHL94 Match Viewer (MIT). Genesis fighting: chaos's patch (MIT).
- No ROM is included. The BPS patch only turns the original game into the base ROM.

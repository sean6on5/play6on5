# play6on5 for Steam Deck and Linux PCs (AppImage)

The site's built files (`franchise-spike/dist`) in an Electron window, packaged as one `.AppImage`.
It runs offline, fills the screen at its own resolution (1280x800 on a Steam Deck, 16:9 on a
desktop), and keeps its saves in `~/.config/play6on5`, separate from the website's. No ROM is
bundled: pick yours in the app as on the site.

## Build (on Linux, Node 22+)

```
cd steamdeck
npm install
npm run dist        # builds franchise-spike, then out/play6on5-<version>-x86_64.AppImage
```

`npm start` runs it unpackaged from `../franchise-spike/dist` (build that first).

## Add it to Steam (Steam Deck or Bazzite)

1. In Desktop Mode, put the `.AppImage` somewhere it will stay, e.g. `~/Applications/`.
   Right-click it, Properties, Permissions, tick "Is executable" (or `chmod +x` it).
2. Open Steam, Games, "Add a Non-Steam Game to My Library...", Browse, pick the `.AppImage`
   (set the file type filter to "All Files"), then Add Selected Programs.
3. Optional: in its Properties, rename it "play6on5" and add artwork.
4. Switch to Game Mode and launch it from your library.
5. Controller layout: in the game's controller settings pick the "Gamepad with Mouse Trackpad"
   (or "Gamepad") template so the Deck shows up as a standard controller.

## Controller

In the menus:

| Button | Does |
|---|---|
| D-pad / left stick | move the yellow highlight |
| A | press it (a list or slider: up/down change it, A when done) |
| B | back (Cancel/Close in a pop-up, the page's "Back to..." button otherwise) |
| LB / RB | previous / next hub tab |
| Right stick | scroll |

In a game the controller is the game's, and the picture fills the screen. Hold **View + Menu**
for half a second to bring up the game's buttons (Leave the game, Speed, Sound); B returns to the game.

Typing (team names, etc.): Steam + X opens the Deck's keyboard. The touch screen and trackpads
work as a mouse at any time.

## Keys

F11 window/full screen, Ctrl + / Ctrl - / Ctrl 0 zoom (kept), F5 reload, Ctrl+Shift+I developer tools.
Start it with `--windowed` to open in a window.

## Testing the build

`PLAY6ON5_SELFTEST=shot.png` loads the app, checks the WASM, game files, IndexedDB and audio,
prints `SELFTEST {...}`, saves a screenshot and quits. Adding
`PLAY6ON5_PADTEST=down,down,a,b PLAY6ON5_SELFTEST_WAIT=12000` drives the menus with a pretend
controller and logs what's highlighted. Under `xvfb-run` in a container, run the AppImage with
`--appimage-extract-and-run`.

// play6on5 desktop: the built web app (franchise-spike/dist) in an Electron window, for the
// Steam Deck and other Linux PCs. The app is served from app://play6on5/, a private scheme that
// behaves like an https site, so fetch(), WebAssembly, audio and IndexedDB saves all work offline.
// Saves live in ~/.config/play6on5 and are kept between runs.
const { app, BrowserWindow, protocol, net, ipcMain, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

// Chromium's sandbox needs a setuid helper that an AppImage can't carry; the app only shows its
// own local files, so it runs without it (SteamOS and Bazzite would otherwise refuse to start it).
app.commandLine.appendSwitch('no-sandbox')
// Sound from the first frame, without a click first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
// Offline app: no Chromium component downloads.
app.commandLine.appendSwitch('disable-component-update')

const SCHEME = 'app'
const HOST = 'play6on5'
const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'franchise-spike', 'dist')

protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true },
}])

// --windowed starts in a window (F11 toggles either way); the window size is remembered.
const startWindowed = process.argv.includes('--windowed')
const statePath = () => path.join(app.getPath('userData'), 'window.json')
const readState = () => { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')) } catch { return {} } }
const writeState = (s) => { try { fs.writeFileSync(statePath(), JSON.stringify(s)) } catch { /* not kept */ } }

function serve() {
  protocol.handle(SCHEME, (req) => {
    const url = new URL(req.url)
    let rel = decodeURIComponent(url.pathname)
    if (rel === '/' || rel === '') rel = '/index.html'
    const file = path.normalize(path.join(ROOT, rel))
    if (!file.startsWith(ROOT + path.sep)) return new Response('Not found', { status: 404 })
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

function createWindow() {
  const state = readState()
  const win = new BrowserWindow({
    width: state.width ?? 1280, height: state.height ?? 800,
    minWidth: 960, minHeight: 600,
    fullscreen: !startWindowed,
    backgroundColor: '#101830',
    autoHideMenuBar: true,
    title: 'play6on5',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false,
    },
  })
  win.setMenu(null)
  win.on('resize', () => { if (!win.isFullScreen() && !win.isMaximized()) { const [width, height] = win.getSize(); writeState({ ...readState(), width, height }) } })

  const zoomKey = 'zoom'
  win.webContents.on('did-finish-load', () => {
    const z = readState()[zoomKey]
    if (typeof z === 'number') win.webContents.setZoomLevel(z)
  })
  const setZoom = (z) => { z = Math.max(-3, Math.min(3, z)); win.webContents.setZoomLevel(z); writeState({ ...readState(), [zoomKey]: z }) }

  // Keys a browser would have: F11 full screen, Ctrl +/-/0 zoom, F5 reload, Ctrl+Shift+I tools.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return
    const ctrl = input.control || input.meta
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault() }
    else if (input.key === 'F5') { win.webContents.reload(); e.preventDefault() }
    else if (ctrl && (input.key === '=' || input.key === '+')) { setZoom(win.webContents.getZoomLevel() + 0.5); e.preventDefault() }
    else if (ctrl && input.key === '-') { setZoom(win.webContents.getZoomLevel() - 0.5); e.preventDefault() }
    else if (ctrl && input.key === '0') { setZoom(0); e.preventDefault() }
    else if (ctrl && input.shift && input.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); e.preventDefault() }
  })

  // Links to other sites open in the system browser, not in the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(`${SCHEME}://`)) void require('electron').shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`${SCHEME}://`)) { e.preventDefault(); void require('electron').shell.openExternal(url) }
  })

  void win.loadURL(`${SCHEME}://${HOST}/index.html`)
  return win
}

// The page asks for the game picture to fill the screen when a game starts (from the controller,
// which isn't a "click", so main does it on the page's behalf).
ipcMain.on('game-fullscreen', (e, on) => {
  const js = on
    ? `(() => { const w = document.getElementById('screen-inner')?.parentElement; if (w && document.fullscreenElement !== w) return w.requestFullscreen().catch(() => {}) })()`
    : `(() => { if (document.fullscreenElement) return document.exitFullscreen().catch(() => {}) })()`
  void e.sender.executeJavaScript(js, true)
})
ipcMain.on('pad-click', (e) => {
  void e.sender.executeJavaScript(`(() => { const el = document.querySelector('[data-pad-target]'); if (!el) return; el.removeAttribute('data-pad-target'); el.click() })()`, true)
})
ipcMain.on('quit-app', () => app.quit())
ipcMain.on('toggle-window-fullscreen', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(!w.isFullScreen()) })

app.whenReady().then(async () => {
  serve()
  // Allow what the page asks for (gamepads, full screen, persistent storage): it only shows its own files.
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(true))
  const win = createWindow()
  if (process.env.PLAY6ON5_SELFTEST) selftest(win, process.env.PLAY6ON5_SELFTEST)
  checkForUpdate(win)
})

// Updates: on each launch the AppImage asks GitHub (sean6on5/play6on5's latest release) for a newer
// version, downloads it in the background and swaps it in when the app closes, in the same file,
// so a Steam shortcut keeps working. Offline, or with no newer release, nothing happens.
// --no-update-check turns it off. Saves (~/.config/play6on5) aren't part of the AppImage.
function checkForUpdate(win) {
  if (!process.env.APPIMAGE || process.argv.includes('--no-update-check')) return   // only a real AppImage can replace itself
  let autoUpdater
  try { ({ autoUpdater } = require('electron-updater')) } catch (e) { console.warn('updater', e); return }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = { info: (m) => console.log('[update]', m), warn: (m) => console.warn('[update]', m), error: (m) => console.warn('[update]', m), debug: () => {} }
  // Testing: a generic feed (a folder with latest-linux.yml and the AppImage) in place of GitHub.
  if (process.env.PLAY6ON5_UPDATE_URL) autoUpdater.setFeedURL({ provider: 'generic', url: process.env.PLAY6ON5_UPDATE_URL })
  const tell = (text) => { if (!win.isDestroyed()) win.webContents.send('update-status', text) }
  autoUpdater.on('update-downloaded', (info) => tell(`Update ${info.version} downloaded: it's used the next time play6on5 starts.`))
  autoUpdater.on('error', (e) => console.warn('[update] error', e?.message ?? e))
  setTimeout(() => { autoUpdater.checkForUpdates().catch((e) => console.warn('[update] check failed', e?.message ?? e)) }, 3000)
}
ipcMain.on('app-version', (e) => { e.returnValue = app.getVersion() })

// PLAY6ON5_SELFTEST=<png path>: load, check the pieces a game needs, save a screenshot, quit.
function selftest(win, shot) {
  win.webContents.on('console-message', (e) => console.log('[page]', e.level ?? '', e.message ?? ''))
  win.webContents.once('did-finish-load', () => setTimeout(async () => {
    const r = await win.webContents.executeJavaScript(`(async () => {
      const out = {}
      for (const f of ['snes9x.wasm', 'gpgx.wasm', 'patches/nhl94-snes-usa-to-franchise-base.bps', 'looks/international.nhl94look.json']) {
        try { const b = await (await fetch(f)).arrayBuffer(); out[f] = b.byteLength } catch (e) { out[f] = String(e) }
      }
      try { const b = await (await fetch('snes9x.wasm')).arrayBuffer(); await WebAssembly.compile(b); out.wasmCompile = 'ok' } catch (e) { out.wasmCompile = String(e) }
      out.indexedDB = await new Promise((res) => { const q = indexedDB.open('selftest', 1); q.onsuccess = () => res('ok'); q.onerror = () => res(String(q.error)) })
      try { const c = new AudioContext(); out.audio = c.state; await c.close() } catch (e) { out.audio = String(e) }
      out.persisted = await navigator.storage.persist?.()
      out.origin = location.origin; out.size = innerWidth + 'x' + innerHeight; out.secure = isSecureContext
      out.startHidden = document.getElementById('start')?.hidden
      out.fonts = document.fonts.size
      // The game screen takes the whole screen by itself when it opens.
      document.getElementById('start').hidden = true; document.getElementById('game').hidden = false
      await new Promise((r) => setTimeout(r, 1500))
      out.gameFullscreen = document.fullscreenElement?.querySelector('#screen-inner') ? 'yes' : 'no'
      return out
    })()`)
    console.log('SELFTEST', JSON.stringify(r))
    const img = await win.webContents.capturePage()
    require('node:fs').writeFileSync(shot, img.toPNG())
    app.quit()
  }, Number(process.env.PLAY6ON5_SELFTEST_WAIT) || 4000))
}
app.on('window-all-closed', () => app.quit())

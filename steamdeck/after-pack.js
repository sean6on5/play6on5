// The AppImage starts this script, which starts the app with --no-sandbox: Chromium's sandbox
// needs a setuid helper an AppImage can't carry, and SteamOS/Bazzite may refuse to start without it.
const fs = require('node:fs')
const path = require('node:path')
exports.default = async (ctx) => {
  if (ctx.electronPlatformName !== 'linux') return
  const exe = path.join(ctx.appOutDir, ctx.packager.executableName)
  fs.renameSync(exe, exe + '-bin')
  fs.writeFileSync(exe, `#!/bin/sh\nHERE="$(dirname "$(readlink -f "$0")")"\nexec "$HERE/${ctx.packager.executableName}-bin" --no-sandbox "$@"\n`, { mode: 0o755 })
}

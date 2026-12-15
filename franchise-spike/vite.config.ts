import { defineConfig } from 'vite'
// NOSE4Web's ROM code is used straight from the sibling folder, unchanged.
export default defineConfig({
  base: './',
  server: {
    fs: { allow: ['..'] },
    // Updates are copied in while the test server runs: read a changed file only once it has
    // stopped changing, so a half-copied file is never served (a half-read style.css breaks the page).
    watch: { awaitWriteFinish: { stabilityThreshold: 500, pollInterval: 100 } },
  },
})

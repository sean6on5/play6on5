// The start page's modes as tabs, like the Franchise Mode menu (Sean 2026-12-21): Play Now,
// Franchise Mode, Tournaments and Settings, one at a time. The open tab is remembered in this browser.
export type StartTab = 'franchise' | 'playnow' | 'tournaments' | 'settings'
const KEY = 'start-tab'

export function showStartTab(tab?: StartTab) {
  const nav = document.getElementById('start-tabs')
  if (!nav) return
  const buttons = [...nav.querySelectorAll<HTMLButtonElement>('button[data-start-tab]')]
  const known = buttons.map((b) => b.dataset.startTab as StartTab)
  let pick = tab ?? (localStorage.getItem(KEY) as StartTab | null) ?? known[0]
  if (!known.includes(pick)) pick = known[0]
  localStorage.setItem(KEY, pick)
  buttons.forEach((b) => b.classList.toggle('on', b.dataset.startTab === pick))
  document.querySelectorAll<HTMLElement>('#begin [data-start-page]').forEach((p) => p.classList.toggle('off-tab', p.dataset.startPage !== pick))
  // Saved games are Franchise Mode's.
  document.getElementById('saves-box')?.classList.toggle('off-tab', pick !== 'franchise')
  document.dispatchEvent(new CustomEvent('start-tab', { detail: pick }))
}

export function mountStartTabs() {
  document.querySelectorAll<HTMLButtonElement>('#start-tabs button[data-start-tab]').forEach((b) =>
    b.addEventListener('click', () => showStartTab(b.dataset.startTab as StartTab)))
  showStartTab()
}

// Yes/no questions in the page's own dialog. The browser's confirm() can be switched off ("don't
// let this page create more dialogs"), and then it answers no without asking.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export function ask(message: string, yes = 'OK', no = 'Cancel'): Promise<boolean> {
  const dlg = $<HTMLDialogElement>('ask-dialog')
  $('ask-text').textContent = message
  const ok = $<HTMLButtonElement>('ask-yes'), cancel = $<HTMLButtonElement>('ask-no')
  ok.textContent = yes; cancel.textContent = no
  return new Promise((resolve) => {
    let answer = false
    ok.onclick = () => { answer = true; dlg.close() }
    cancel.onclick = () => dlg.close()
    dlg.onclose = () => resolve(answer)
    dlg.showModal()
    ok.focus()
  })
}

// A question with a line of text to answer (a name), or null when cancelled.
export function askText(message: string, value: string, yes = 'OK'): Promise<string | null> {
  const input = $<HTMLInputElement>('ask-input')
  input.hidden = false; input.value = value
  const dlg = $<HTMLDialogElement>('ask-dialog')
  const done = ask(message, yes).then((ok) => { input.hidden = true; return ok && input.value.trim() ? input.value.trim() : null })
  input.onkeydown = (e) => { if (e.key === 'Enter') $<HTMLButtonElement>('ask-yes').click() }
  setTimeout(() => { input.focus(); input.select() }, 0)
  void dlg
  return done
}

// A message with one button.
export function tell(message: string): Promise<void> {
  return ask(message, 'OK', '').then(() => undefined)
}

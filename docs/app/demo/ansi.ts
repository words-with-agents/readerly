// Turns the SGR escapes a terminal run writes into spans, so the demo shows the colors a terminal would.
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`)

const classes: Record<number, string> = {
  1: 'bold', 2: 'dim', 3: 'italic', 4: 'underline',
  30: 'black', 31: 'red', 32: 'green', 33: 'yellow', 34: 'blue', 35: 'magenta', 36: 'cyan', 37: 'white', 90: 'gray',
}
const resets: Record<number, number[]> = { 0: [], 22: [1, 2], 23: [3], 24: [4], 39: [30, 31, 32, 33, 34, 35, 36, 37, 90] }

export function ansiToHtml(text: string): string {
  let html = ''
  let open = new Set<number>()
  let last = 0
  const flush = (chunk: string) => {
    if (!chunk) return
    const names = [...open].map(code => `ansi-${classes[code]}`).join(' ')
    html += names ? `<span class="${names}">${escapeHtml(chunk)}</span>` : escapeHtml(chunk)
  }
  for (const match of text.matchAll(/\u001B\[([0-9;]*)m/g)) {
    flush(text.slice(last, match.index))
    last = match.index + match[0].length
    for (const code of (match[1] || '0').split(';').map(Number)) {
      if (code === 0) open = new Set()
      else if (resets[code]) for (const off of resets[code]) open.delete(off)
      else if (classes[code]) {
        if (code >= 30) for (const off of resets[39]!) open.delete(off)
        open.add(code)
      }
    }
  }
  flush(text.slice(last))
  return html
}

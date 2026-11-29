// `styleText` for the browser demo: the same SGR codes Node writes, which ansi.ts turns into spans.
const codes: Record<string, [number, number]> = {
  bold: [1, 22],
  dim: [2, 22],
  italic: [3, 23],
  underline: [4, 24],
  inverse: [7, 27],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  blue: [34, 39],
  magenta: [35, 39],
  cyan: [36, 39],
  white: [37, 39],
  gray: [90, 39],
  grey: [90, 39],
}

export function styleText(format: string | readonly string[], text: string): string {
  let open = ''
  let close = ''
  for (const name of typeof format === 'string' ? [format] : format) {
    const code = codes[name]
    if (!code) continue
    open += `\x1B[${code[0]}m`
    close = `\x1B[${code[1]}m${close}`
  }
  return open + text + close
}

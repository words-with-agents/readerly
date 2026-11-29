// node:util in the browser: the `styleText` readerly's color module calls, emitting the same SGR escapes as Node.
const codes: Record<string, [number, number]> = {
  reset: [0, 0], bold: [1, 22], dim: [2, 22], italic: [3, 23], underline: [4, 24], inverse: [7, 27],
  hidden: [8, 28], strikethrough: [9, 29],
  black: [30, 39], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39], magenta: [35, 39],
  cyan: [36, 39], white: [37, 39], gray: [90, 39], grey: [90, 39],
  redBright: [91, 39], greenBright: [92, 39], yellowBright: [93, 39], blueBright: [94, 39],
  magentaBright: [95, 39], cyanBright: [96, 39], whiteBright: [97, 39],
}

export function styleText(format: string | readonly string[], text: string): string {
  let left = ''
  let right = ''
  for (const name of typeof format === 'string' ? [format] : format) {
    const code = codes[name]
    if (!code) continue
    left += `\u001B[${code[0]}m`
    right = `\u001B[${code[1]}m${right}`
  }
  return `${left}${text}${right}`
}

export function stripVTControlCharacters(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001B\[[0-9;]*[A-Za-z]/g, '')
}

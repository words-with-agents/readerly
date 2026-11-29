// The demo never passes `--input @file`; this only keeps src/prompt.ts importable in the browser.
export function readFile(): Promise<string> {
  return Promise.reject(new Error('The browser demo has no files.'))
}

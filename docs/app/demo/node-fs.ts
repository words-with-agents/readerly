// node:fs/promises in the browser. The demo never passes `--input @file`, so nothing reads a file.
export async function readFile(path: string): Promise<string> {
  throw new Error(`No files in the browser: ${path}`)
}

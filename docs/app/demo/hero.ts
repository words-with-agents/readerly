// The landing hero's reader panels, built from the plain text in docs/content/index.md: the person's output colored the
// way readerly colors it, and GitHub Actions workflow commands as the annotations GitHub lists. test/site-demo.test.ts
// checks the coloring against a real colored run.
import { escapeHtml } from './run.ts'

const span = (classes: string, text: string) => `<span class="${classes}">${escapeHtml(text)}</span>`

/** The terminal reader's output as `ansiToHtml` renders the colored run; a `$ ` line is the command typed. */
export function colorPerson(text: string): string {
  return text.split('\n').map((line) => {
    let m: RegExpExecArray | null
    if ((m = /^\$ (.*)$/.exec(line))) return `${span('rl-dim', '$')} ${escapeHtml(m[1]!)}`
    if ((m = /^✖ (.+)$/.exec(line))) return `${span('rl-red', '✖')} ${span('rl-bold', m[1]!)}`
    if ((m = /^(error|warn )( .+)$/.exec(line)))
      return span(`rl-bold rl-${m[1] === 'error' ? 'red' : 'yellow'}`, m[1]!) + span('rl-bold', m[2]!)
    if ((m = /^([├╰]▶) (\w+:)(.*)$/.exec(line))) return `${span('rl-dim', m[1]!)} ${span('rl-bold', m[2]!)}${escapeHtml(m[3]!)}`
    return escapeHtml(line)
  }).join('\n')
}

export interface Annotation {
  level: 'error' | 'warning' | 'notice'
  title: string
  file: string
  line: string
  message: string
}

/** `::error title=…,file=…,line=…,col=…::message` lines, one annotation each. */
export function annotations(text: string): Annotation[] {
  return text.split('\n').flatMap((line) => {
    const m = /^::(error|warning|notice) (.*?)::(.*)$/.exec(line)
    if (!m) return []
    const props = Object.fromEntries(m[2]!.split(',').map(pair => pair.split('=') as [string, string]))
    return [{ level: m[1] as Annotation['level'], title: props.title ?? '', file: props.file ?? '', line: props.line ?? '', message: m[3]! }]
  })
}

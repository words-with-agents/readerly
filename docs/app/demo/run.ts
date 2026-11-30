// The landing demo's engine: the `acme check` command of test/golden/check.ts, with its findings, run through
// readerly's real `createOut` against a fake terminal. Nothing here formats output; every byte comes from src/.
// test/site-demo.test.ts checks that each reader still prints the goldens.
import { createOut } from '../../../src/out.ts'
import type { DiagnosticRecord, Env, Io, Profile } from '../../../src/types.ts'
import { findings } from '../../../test/golden/check.ts'

/** `echo` is what the person typed at a prompt, as the terminal echoes it. */
export type Stream = 'stdout' | 'stderr' | 'echo'
export interface Write { stream: Stream, text: string }

const routes = ['users', 'billing', 'teams', 'invoices', 'search', 'settings', 'webhooks', 'reports', 'auth', 'files']
const kinds = [
  { code: 'ACME021', message: 'Route param is never read', fix: 'Remove the param or use it' },
  { code: 'ACME022', message: 'Handler returns undefined on one branch' },
  { code: 'ACME023', message: 'Cache header set after the body was sent', fix: 'Set headers before writing the body' },
]

/** `count` more warnings, the same on every run, for the row cap and the agent budget. */
function moreWarnings(count: number): DiagnosticRecord[] {
  return Array.from({ length: count }, (_, i) => {
    const kind = kinds[i % kinds.length]!
    return {
      severity: 'warn',
      code: kind.code,
      message: kind.message,
      ...(kind.fix ? { fix: kind.fix } : {}),
      file: `src/routes/${routes[i % routes.length]}.ts`,
      line: 10 + ((i * 7) % 90),
      column: 3,
    }
  })
}

/** stdin as readline reads it: `data` and `end` events. `answer` types one line. */
export class DemoStdin {
  isTTY: boolean
  readableEnded = false
  destroyed = false
  private listeners: Record<string, ((...args: unknown[]) => void)[]> = {}
  constructor(tty: boolean) {
    this.isTTY = tty
  }

  on(event: string, listener: (...args: unknown[]) => void): this {
    (this.listeners[event] ??= []).push(listener)
    return this
  }

  removeListener(event: string, listener: (...args: unknown[]) => void): this {
    this.listeners[event] = (this.listeners[event] ?? []).filter(l => l !== listener)
    return this
  }

  resume(): this {
    return this
  }

  pause(): this {
    return this
  }

  private emit(event: string, ...args: unknown[]) {
    this.listeners[event]?.slice().forEach(l => l(...args))
  }

  answer(line: string): void {
    if (!this.readableEnded) this.emit('data', `${line}\n`)
  }

  end(): void {
    if (this.readableEnded) return
    this.readableEnded = true
    this.emit('end')
    this.emit('close')
  }
}

export interface Scenario {
  env: Env
  argv: string[]
  stdoutTTY: boolean
  stderrTTY: boolean
  stdinTTY: boolean
  /** Warnings beyond the three of the golden run. */
  more: number
}

export interface Run {
  writes: Write[]
  profile?: Profile
  exitCode?: number
  /** Set while the command waits on a prompt. */
  prompting: boolean
}

export interface RunHandle {
  /** Types one line at the prompt and echoes it. */
  answer: (line: string) => void
  /** Ends stdin, so a waiting prompt resolves to its default and the run finishes. */
  cancel: () => void
  done: Promise<void>
}

/** Runs `acme check` for one scenario; `update` gets the run after every write and at the end. */
export function runCheck(scenario: Scenario, update: (run: Run) => void): RunHandle {
  const run: Run = { writes: [], prompting: false }
  const push = (stream: Stream, text: string) => {
    const last = run.writes.at(-1)
    if (last?.stream === stream) last.text += text
    else run.writes.push({ stream, text })
    run.prompting = stream === 'stderr' && text.startsWith('? ') && scenario.stdinTTY
    update({ ...run, writes: run.writes.map(w => ({ ...w })) })
  }
  const stdin = new DemoStdin(scenario.stdinTTY)
  let clock = 0
  const io: Io = {
    env: scenario.env,
    stdout: { isTTY: scenario.stdoutTTY, columns: 100, write: (chunk: string) => (push('stdout', chunk), true) },
    stderr: { isTTY: scenario.stderrTTY, columns: 100, write: (chunk: string) => (push('stderr', chunk), true) },
    stdin,
    now: () => (clock += 1),
  } as unknown as Io

  const done = (async () => {
    const out = createOut<{ files: number, durationMs: number }>({
      tool: 'acme',
      command: 'check',
      version: '1.2.0',
      argv: scenario.argv,
      io,
      summary: result =>
        result.files === undefined
          ? undefined
          : `in ${result.files} files (${((result.durationMs ?? 0) / 1000).toFixed(1)}s)`,
    })
    run.profile = out.profile
    const scan = out.progress('Scanning files')
    scan.update({ done: 212, total: 212 })
    scan.stop()

    for (const { fixable: _, ...f } of findings) out.diagnostic(f)
    for (const d of moreWarnings(scenario.more)) out.diagnostic(d)
    out.set({ files: 212, durationMs: 840 })

    const fixable = findings.filter(f => f.fixable).length
    const fix = await out.confirm({
      name: 'fix',
      flag: '--fix',
      default: false,
      message: `Apply ${fixable} safe fixes?`,
      reason: `applies ${fixable} safe fixes`,
    })
    run.prompting = false
    if (fix) out.log(`Applied ${fixable} fixes.`)
    out.next('acme explain <code>', 'explains one code')
    run.exitCode = out.end()
    stdin.end()
    update({ ...run, prompting: false, writes: run.writes.map(w => ({ ...w })) })
  })()
  const answer = (line: string) => {
    if (!run.prompting) return
    push('echo', `${line}\n`)
    stdin.answer(line)
  }
  return { answer, cancel: () => stdin.end(), done }
}

const fgClass: Record<number, string> = { 31: 'red', 32: 'green', 33: 'yellow', 36: 'cyan', 90: 'dim' }

export const escapeHtml = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** SGR escapes to spans with `rl-bold`, `rl-dim` and `rl-<color>` classes; any other escape is dropped. */
export function ansiToHtml(text: string): string {
  let bold = false
  let dim = false
  let fg = ''
  let html = ''
  // eslint-disable-next-line no-control-regex
  for (const part of text.split(/(\x1B\[[\d;]*m)/)) {
    // eslint-disable-next-line no-control-regex
    const escape = /^\x1B\[([\d;]*)m$/.exec(part)
    if (escape) {
      for (const code of escape[1]!.split(';').map(Number)) {
        if (code === 0) [bold, dim, fg] = [false, false, '']
        else if (code === 1) bold = true
        else if (code === 2) dim = true
        else if (code === 22) [bold, dim] = [false, false]
        else if (code === 39) fg = ''
        else if (fgClass[code]) fg = fgClass[code]!
      }
      continue
    }
    if (!part) continue
    const classes = [bold && 'rl-bold', dim && 'rl-dim', fg && `rl-${fg}`].filter(Boolean)
    html += classes.length ? `<span class="${classes.join(' ')}">${escapeHtml(part)}</span>` : escapeHtml(part)
  }
  return html
}

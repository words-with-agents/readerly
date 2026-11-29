// The Output tab of /playground: every `acme check` line of run.sh, run in the browser with readerly's own code, with
// the reader it picked, why, and what it wrote to stdout and stderr.
import type { DocsRenderFunction } from '@vite-hub/docs/runnable'
import { ansiToHtml } from '~/demo/ansi'
import { decide, parseScript, run, type Finding } from '~/demo/run'

const SCRIPT = 'run.sh'
const FINDINGS = 'findings.json'

const escape = (text: string) => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`)

function readFindings(text: string | undefined): Finding[] | Error {
  if (text === undefined) return []
  try {
    const value: unknown = JSON.parse(text)
    if (!Array.isArray(value)) return new Error('findings.json must be an array of findings.')
    return value as Finding[]
  }
  catch (error) {
    return error as Error
  }
}

const STYLE = `<style>
  :root { color-scheme: light dark; --fg: #1f2328; --muted: #59636e; --line: #d1d9e0; --accent: #0891b2; --red: #d1242f; --yellow: #9a6700; --green: #1a7f37; }
  @media (prefers-color-scheme: dark) { :root { --fg: #e6edf3; --muted: #8b949e; --line: #30363d; --accent: #22d3ee; --red: #ff7b72; --yellow: #e3b341; --green: #3fb950; } }
  body { margin: 0; padding: 1rem; font: 13px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--fg); background: transparent; }
  section + section { margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid var(--line); }
  h2 { margin: 0; font: inherit; font-weight: 600; overflow-wrap: anywhere; }
  h2::before { content: "$ "; color: var(--accent); }
  .why { margin: .125rem 0 .5rem; color: var(--muted); font-family: system-ui, sans-serif; font-size: 12px; }
  .why b { color: var(--fg); font-weight: 500; }
  .why code { color: var(--accent); }
  pre { display: inline; margin: 0; font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
  .stderr { color: var(--muted); }
  .none { color: var(--muted); font-family: system-ui, sans-serif; }
  .ansi-bold { font-weight: 700; } .ansi-dim { opacity: .6; } .ansi-red { color: var(--red); }
  .ansi-yellow { color: var(--yellow); } .ansi-green { color: var(--green); } .ansi-cyan { color: var(--accent); }
  .ansi-gray { color: var(--muted); }
</style>`

const render: DocsRenderFunction = async (files) => {
  const findings = readFindings(files[FINDINGS])
  if (findings instanceof Error) {
    return {
      html: `${STYLE}<p class="none">${escape(findings.message)}</p>`,
      issues: [{ message: findings.message, file: FINDINGS, line: 1 }],
    }
  }
  const runs = parseScript(files[SCRIPT] ?? '')
  if (runs.length === 0)
    return { html: `${STYLE}<p class="none">Add an <code>acme check</code> line to run.sh.</p>`, issues: [] }

  const sections: string[] = []
  for (const { line, invocation } of runs) {
    const decision = decide(invocation)
    // Nobody answers in the Output tab: the question gets end of input, as from a closed stdin.
    const result = await run(invocation, { findings })
    // A question left unanswered ends without a newline; break the line there so the next write starts on its own.
    const output = result.writes
      .map((write, index) => {
        const text = index < result.writes.length - 1 && !write.text.endsWith('\n') ? `${write.text}\n` : write.text
        return `<pre class="${write.stream}" title="${write.stream}">${ansiToHtml(text)}</pre>`
      })
      .join('')
    // The reader already explains a detected format; a flag or variable is named, and so is an ignored variable.
    const detected = /^(.*)detected /.exec(decision.why)
    const formatWhy = detected
      ? (detected[1] ? ` (${escape(detected[1].replace(/; $/, ''))})` : '')
      : ` from <code>${escape(decision.why)}</code>`
    sections.push(`<section>
      <h2>${escape(line)}</h2>
      <p class="why">reader <b>${decision.reader}</b> because <code>${escape(decision.reason)}</code> · format <b>${escape(decision.format)}</b>${formatWhy} · exit <b>${result.exitCode}</b></p>
      ${output || '<p class="none">No output.</p>'}
    </section>`)
  }
  return { html: `${STYLE}${sections.join('')}`, issues: [] }
}

export default render

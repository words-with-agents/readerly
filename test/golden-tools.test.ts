// design.md "The API": createOut's output is checked against fleet's and glosslint's.
// The expected strings are copied from their own tests:
// - fleet: skillfleet test/cli-contract.test.ts D5, test/cli.test.ts `list --json`, src/cli.ts usageError
// - glosslint: test/cli/check.test.ts
import { describe, expect, it } from "vite-plus/test";
import { failure, FailureError } from "../src/envelope.ts";
import { createOut } from "../src/out.ts";
import { tree } from "../src/tree.ts";
import type { Io, Renderer } from "../src/types.ts";

function pipeIo(): Io & { stdout: { text: string }; stderr: { text: string } } {
  const sink = () => ({
    text: "",
    isTTY: false,
    write(chunk: string) {
      this.text += chunk;
      return true;
    },
  });
  return { env: {}, stdout: sink(), stderr: sink(), stdin: { isTTY: false }, now: () => 0 };
}

describe("fleet through createOut", () => {
  // fleet: --json puts one document on stdout and human lines on stderr; a usage error is
  // `{ ok: false, error }` on stdout plus `fleetrc: <message>` on stderr, exit 2.
  const json: Renderer = {
    entry: (entry) => (entry.type === "log" ? { stderr: `${entry.message}\n` } : undefined),
    render: (run) =>
      run.failure
        ? {
            stdout: `${JSON.stringify({ ok: false, error: run.failure.error.message }, null, 2)}\n`,
            stderr: `fleetrc: ${run.failure.error.message}\n`,
          }
        : { stdout: `${JSON.stringify(run.result, null, 2)}\n` },
  };
  const text: Renderer = {
    entry: (entry) => (entry.type === "log" ? { stdout: `${entry.message}\n` } : undefined),
    render: (run) => (run.failure ? { stderr: `fleetrc: ${run.failure.error.message}\n` } : {}),
  };
  const fleet = (argv: string[], io: Io) =>
    createOut({ tool: "fleetrc", command: "list", argv, io, renderers: { json, text } });

  it("prints list --json as fleet does", () => {
    const io = pipeIo();
    const out = fleet(["--json"], io);
    out.set({ version: 1, lastChange: null, skills: [], files: [], entries: [] });
    expect(out.end()).toBe(0);
    expect(JSON.parse(io.stdout.text)).toEqual({
      version: 1,
      lastChange: null,
      skills: [],
      files: [],
      entries: [],
    });
    expect(io.stdout.text).toBe(
      `${JSON.stringify({ version: 1, lastChange: null, skills: [], files: [], entries: [] }, null, 2)}\n`,
    );
  });

  it("moves human lines to stderr under --json and keeps them on stdout otherwise", () => {
    const piped = pipeIo();
    const out = fleet(["--json"], piped);
    out.log("would merge: ref.md");
    out.end();
    expect(piped.stderr.text).toBe("would merge: ref.md\n");
    expect(JSON.parse(piped.stdout.text)).toEqual({});

    const plain = pipeIo();
    const human = fleet([], plain);
    human.log("would merge: ref.md");
    human.end();
    expect(plain.stdout.text).toBe("would merge: ref.md\n");
    expect(plain.stderr.text).toBe("");
  });

  it("refuses a flag in one line and exit 2, with the document under --json", () => {
    const said = "status changes nothing, so it has no --dry-run";
    const usage = new FailureError(failure("usage", said));

    const plain = pipeIo();
    expect(fleet([], plain).fail(usage)).toBe(2);
    expect(plain.stdout.text).toBe("");
    expect(plain.stderr.text).toBe(`fleetrc: ${said}\n`);

    const piped = pipeIo();
    expect(fleet(["--json"], piped).fail(usage)).toBe(2);
    expect(piped.stdout.text).toBe(`{\n  "ok": false,\n  "error": "${said}"\n}\n`);
    expect(piped.stderr.text).toBe(`fleetrc: ${said}\n`);
  });
});

describe("glosslint through createOut", () => {
  interface Term {
    term: string;
  }
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  // glosslint: a tree per finding, a blank line between them, then one summary line.
  const text: Renderer<{ files: number; withFindings: number }> = {
    render: (run) => {
      const findings = run.entries.flatMap((e) => (e.type === "diagnostic" ? [e.diagnostic] : []));
      const { files = 0, withFindings = 0 } = run.result;
      if (findings.length === 0) return { stdout: `No findings in ${plural(files, "file")}.\n` };
      const blocks = findings.map((d) =>
        tree(
          `[${d.code}] ${d.message} in ${d.file}:${d.line}:${d.column}`,
          [
            ["why", d.why],
            ["fix", d.fix],
            ["term", (d.data as Term).term],
            ["see", d.docs],
          ].filter((b): b is [string, string] => b[1] !== undefined),
        ),
      );
      const summary = `${plural(findings.length, "finding")} in ${withFindings} of ${plural(files, "file")}.`;
      return { stdout: `${blocks.join("\n\n")}\n\n${summary}\n` };
    },
  };

  const finding = (
    code: string,
    message: string,
    at: [string, number, number],
    parts: { why?: string; fix: string; term: string; docs?: string },
  ) => ({
    severity: "warn" as const,
    code,
    message,
    file: at[0],
    line: at[1],
    column: at[2],
    fix: parts.fix,
    data: { term: parts.term },
    ...(parts.why === undefined ? {} : { why: parts.why }),
    ...(parts.docs === undefined ? {} : { docs: parts.docs }),
  });

  it("prints check's findings tree byte for byte", () => {
    const io = pipeIo();
    const out = createOut({ tool: "glosslint", command: "check", io, renderers: { text } });
    for (const d of [
      finding("GLOSSLINT_TERM", '"re-charge point"', ["docs/notes.txt", 2, 24], {
        fix: 'Change to "recharge point": "Old receipts still say recharge point."',
        term: "Recharge point",
      }),
      finding("GLOSSLINT_AVOID", '"rack"', ["docs/riding.md", 7, 51], {
        why: "Racks are unpowered.",
        fix: 'Use "dock": "Unlock a bike at any station. Return it to a free dock when you"',
        term: "Dock, a powered stand where one bike is locked.",
        docs: "https://example.com/docs/docks",
      }),
      finding("GLOSSLINT_TERM", '"e-bike"', ["docs/riding.md", 8, 27], {
        fix: 'Change to "eBike": "finish, and check out our eBike fleet."',
        term: "eBike, a bike with an electric motor.",
      }),
      finding("GLOSSLINT_CASE", '"Day Pass"', ["docs/riding.md", 19, 9], {
        fix: 'Change to "day pass": "- Buy a day pass at the kiosk."',
        term: "Day Pass, unlimited rides for one calendar day.",
      }),
      finding("GLOSSLINT_AVOID", '"hub"', ["docs/stations.mdx", 3, 14], {
        why: "Riders confuse it with the depot.",
        fix: 'Use "station": "## Finding a station"',
        term: "Station, a group of docks at one address.",
      }),
    ])
      out.diagnostic(d);
    out.set({ files: 4, withFindings: 3 });
    // glosslint exits 1 on any finding, warnings included.
    expect(out.end({ status: "failed" })).toBe(1);
    expect(io.stderr.text).toBe("");
    expect(io.stdout.text).toBe(`[GLOSSLINT_TERM] "re-charge point" in docs/notes.txt:2:24
├▶ fix: Change to "recharge point": "Old receipts still say recharge point."
╰▶ term: Recharge point

[GLOSSLINT_AVOID] "rack" in docs/riding.md:7:51
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Unlock a bike at any station. Return it to a free dock when you"
├▶ term: Dock, a powered stand where one bike is locked.
╰▶ see: https://example.com/docs/docks

[GLOSSLINT_TERM] "e-bike" in docs/riding.md:8:27
├▶ fix: Change to "eBike": "finish, and check out our eBike fleet."
╰▶ term: eBike, a bike with an electric motor.

[GLOSSLINT_CASE] "Day Pass" in docs/riding.md:19:9
├▶ fix: Change to "day pass": "- Buy a day pass at the kiosk."
╰▶ term: Day Pass, unlimited rides for one calendar day.

[GLOSSLINT_AVOID] "hub" in docs/stations.mdx:3:14
├▶ why: Riders confuse it with the depot.
├▶ fix: Use "station": "## Finding a station"
╰▶ term: Station, a group of docks at one address.

5 findings in 3 of 4 files.
`);
  });

  it("prints the clean line and exits 0", () => {
    const io = pipeIo();
    const out = createOut({ tool: "glosslint", command: "check", io, renderers: { text } });
    out.set({ files: 1, withFindings: 0 });
    expect(out.end()).toBe(0);
    expect(io.stdout.text).toBe("No findings in 1 file.\n");
  });
});

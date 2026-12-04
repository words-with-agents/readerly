import type { ReaderFlags } from "./types.ts";

const valued = { "--format": "format", "--max-chars": "maxChars", "--input": "input" } as const;

type ValuedFlag = keyof typeof valued;

function isValued(name: string): name is ValuedFlag {
  return Object.hasOwn(valued, name);
}

/** Scans argv for the shared reader flags without throwing; stops at `--` and leaves the rest. */
export function readerFlags(argv: readonly string[]): ReaderFlags {
  const flags: ReaderFlags = {
    json: false,
    full: false,
    noInput: false,
    yes: false,
    verbose: false,
    quiet: false,
    rest: [],
  };
  let skip = false;
  for (const [i, arg] of argv.entries()) {
    if (skip) {
      skip = false;
      continue;
    }
    if (arg === "--") {
      flags.rest.push(...argv.slice(i));
      break;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (isValued(name)) {
      let value: string;
      if (eq !== -1) value = arg.slice(eq + 1);
      else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) value = "";
        else {
          value = next;
          skip = true;
        }
      }
      flags[valued[name]] = value;
      continue;
    }
    switch (arg) {
      case "--json":
        flags.json = true;
        break;
      case "--full":
        flags.full = true;
        break;
      case "--color":
        flags.color = true;
        break;
      case "--no-color":
        flags.color = false;
        break;
      case "--no-input":
      case "--non-interactive":
        flags.noInput = true;
        break;
      case "--yes":
      case "-y":
        flags.yes = true;
        break;
      case "--verbose":
        flags.verbose = true;
        flags.quiet = false;
        break;
      case "--quiet":
        flags.quiet = true;
        flags.verbose = false;
        break;
      default:
        flags.rest.push(arg);
    }
  }
  return flags;
}

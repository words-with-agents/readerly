import { ciName } from "./ci.ts";
import { processIo } from "./io.ts";
import { harnesses, hasMarker, isFalsy, type Marker } from "./registry.ts";
import type { AgentInfo, Detection, Env, Io, Reader } from "./types.ts";

export { ciName } from "./ci.ts";
export { harnesses, type HarnessRow, type Marker } from "./registry.ts";

/** What `detect` reads; each missing field comes from the real process when `detect` is called. */
export interface DetectInput {
  env?: Env;
  stdout?: { isTTY?: boolean; columns?: number };
  stderr?: { isTTY?: boolean };
  stdin?: { isTTY?: boolean };
  /** Skips detection: `true` makes the reader an agent, `false` rules one out. */
  agent?: boolean;
}

interface Hit {
  id: string;
  name: string;
}

const declaredPattern = /^[A-Za-z0-9_.-]{1,64}$/;
const versionPattern = /^\d+(?:[-.]\d+)*$/;
const bareTruthy = new Set(["1", "true", "yes", "on"]);

/** Who reads the output: an agent, CI, a person at a terminal, or a pipe, and why. Synchronous; writes nothing. */
export function detect(input: DetectInput = {}): Detection {
  let io: Io | undefined;
  const real = (): Io => (io ??= processIo());
  const env = input.env ?? real().env;
  const stdout = input.stdout ?? real().stdout;
  const streams = {
    stdout: {
      isTTY: stdout.isTTY === true,
      ...(typeof stdout.columns === "number" ? { columns: stdout.columns } : {}),
    },
    stderr: { isTTY: (input.stderr ?? real().stderr).isTTY === true },
    stdin: { isTTY: (input.stdin ?? real().stdin).isTTY === true },
  };
  const ci = ciName(env);
  const done = (reader: Reader, reason: string, agent?: AgentInfo): Detection => ({
    reader,
    reason,
    ...(agent ? { agent } : {}),
    ...(ci ? { ci: { name: ci } } : {}),
    ...streams,
  });
  const fallback = (reason?: string): Detection => {
    if (ci) return done("ci", reason ?? `CI:${ci}`);
    if (streams.stdout.isTTY) return done("terminal", reason ?? "stdout.isTTY");
    return done("pipe", reason ?? "stdout not a TTY");
  };

  const declaredRaw = isFalsy(env.AI_AGENT) ? undefined : env.AI_AGENT?.trim();
  if (input.agent === true) {
    const markers = env.AI_AGENT === undefined;
    const strong = markers ? markerHit(env, "strong") : undefined;
    const weakAllowed = markers && !ci && !streams.stdout.isTTY;
    const hit = strong ?? (weakAllowed ? markerHit(env, "weak") : undefined);
    const agent = declaredRaw
      ? declared(env, declaredRaw)
      : hit && agentInfo(env, hit.id, { strength: strong ? "strong" : "weak" });
    return done("agent", "override", agent);
  }
  if (input.agent === false) return fallback("override");
  if (env.AI_AGENT !== undefined) {
    if (declaredRaw === undefined) return fallback();
    return done("agent", "AI_AGENT", declared(env, declaredRaw));
  }

  const strong = markerHit(env, "strong");
  if (strong)
    return done(
      "agent",
      `marker:${strong.name}`,
      agentInfo(env, strong.id, { strength: "strong" }),
    );
  if (ci) return fallback();
  if (!streams.stdout.isTTY) {
    const weak = markerHit(env, "weak");
    if (weak)
      return done("agent", `weak:${weak.name}`, agentInfo(env, weak.id, { strength: "weak" }));
  }
  return fallback();
}

function markerName(marker: Marker): string {
  return typeof marker === "string" ? marker : marker[0];
}

function markerHit(env: Env, tier: "strong" | "weak"): Hit | undefined {
  for (const row of harnesses) {
    const marker = row[tier]?.find((candidate) => hasMarker(env, candidate));
    if (marker !== undefined) return { id: row.id, name: markerName(marker) };
  }
  if (tier === "strong" && env.AGENT === "goose" && env.GOOSE_TERMINAL === "1") {
    return { id: "goose", name: "GOOSE_TERMINAL" };
  }
  if (tier === "strong" || isFalsy(env.AGENT)) return undefined;
  const named = env.AGENT?.trim().toLowerCase();
  const id = harnesses.find((row) => row.id === named)?.id ?? "unknown";
  return { id, name: "AGENT" };
}

function declared(env: Env, raw: string): AgentInfo {
  if (!declaredPattern.test(raw)) return agentInfo(env, "unknown", { raw, strength: "declared" });
  const lower = raw.toLowerCase();
  const segments = lower.split("_");
  const last = segments.at(-1);
  const mode = last === "agent" || last === "harness" ? last : undefined;
  if (mode) segments.pop();
  const versionSegment = segments.length > 1 ? segments.at(-1) : undefined;
  const version =
    versionSegment && versionPattern.test(versionSegment)
      ? versionSegment.replaceAll("-", ".")
      : undefined;
  if (version) segments.pop();
  const slug = segments.join("_");
  const id = prefixMatch(lower) ?? (slug === "" || bareTruthy.has(slug) ? "unknown" : slug);
  return agentInfo(env, id, {
    raw,
    ...(version ? { version } : {}),
    ...(mode ? { mode } : {}),
    strength: "declared",
  });
}

function prefixMatch(value: string): string | undefined {
  let best: { id: string; length: number } | undefined;
  for (const row of harnesses) {
    const prefixes = typeof row.prefix === "string" ? [row.prefix] : (row.prefix ?? []);
    for (const prefix of prefixes) {
      const next = value[prefix.length];
      const bounded = next === undefined || next === "_" || next === "-";
      if (bounded && value.startsWith(prefix) && prefix.length > (best?.length ?? 0)) {
        best = { id: row.id, length: prefix.length };
      }
    }
  }
  return best?.id;
}

function agentInfo(env: Env, id: string, base: Omit<AgentInfo, "id">): AgentInfo {
  const row = harnesses.find((candidate) => candidate.id === id);
  const version = base.version ?? read(env, row?.version);
  const sessionId = read(env, row?.session);
  const effort = read(env, row?.effort);
  const threadId = id === "t3-code" ? undefined : read(env, "T3CODE_THREAD_ID");
  return {
    id,
    ...base,
    ...(version ? { version } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(effort ? { effort } : {}),
    ...(threadId ? { wrapper: { id: "t3-code", threadId } } : {}),
  };
}

function read(env: Env, name: string | undefined): string | undefined {
  const value = name === undefined ? undefined : env[name]?.trim();
  return value === "" ? undefined : value;
}

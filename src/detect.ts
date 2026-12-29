import { ciName } from "./ci.ts";
import { processIo } from "./io.ts";
import { detectHost, getHost, hostByPrefix, isFalsy } from "whohosts";
import { allHosts } from "whohosts/adapters";
import type { AgentInfo, Detection, Env, Reader } from "./types.ts";

export { ciName } from "./ci.ts";
export { hosts, type Host, type Marker } from "./registry.ts";

/** What `detect` reads; each missing field comes from the real process when `detect` is called. */
export interface DetectInput {
  env?: Env;
  stdout?: { isTTY?: boolean; columns?: number };
  stderr?: { isTTY?: boolean };
  stdin?: { isTTY?: boolean };
  /** Skips detection: `true` makes the reader an agent, `false` rules one out. */
  agent?: boolean;
}

const declaredPattern = /^[A-Za-z0-9_.-]{1,64}$/;
const versionPattern = /^\d+(?:[-.]\d+)*$/;
const bareTruthy = new Set(["1", "true", "yes", "on"]);

/** Who reads the output: an agent, CI, a person at a terminal, or a pipe, and why. Synchronous; writes nothing. */
export function detect(input: DetectInput = {}): Detection {
  const real = processIo();
  const env = input.env ?? real.env;
  const stdout = input.stdout ?? real.stdout;
  const streams = {
    stdout: {
      isTTY: stdout.isTTY === true,
      ...(typeof stdout.columns === "number" ? { columns: stdout.columns } : {}),
    },
    stderr: { isTTY: (input.stderr ?? real.stderr).isTTY === true },
    stdin: { isTTY: (input.stdin ?? real.stdin).isTTY === true },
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

  if (input.agent === false) return fallback("override");
  const noAgent = () => (input.agent ? done("agent", "override") : fallback());
  const raw = env.AI_AGENT;
  if (raw !== undefined && isFalsy(raw)) return noAgent();

  const weak = !ci && !streams.stdout.isTTY;
  const { agent, wrapper } = detectHost(env, { hosts: allHosts, weak });
  const detected = (reason: string, info: AgentInfo) =>
    done(
      "agent",
      input.agent ? "override" : reason,
      wrapper ? { ...info, wrapper: { id: wrapper.host.id, threadId: wrapper.threadId } } : info,
    );
  if (raw !== undefined) return detected("AI_AGENT", declared(env, raw.trim()));
  if (agent?.via === "strong")
    return detected(
      `marker:${agent.marker}`,
      agentInfo(env, agent.host.id, { strength: "strong" }),
    );
  if (env.AGENT === "goose" && env.GOOSE_TERMINAL === "1")
    return detected("marker:GOOSE_TERMINAL", agentInfo(env, "goose", { strength: "strong" }));
  if (agent)
    return detected(`weak:${agent.marker}`, agentInfo(env, agent.host.id, { strength: "weak" }));
  if (weak && !isFalsy(env.AGENT))
    return detected("weak:AGENT", agentInfo(env, "unknown", { strength: "weak" }));
  return noAgent();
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
  const id = hostByPrefix(lower)?.id ?? (slug === "" || bareTruthy.has(slug) ? "unknown" : slug);
  return agentInfo(env, id, {
    raw,
    ...(version ? { version } : {}),
    ...(mode ? { mode } : {}),
    strength: "declared",
  });
}

function agentInfo(env: Env, id: string, base: Omit<AgentInfo, "id">): AgentInfo {
  const host = getHost(id);
  const version = base.version ?? read(env, host?.env.version);
  const sessionId = read(env, host?.env.session);
  const effort = read(env, host?.env.effort);
  return {
    id,
    ...base,
    ...(version ? { version } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(effort ? { effort } : {}),
  };
}

function read(env: Env, name: string | undefined): string | undefined {
  const value = name === undefined ? undefined : env[name]?.trim();
  return value === "" ? undefined : value;
}

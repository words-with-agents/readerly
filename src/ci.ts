import { hasMarker, type Marker } from "./registry.ts";
import type { Env } from "./types.ts";

const providers: readonly (readonly [name: string, marker: Marker])[] = [
  ["github-actions", "GITHUB_ACTIONS"],
  ["gitlab", "GITLAB_CI"],
  ["circleci", "CIRCLECI"],
  ["travis", "TRAVIS"],
  ["buildkite", "BUILDKITE"],
  ["azure-pipelines", "TF_BUILD"],
  ["bitbucket", "BITBUCKET_BUILD_NUMBER"],
  ["jenkins", "JENKINS_URL"],
  ["teamcity", "TEAMCITY_VERSION"],
  ["drone", "DRONE"],
  ["woodpecker", ["CI", "woodpecker"]],
  ["appveyor", "APPVEYOR"],
  ["vercel", "VERCEL"],
  ["netlify", "NETLIFY"],
  ["cloudflare-pages", "CF_PAGES"],
  ["generic", "CI"],
];

/** The CI provider the env names, `generic` for a bare `CI`, or undefined outside CI and when `CI` is set falsy. */
export function ciName(env: Env): string | undefined {
  const ci = env.CI?.trim().toLowerCase();
  if (ci === "0" || ci === "false" || ci === "no" || ci === "off") return undefined;
  return providers.find(([, marker]) => hasMarker(env, marker))?.[0];
}

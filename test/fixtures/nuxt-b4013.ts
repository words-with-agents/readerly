import { defineDiagnostics } from "nostics";
import type { DiagnosticLike } from "../../src/nostics.ts";

/** Nuxt 4.7.0's NUXT_B4013, reported the way its kit reporter gets it. */
export function nuxtB4013(): DiagnosticLike {
  const reported: DiagnosticLike[] = [];
  const diagnostics = defineDiagnostics({
    codes: {
      NUXT_B4013: {
        why: (p: { name: string; foundPath: string }) =>
          `A \`${p.name}\` middleware already exists at \`${p.foundPath}\`.`,
        fix: "Set `override: true` to replace it.",
        docs: false,
      },
    },
    reporters: [(d) => void reported.push(d)],
  });
  diagnostics.NUXT_B4013({ name: "auth", foundPath: "middleware/auth.ts" });
  return reported[0]!;
}

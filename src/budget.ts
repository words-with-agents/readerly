/** The budget, in characters, of a report for an agent when the caller sets none. */
export const DEFAULT_REPORT_BUDGET = 8000;

/** One group of a budgeted report, such as every finding of one code, measured in characters. */
export interface BudgetGroup {
  /** Severity tier; lower tiers are planned first. */
  tier: number;
  /** The group's header, at its longest. */
  header: number;
  /** Each row, in the order the group prints them. */
  rows: number[];
  /** What showing every row in detail adds on top of the header and all rows. */
  detail: number;
}

export type BudgetUnit =
  | { kind: "header"; group: number }
  | { kind: "row"; group: number }
  | { kind: "detail"; group: number };

export interface GroupShown {
  header: boolean;
  rows: number;
  detail: boolean;
}

export interface BudgetHidden {
  /** Groups whose header is hidden. */
  groups: number;
  /** Rows not shown, including those of hidden groups. */
  rows: number;
  /** Rows not shown in detail. */
  detail: number;
}

/** A group with what the plan shows of it. */
export interface PlannedGroup<Group extends BudgetGroup = BudgetGroup> {
  group: Group;
  shown: GroupShown;
}

/**
 * Plans which units of a report fit `maxChars`, given the `fixed` cost of its head and footer.
 * Each severity tier adds every group header with its first row, then the remaining rows
 * round-robin across the tier's groups, and the first unit that doesn't fit hides everything
 * after it. Detail comes only when nothing is hidden, one whole group at a time, skipping groups
 * that don't fit.
 */
function planUnits<Group extends BudgetGroup>(
  fixed: number,
  groups: readonly Group[],
  maxChars: number,
): { units: BudgetUnit[]; planned: PlannedGroup<Group>[] } {
  const units: BudgetUnit[] = [];
  const planned = groups.map((group, index) => ({
    group,
    index,
    shown: { header: false, rows: 0, detail: false },
  }));
  let used = fixed;
  const fits = (cost: number) => used + cost <= maxChars;
  const byTier = new Map<number, typeof planned>();
  for (const entry of planned) {
    let members = byTier.get(entry.group.tier);
    if (!members) {
      members = [];
      byTier.set(entry.group.tier, members);
    }
    members.push(entry);
  }
  const tiers = [...byTier.keys()].sort((a, b) => a - b);
  for (const tier of tiers) {
    const members = byTier.get(tier)!;
    // A header alone says what is wrong but not where, so it takes its first row along.
    for (const { group, index, shown } of members) {
      const first = group.rows[0];
      if (!fits(group.header + (first ?? 0))) return { units, planned };
      used += group.header + (first ?? 0);
      units.push({ kind: "header", group: index });
      shown.header = true;
      if (first !== undefined) {
        units.push({ kind: "row", group: index });
        shown.rows = 1;
      }
    }
    let active = members.length;
    for (let row = 1; active > 0; row++) {
      // Keep only groups with another turn, in the same order.
      let remaining = 0;
      for (let i = 0; i < active; i++) {
        const entry = members[i]!;
        const { group, index, shown } = entry;
        if (row + 1 < group.rows.length) members[remaining++] = entry;
        const cost = group.rows[row];
        if (cost === undefined) continue;
        if (!fits(cost)) return { units, planned };
        used += cost;
        units.push({ kind: "row", group: index });
        shown.rows++;
      }
      active = remaining;
    }
  }
  for (const { group, index, shown } of planned) {
    if (!fits(group.detail)) continue;
    used += group.detail;
    units.push({ kind: "detail", group: index });
    shown.detail = true;
  }
  return { units, planned };
}

/** The units of `groups` that fit `maxChars`, in the order the plan adds them. */
export function planBudget(
  fixed: number,
  groups: readonly BudgetGroup[],
  maxChars: number,
): BudgetUnit[] {
  return planUnits(fixed, groups, maxChars).units;
}

/** Each group with what fits of it, in input order. */
export function planGroups<Group extends BudgetGroup>(
  fixed: number,
  groups: readonly Group[],
  maxChars: number,
): PlannedGroup<Group>[] {
  return planUnits(fixed, groups, maxChars).planned;
}

/** What each group shows under a planned prefix of units. */
export function shownGroups(
  groups: readonly BudgetGroup[],
  units: readonly BudgetUnit[],
): GroupShown[] {
  const shown: GroupShown[] = groups.map(() => ({ header: false, rows: 0, detail: false }));
  for (const unit of units) {
    const group = shown[unit.group]!;
    if (unit.kind === "header") group.header = true;
    else if (unit.kind === "row") group.rows++;
    else group.detail = true;
  }
  return shown;
}

/** How many groups, rows and details the plan leaves out. */
export function hiddenCounts(
  groups: readonly BudgetGroup[],
  shown: readonly GroupShown[],
): BudgetHidden {
  const hidden: BudgetHidden = { groups: 0, rows: 0, detail: 0 };
  for (const [index, group] of groups.entries()) {
    const state = shown[index]!;
    if (!state.header) hidden.groups++;
    hidden.rows += group.rows.length - (state.header ? state.rows : 0);
    if (!state.detail) hidden.detail += group.rows.length;
  }
  return hidden;
}

/** Whether the plan leaves anything out. */
export function hasHidden(hidden: BudgetHidden): boolean {
  return hidden.groups + hidden.rows + hidden.detail > 0;
}

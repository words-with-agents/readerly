import { expect, test } from "vite-plus/test";
import {
  hiddenCounts,
  planBudget,
  planGroups,
  shownGroups,
  type BudgetGroup,
} from "../src/budget.ts";

const group = (tier: number, rows: number[], detail = 100): BudgetGroup => ({
  tier,
  header: 10,
  rows,
  detail,
});

test("errors are planned before warnings, whatever their order", () => {
  const groups = [group(2, [1, 1]), group(1, [1, 1])];
  const units = planBudget(0, groups, 23);
  expect(units).toEqual([
    { kind: "header", group: 1 },
    { kind: "row", group: 1 },
    { kind: "row", group: 1 },
    { kind: "header", group: 0 },
    { kind: "row", group: 0 },
  ]);
});

test("a header takes its first row, then rows go round-robin across a tier", () => {
  const groups = [group(0, [1, 1, 1]), group(0, [1, 1, 1])];
  const units = planBudget(0, groups, 25);
  expect(units).toEqual([
    { kind: "header", group: 0 },
    { kind: "row", group: 0 },
    { kind: "header", group: 1 },
    { kind: "row", group: 1 },
    { kind: "row", group: 0 },
    { kind: "row", group: 1 },
    { kind: "row", group: 0 },
  ]);
});

test("uneven groups take turns until the next row exceeds the budget", () => {
  const groups = [group(0, [1]), group(0, [1, 2, 3, 4]), group(0, []), group(0, [1, 2, 3])];
  const rows = planBudget(0, groups, 50).filter((unit) => unit.kind === "row");
  expect(rows.map((unit) => unit.group)).toEqual([0, 1, 3, 1, 3, 1]);
});

test("one tier can contain more groups than a function call can take as arguments", () => {
  const groups = Array<BudgetGroup>(150_000).fill(group(0, []));
  expect(planBudget(0, groups, groups.length * 10)).toHaveLength(groups.length);
});

test("the first unit that doesn't fit hides every unit after it", () => {
  // The second group's long first row doesn't fit, so the third group's short one is not planned.
  const groups = [group(0, [1]), group(0, [50]), group(0, [1])];
  expect(planBudget(0, groups, 40)).toEqual([
    { kind: "header", group: 0 },
    { kind: "row", group: 0 },
  ]);
  const shown = shownGroups(groups, planBudget(0, groups, 40));
  expect(hiddenCounts(groups, shown)).toEqual({ groups: 2, rows: 2, detail: 3 });
});

test("the fixed head and footer count against the budget", () => {
  expect(planBudget(95, [group(0, [1])], 100)).toEqual([]);
  expect(planBudget(89, [group(0, [1])], 100)).toHaveLength(2);
});

test("detail comes only once every row is shown, skipping groups it doesn't fit", () => {
  const groups = [group(0, [1, 1], 200), group(0, [1], 5)];
  const units = planBudget(0, groups, 40);
  expect(units.filter((unit) => unit.kind === "detail")).toEqual([{ kind: "detail", group: 1 }]);
  const shown = shownGroups(groups, units);
  expect(shown).toEqual([
    { header: true, rows: 2, detail: false },
    { header: true, rows: 1, detail: true },
  ]);
  expect(hiddenCounts(groups, shown)).toEqual({ groups: 0, rows: 0, detail: 2 });

  const cut = planBudget(0, [group(0, [1, 50], 1)], 30);
  expect(cut.some((unit) => unit.kind === "detail")).toBe(false);
});

test("more budget never shows fewer rows", () => {
  const groups = [group(0, [3, 9, 2, 7]), group(0, [4, 4]), group(1, [5, 1, 1])];
  let previous = groups.map(() => 0);
  for (let maxChars = 0; maxChars <= 120; maxChars++) {
    const rows = shownGroups(groups, planBudget(0, groups, maxChars)).map((state) => state.rows);
    rows.forEach((count, index) => expect(count).toBeGreaterThanOrEqual(previous[index]!));
    previous = rows;
  }
});

test("planGroups pairs each group with what planBudget shows of it", () => {
  const groups = [group(0, [3, 9, 2, 7]), group(0, [4, 4]), group(1, [5, 1, 1], 5)];
  for (let maxChars = 0; maxChars <= 120; maxChars++) {
    const planned = planGroups(0, groups, maxChars);
    expect(planned.map((entry) => entry.group)).toEqual(groups);
    expect(planned.map((entry) => entry.shown)).toEqual(
      shownGroups(groups, planBudget(0, groups, maxChars)),
    );
  }
});

test("plans many interleaved tiers in ascending tier order while preserving input order", () => {
  const groups: BudgetGroup[] = [];
  for (let i = 0; i < 500; i++) {
    groups.push(group(499 - i, [2, 3], 4));
    groups.push(group(i, [1, 2], 4));
  }
  const units = planBudget(0, groups, 200);
  const headers = units.filter((u) => u.kind === "header").map((u) => u.group);
  expect(headers.slice(0, 4)).toEqual([1, 998, 3, 996]);
  const planned = planGroups(0, groups, 200);
  expect(planned.map((entry) => entry.shown)).toEqual(shownGroups(groups, units));
});

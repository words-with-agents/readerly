import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createProgress } from "../src/progress.ts";

const MB = 1024 * 1024;
const label = "Reading your agents' past chats, on this machine only";

/** A stderr that keeps what is written, and a clock the test moves. */
const setup = (tty: boolean, columns = 120) => {
  const written: string[] = [];
  const stderr = { isTTY: tty, columns, write: (text: string) => written.push(text) > 0 };
  let now = 0;
  const progress = createProgress(label, {
    stderr,
    now: () => now,
    shortLabel: "Reading chats locally",
    intro: "The first run reads every transcript; later runs use a cache.",
  });
  return { written, progress, at: (ms: number) => (now = ms) };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createProgress", () => {
  it("fills the bar and gives the time left by bytes, not files", () => {
    const { written, progress, at } = setup(true);
    progress.update({ done: 0, total: 10, doneBytes: 0, totalBytes: 100 * MB });
    at(2500);
    progress.update({ done: 1, total: 10, doneBytes: 75 * MB, totalBytes: 100 * MB });
    expect(written.at(-1)).toBe(
      `\r\u001b[2KReading your agents' past chats, on this machine only  ${"█".repeat(23)}${"░".repeat(7)}  75%  ~1s left`,
    );
    at(5000);
    progress.update({ done: 5, total: 10, doneBytes: 80 * MB, totalBytes: 100 * MB });
    expect(written.at(-1)).toContain("  80%  ~1s left");
    progress.stop();
    expect(written.at(-1)).toBe("\r\u001b[2K");
  });

  it("starts the time left from the bytes done at the first update", () => {
    const { written, progress, at } = setup(true);
    progress.update({ done: 90, total: 100, doneBytes: 90 * MB, totalBytes: 100 * MB });
    at(4000);
    progress.update({ done: 95, total: 100, doneBytes: 92 * MB, totalBytes: 100 * MB });
    expect(written.at(-1)).toContain("  92%  ~16s left");
  });

  it.each([64, 40, 12])("stays on one row at %i columns", (columns) => {
    const { written, progress, at } = setup(true, columns);
    vi.advanceTimersByTime(2000);
    progress.update({ done: 0, total: 10, doneBytes: 0, totalBytes: 100 * MB });
    at(2500);
    progress.update({ done: 1, total: 10, doneBytes: 75 * MB, totalBytes: 100 * MB });
    expect(written.at(-1)).toContain("75%");
    if (columns === 64) expect(written.at(-1)).toContain("~1s left");
    progress.stop();
    expect(written.at(-1)).toBe("\r\u001b[2K");
    for (const row of written) expect(row.slice("\r\u001b[2K".length).length).toBeLessThan(columns);
  });

  it("prints a line every 5 s off a terminal, with files and the share of bytes", () => {
    const { written, progress, at } = setup(false);
    progress.update({ done: 0, total: 2000, doneBytes: 0, totalBytes: 400 * MB });
    at(2000);
    progress.update({ done: 10, total: 2000, doneBytes: 100 * MB, totalBytes: 400 * MB });
    vi.advanceTimersByTime(2000);
    at(3000);
    progress.update({ done: 20, total: 2000, doneBytes: 120 * MB, totalBytes: 400 * MB });
    expect(written).toEqual([
      "The first run reads every transcript; later runs use a cache.\n",
      "Reading your agents' past chats, on this machine only: 10 of 2,000 files, 25%, ~6s left\n",
    ]);
    at(7000);
    progress.update({ done: 1500, total: 2000, doneBytes: 380 * MB, totalBytes: 400 * MB });
    expect(written.at(-1)).toBe(
      "Reading your agents' past chats, on this machine only: 1,500 of 2,000 files, 95%, ~1s left\n",
    );
    progress.stop();
  });

  it("prints nothing for a step done within 2 s", () => {
    const { written, progress, at } = setup(true);
    progress.update({ done: 0, total: 3, doneBytes: 0, totalBytes: 3 * MB });
    at(1500);
    progress.update({ done: 3, total: 3, doneBytes: 3 * MB, totalBytes: 3 * MB });
    progress.stop();
    vi.advanceTimersByTime(5000);
    expect(written).toEqual([]);
  });

  it("counts the share and the time left by done and total without bytes", () => {
    const written: string[] = [];
    let now = 0;
    const progress = createProgress("Scanning files", {
      stderr: { isTTY: false, write: (text: string) => written.push(text) > 0 },
      now: () => now,
    });
    progress.update({ done: 0, total: 400 });
    now = 5000;
    progress.update({ done: 100, total: 400 });
    expect(written).toEqual(["Scanning files: 100 of 400 files, 25%, ~15s left\n"]);
    progress.stop();
  });

  it("prints the label alone when no update came within 2 s", () => {
    const written: string[] = [];
    const progress = createProgress("Scanning files", {
      stderr: { isTTY: true, columns: 80, write: (text: string) => written.push(text) > 0 },
      now: () => 0,
    });
    vi.advanceTimersByTime(2000);
    expect(written).toEqual(["\r\u001b[2KScanning files"]);
    progress.stop();
    expect(written.at(-1)).toBe("\r\u001b[2K");
  });
  it("prints once at 2 s off a terminal when an update and the timer both come due", () => {
    const { written, progress, at } = setup(false);
    at(2000);
    progress.update({ done: 1, total: 10 });
    vi.advanceTimersByTime(2000);
    expect(written.filter((line) => line.startsWith(label))).toHaveLength(1);
    progress.stop();
  });

  it("ignores updates after stop and stops once", () => {
    const { written, progress, at } = setup(true);
    progress.update({ done: 1, total: 10 });
    at(2500);
    progress.update({ done: 2, total: 10 });
    progress.stop();
    const count = written.length;
    at(2700);
    progress.update({ done: 3, total: 10 });
    progress.stop();
    expect(written).toHaveLength(count);
  });

  it("starts the time left over when updates switch from items to bytes", () => {
    const { written, progress, at } = setup(true);
    progress.update({ done: 3, total: 10 });
    at(2500);
    progress.update({ done: 4, total: 10, doneBytes: 4000, totalBytes: 10000 });
    expect(written.at(-1)).not.toContain("left");
    at(3500);
    progress.update({ done: 4, total: 10, doneBytes: 5000, totalBytes: 10000 });
    expect(written.at(-1)).toContain("  50%  ~5s left");
  });

  it("keeps the bar full when done passes total", () => {
    const { written, progress, at } = setup(true);
    progress.update({ done: 0, total: 10 });
    at(2500);
    expect(() => progress.update({ done: 12, total: 10 })).not.toThrow();
    expect(written.at(-1)).toContain("100%");
    progress.stop();
  });
});

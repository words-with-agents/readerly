import { processIo } from "./io.ts";
import type { Progress, ProgressUpdate, Writer } from "./types.ts";

export interface ProgressOptions {
  /** Where the progress goes; `processIo().stderr` when absent. */
  stderr?: Writer;
  /** Milliseconds since the epoch; `processIo().now` when absent. */
  now?: () => number;
  /** The label for a terminal too narrow for `label`. */
  shortLabel?: string;
  /** A line printed once before the first progress line off a terminal. */
  intro?: string;
  /** What `done` and `total` count, in the line off a terminal. Defaults to `files`. */
  unit?: string;
}

const duration = (seconds: number) => {
  const whole = Math.max(1, Math.round(seconds));
  return whole < 60
    ? `~${whole}s`
    : `~${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, "0")}s`;
};

const count = (n: number) => n.toLocaleString("en-US");

const amount = (p: ProgressUpdate): [done: number, total: number] =>
  p.totalBytes ? [p.doneBytes ?? 0, p.totalBytes] : [p.done, p.total];

/**
 * Progress on stderr for a step that takes over 2 s: on a terminal one line with a bar, the share
 * and the time left, rewritten in place and cleared on stop; elsewhere a line every 5 s.
 */
export function createProgress(label: string, options: ProgressOptions = {}): Progress {
  const io = processIo();
  const stderr = options.stderr ?? io.stderr;
  const clock = options.now ?? (() => io.now());
  const shortLabel = options.shortLabel ?? label;
  const unit = options.unit ?? "files";
  const started = clock();
  const tty = stderr.isTTY === true;
  let latest: ProgressUpdate | undefined;
  // Where the measured work began: what was done before the first update counts as done at once.
  let from: { done: number; at: number } | undefined;
  let printed = 0;
  let shown = false;
  let stopped = false;
  const statusLine = () => {
    const limit = Math.max(0, (stderr.columns ?? 80) - 1);
    if (!latest) return !tty || label.length <= limit ? label : shortLabel.slice(0, limit);
    const [done, total] = amount(latest);
    const share = total > 0 ? Math.min(1, Math.max(0, done / total)) : 1;
    const percent = `${Math.floor(share * 100)}%`;
    const moved = done - (from?.done ?? done);
    const elapsed = (clock() - (from?.at ?? clock())) / 1000;
    const left =
      moved > 0 && done < total && elapsed >= 1
        ? [`${duration(((total - done) * elapsed) / moved)} left`]
        : [];
    if (!tty)
      return `${label}: ${count(latest.done)} of ${count(latest.total)} ${unit}, ${[percent, ...left].join(", ")}`;
    const status = [percent, ...left].join("  ");
    const width = Math.min(30, limit - label.length - status.length - 4);
    if (width < 10) {
      const fallbacks = [
        `${label}: ${status}`,
        `${shortLabel}: ${status}`,
        `${shortLabel}: ${percent}`,
        status,
      ];
      return fallbacks.find((candidate) => candidate.length <= limit) ?? percent.slice(0, limit);
    }
    const filled = Math.round(share * width);
    return `${label}  ${"█".repeat(filled)}${"░".repeat(width - filled)}  ${status}`;
  };
  const show = () => {
    clearTimeout(timer);
    if (!tty && !shown && options.intro !== undefined) stderr.write(`${options.intro}\n`);
    if (tty) stderr.write(`\r\u001b[2K${statusLine()}`);
    else stderr.write(`${statusLine()}\n`);
    printed = clock();
    shown = true;
  };
  const timer: ReturnType<typeof setTimeout> = setTimeout(show, 2000);
  // The docs demo runs this in a browser, where a timer is a number with no `unref`.
  const unrefable: { unref?: () => unknown } = timer;
  unrefable.unref?.();
  return {
    update: (progress) => {
      if (stopped) return;
      // Switching between counting items and bytes starts the time-left estimate over.
      if (latest && Boolean(latest.totalBytes) !== Boolean(progress.totalBytes)) from = undefined;
      from ??= { done: amount(progress)[0], at: clock() };
      latest = progress;
      if (clock() - started < 2000) return;
      if (tty ? clock() - printed >= 100 : clock() - printed >= 5000) show();
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      if (shown && tty) stderr.write("\r\u001b[2K");
    },
  };
}

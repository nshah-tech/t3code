// oxlint-disable effecttsgo/global-date -- Daily targets follow the local calendar.
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";

const MINUTE = 60_000;
// Matches the server: a smaller move is jitter in the reported reset, not a new week.
const RESET_JITTER = 60 * MINUTE;

// Rounds the way remaining percentages do, so today's numbers add up with the weekly bar.
const wholePercent = (used: number) => 100 - Math.round(100 - used);

export interface PacedDay {
  /** Local midnight that starts the day. */
  readonly at: number;
  readonly kind: "past" | "today" | "later";
  /** Share of the weekly limit: used so far, or an estimate for `later`. */
  readonly percent: number;
}

/** One account's plan for today. Every percentage is a share of its weekly limit. */
export type WeeklyPace = {
  readonly resetsAt: number;
  /** Used before the first day in `days`, when readings start partway through the week. */
  readonly earlierPercent: number;
  readonly days: readonly PacedDay[];
} & (
  | {
      readonly status: "target";
      readonly targetPercent: number;
      readonly usedPercent: number;
      /** Negative once today's use passes the target. */
      readonly leftPercent: number;
      /** The weekly balance to end today with. */
      readonly remainingTonight: number;
    }
  | { readonly status: "dayOff"; readonly usedPercent: number; readonly remainingTonight: number }
  /** T3 has not seen this account since before today. */
  | { readonly status: "unknown"; readonly remainingTonight: null }
);

function localDay(at: number, offset = 0): number {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

function localNoon(day: number): number {
  const date = new Date(day);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime();
}

/**
 * Splits what a weekly limit had left this morning across the work days before it resets.
 * Null when there is no plan to make: pacing is off, or the window is not weekly, has no reset time,
 * or has no readings from this week.
 */
export function weeklyPace(input: {
  readonly window: ServerProviderUsageWindow;
  readonly weeklyReadings: ServerProvider["weeklyReadings"];
  /** Weekday numbers, 0 = Sunday. Null when pacing is off. */
  readonly workDays: readonly number[] | null;
  readonly now: number;
}): WeeklyPace | null {
  const { window, workDays, now } = input;
  const recorded = input.weeklyReadings?.find((entry) => entry.windowId === window.id);
  const resetsAt = Date.parse(window.resetsAt ?? "");
  if (
    window.kind !== "weekly" ||
    window.windowDurationMins === undefined ||
    recorded === undefined ||
    workDays === null ||
    workDays.length === 0 ||
    !(resetsAt > now) ||
    // A hub can report the new week before the signed-in account's readings start over.
    Math.abs(Date.parse(recorded.resetsAt) - resetsAt) >= RESET_JITTER
  ) {
    return null;
  }
  const startsAt = resetsAt - window.windowDurationMins * MINUTE;
  const readings = recorded.readings.map(([minute, percent]) => ({
    at: minute * MINUTE,
    percent: wholePercent(percent),
  }));
  const usedNow = wholePercent(window.usedPercent);
  const usedAt = (at: number) =>
    at <= startsAt ? 0 : (readings.findLast((reading) => reading.at < at)?.percent ?? null);

  const today = localDay(now);
  const isWorkDay = (day: number) => workDays.includes(new Date(day).getDay());
  const workDaysLeft: number[] = [];
  for (let day = today; day < resetsAt; day = localDay(day, 1)) {
    // The day a week ends counts only when most of it comes before the reset.
    const counts = day === today || localDay(day, 1) <= resetsAt || resetsAt >= localNoon(day);
    if (counts && isWorkDay(day)) workDaysLeft.push(day);
  }

  const days: PacedDay[] = [];
  let earlierPercent = 0;
  for (let day = localDay(startsAt); day < today; day = localDay(day, 1)) {
    const before = usedAt(day);
    const after = usedAt(localDay(day, 1));
    if (after === null) continue;
    if (before === null) {
      earlierPercent = after;
      continue;
    }
    const percent = Math.max(0, after - before);
    if (percent > 0 || isWorkDay(day)) days.push({ at: day, kind: "past", percent });
  }

  const morning = usedAt(today);
  if (morning === null) {
    return { status: "unknown", resetsAt, earlierPercent: usedNow, days, remainingTonight: null };
  }
  // A reset credit can empty the week without moving its reset, which starts today over.
  const opening = Math.min(
    morning,
    usedNow,
    ...readings.filter((reading) => reading.at >= today).map((reading) => reading.percent),
  );
  const usedPercent = usedNow - opening;
  const worksToday = workDaysLeft[0] === today;
  if (usedPercent > 0 || worksToday) days.push({ at: today, kind: "today", percent: usedPercent });
  const later = worksToday ? workDaysLeft.slice(1) : workDaysLeft;
  const targetPercent = worksToday ? Math.round((100 - opening) / workDaysLeft.length) : 0;
  const share = (100 - Math.max(usedNow, opening + targetPercent)) / Math.max(1, later.length);
  for (const day of later) days.push({ at: day, kind: "later", percent: Math.round(share) });

  const week = { resetsAt, earlierPercent, days, remainingTonight: 100 - opening - targetPercent };
  return worksToday
    ? {
        ...week,
        status: "target",
        targetPercent,
        usedPercent,
        leftPercent: targetPercent - usedPercent,
      }
    : { ...week, status: "dayOff", usedPercent };
}

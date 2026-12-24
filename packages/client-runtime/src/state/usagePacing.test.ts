// oxlint-disable effecttsgo/global-date -- Tests exercise local calendar day boundaries.
import { describe, expect, it } from "vite-plus/test";

import { weeklyPace } from "./usagePacing.ts";

// January 2026: the 6th is a Tuesday, the 7th a Wednesday, the 10th a Saturday.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 0, day, hour, minute);

function pace(input: {
  readonly now: Date;
  readonly resetsAt: Date;
  readonly used: number;
  readonly readings: ReadonlyArray<readonly [Date, number]>;
  readonly recordedReset?: Date;
}) {
  const resetsAt = input.resetsAt.toISOString();
  return weeklyPace({
    window: {
      id: "weekly",
      kind: "weekly",
      label: "Weekly",
      usedPercent: input.used,
      resetsAt,
      windowDurationMins: 7 * 24 * 60,
    },
    weeklyReadings: [
      {
        windowId: "weekly",
        resetsAt: (input.recordedReset ?? input.resetsAt).toISOString(),
        readings: input.readings.map(([time, percent]) => [time.getTime() / 60_000, percent]),
      },
    ],
    workDays: [1, 2, 3, 4, 5],
    now: input.now.getTime(),
  });
}

describe("weeklyPace", () => {
  it.each([
    {
      name: "resets Monday morning, so Monday is not one of its days",
      resetsAt: at(12, 9),
      opening: 34,
      used: 58,
      expected: { targetPercent: 22, usedPercent: 24, leftPercent: -2, remainingTonight: 44 },
      later: [21, 21],
    },
    {
      name: "resets Friday morning",
      resetsAt: at(9, 9),
      opening: 56,
      used: 66,
      expected: { targetPercent: 22, usedPercent: 10, leftPercent: 12, remainingTonight: 22 },
      later: [22],
    },
    {
      name: "resets Tuesday afternoon, so Tuesday counts",
      resetsAt: at(13, 16),
      opening: 10,
      used: 18,
      expected: { targetPercent: 18, usedPercent: 8, leftPercent: 10, remainingTonight: 72 },
      later: [18, 18, 18, 18],
    },
  ])("shares out this morning's balance when it $name", (account) => {
    const plan = pace({
      now: at(7, 15),
      resetsAt: account.resetsAt,
      used: account.used,
      readings: [
        [at(6, 17), account.opening],
        [at(7, 10), account.used],
      ],
    });
    expect(plan).toMatchObject({ status: "target", ...account.expected });
    expect(plan?.days.filter(({ kind }) => kind === "later").map(({ percent }) => percent)).toEqual(
      account.later,
    );
  });

  it("starts the new week as soon as it resets", () => {
    const plan = pace({
      now: at(6, 16, 30),
      resetsAt: at(13, 16),
      used: 0,
      readings: [[at(6, 16, 15), 0]],
    });
    expect(plan).toMatchObject({ status: "target", targetPercent: 17, leftPercent: 17 });
  });

  it("sets no target on a day off, and lowers later ones by what it uses", () => {
    const plan = pace({
      now: at(10, 12),
      resetsAt: at(13, 16),
      used: 60,
      readings: [
        [at(9, 17), 50],
        [at(10, 11), 60],
      ],
    });
    expect(plan).toMatchObject({ status: "dayOff", usedPercent: 10, remainingTonight: 50 });
    expect(plan?.days.slice(-2).map(({ percent }) => percent)).toEqual([20, 20]);
  });

  it("does not guess this morning's balance from a reading taken today", () => {
    const plan = pace({
      now: at(7, 15),
      resetsAt: at(12, 9),
      used: 58,
      readings: [[at(7, 10), 50]],
    });
    expect(plan).toMatchObject({ status: "unknown", remainingTonight: null });
  });

  it("ignores readings left over from last week", () => {
    const plan = pace({
      now: at(7, 15),
      resetsAt: at(13, 16),
      recordedReset: at(6, 16),
      used: 5,
      readings: [[at(6, 15), 80]],
    });
    expect(plan).toBeNull();
  });

  it("rounds half percentages like the weekly balance", () => {
    const plan = pace({
      now: at(7, 15),
      resetsAt: at(12, 9),
      used: 58.5,
      readings: [[at(6, 17), 34]],
    });
    // The weekly bar shows 58.5% used as 42% left.
    expect(plan).toMatchObject({ usedPercent: 24, leftPercent: -2, remainingTonight: 44 });
  });

  it("starts today over when a reset credit empties the week", () => {
    const plan = pace({
      now: at(7, 15),
      resetsAt: at(12, 9),
      used: 5,
      readings: [
        [at(6, 17), 70],
        [at(7, 10), 0],
        [at(7, 14), 5],
      ],
    });
    expect(plan).toMatchObject({ status: "target", targetPercent: 33, usedPercent: 5 });
  });
});

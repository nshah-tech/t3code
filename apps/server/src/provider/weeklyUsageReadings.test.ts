import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";

import { withWeeklyReadings } from "./weeklyUsageReadings.ts";

const RESET = "2026-01-12T09:00:00.000Z";
const minute = (time: string) => Date.parse(time) / 60_000;

function check(
  checkedAt: string,
  usedPercent: number,
  { resetsAt = RESET, email = "a@example.com" } = {},
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make("codex"),
    driver: ProviderDriverKind.make("codex"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated", email },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt,
      windows: [{ id: "weekly", kind: "weekly", label: "Weekly", usedPercent, resetsAt }],
    },
  };
}

const readings = (...checks: readonly ServerProvider[]) =>
  checks.reduce<ServerProvider | undefined>(withWeeklyReadings, undefined)?.weeklyReadings?.[0]
    ?.readings;

it("keeps the last change in each quarter hour of a week", () => {
  expect(
    readings(
      check("2026-01-06T23:46:00.000Z", 30),
      check("2026-01-06T23:58:00.000Z", 34),
      check("2026-01-07T00:03:00.000Z", 34),
      // The reported reset drifts by a second between checks.
      check("2026-01-07T10:05:00.000Z", 40, { resetsAt: "2026-01-12T09:00:01.000Z" }),
    ),
  ).toEqual([
    [minute("2026-01-06T23:45:00.000Z"), 34],
    [minute("2026-01-07T10:00:00.000Z"), 40],
  ]);
});

it.each([
  ["the week resets", { resetsAt: "2026-01-19T09:00:00.000Z" }],
  ["another account signs in", { email: "b@example.com" }],
])("starts over when %s", (_, change) => {
  expect(
    readings(check("2026-01-07T10:00:00.000Z", 40), check("2026-01-12T10:00:00.000Z", 3, change)),
  ).toEqual([[minute("2026-01-12T10:00:00.000Z"), 3]]);
});

it("forgets an account once it signs out", () => {
  const { usageLimits: _none, ...signedOut } = check("2026-01-07T11:00:00.000Z", 0);
  expect(
    readings(
      check("2026-01-07T10:00:00.000Z", 40),
      { ...signedOut, auth: { status: "unauthenticated" } },
      check("2026-01-07T12:00:00.000Z", 5, { email: "b@example.com" }),
    ),
  ).toEqual([[minute("2026-01-07T12:00:00.000Z"), 5]]);
});

it("survives a check that reports no limits", () => {
  const { usageLimits: _none, ...failed } = check("2026-01-07T11:00:00.000Z", 0);
  expect(readings(check("2026-01-07T10:00:00.000Z", 40), failed)).toEqual([
    [minute("2026-01-07T10:00:00.000Z"), 40],
  ]);
});

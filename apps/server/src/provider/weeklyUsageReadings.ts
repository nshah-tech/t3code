import type { ServerProviderWeeklyReadings } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";

const MINUTE = 60_000;
// Every time zone's midnight falls on a quarter hour, so one reading per slot keeps each day exact.
const SLOT_MINUTES = 15;
// Providers report a week's reset with small jitter; a real reset moves it much further.
const RESET_JITTER = 60 * MINUTE;

const changed = (before: string | undefined, after: string | undefined) =>
  before !== undefined && after !== undefined && before !== after;

/** Carries weekly readings onto `next` and adds what its latest check saw. */
export function withWeeklyReadings(
  previous: ServerProvider | undefined,
  next: ServerProvider,
): ServerProvider {
  const kept =
    previous === undefined ||
    // Whoever signs in next may be someone else.
    next.auth.status === "unauthenticated" ||
    changed(previous.auth.email, next.auth.email) ||
    changed(previous.auth.workspaceId, next.auth.workspaceId)
      ? []
      : (previous.weeklyReadings ?? []);
  const byWindow = new Map(kept.map((entry) => [entry.windowId, entry]));
  const checkedAt = Date.parse(next.usageLimits?.checkedAt ?? "");
  if (Number.isFinite(checkedAt)) {
    const slot = Math.floor(checkedAt / MINUTE / SLOT_MINUTES) * SLOT_MINUTES;
    for (const window of next.usageLimits?.windows ?? []) {
      if (window.kind !== "weekly" || window.resetsAt === undefined) continue;
      const entry = byWindow.get(window.id);
      const sameWeek =
        entry !== undefined &&
        Math.abs(Date.parse(entry.resetsAt) - Date.parse(window.resetsAt)) < RESET_JITTER;
      const readings: ServerProviderWeeklyReadings["readings"] = sameWeek ? entry.readings : [];
      const last = readings.at(-1);
      if (last && (slot < last[0] || window.usedPercent === last[1])) continue;
      byWindow.set(window.id, {
        windowId: window.id,
        resetsAt: sameWeek ? entry.resetsAt : window.resetsAt,
        readings: [
          ...(last?.[0] === slot ? readings.slice(0, -1) : readings),
          [slot, window.usedPercent],
        ],
      });
    }
  }
  const { weeklyReadings: _reported, ...provider } = next;
  return byWindow.size === 0 ? provider : { ...provider, weeklyReadings: [...byWindow.values()] };
}

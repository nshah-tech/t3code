import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  type PacedDay,
  type WeeklyPace,
  weeklyPace,
} from "@t3tools/client-runtime/state/usage-pacing";
import type { LimitPoolMember } from "@t3tools/shared/usageLimits";
import { T, Var, useGT, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { useClientSettings, usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { providerClients } from "../settings/providerDriverMeta";
import { weekdayShortLabel } from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { usePacingWorkDays } from "./UsageLimits";
import { AccountName, accountInitials } from "./UsageLimitsPooled";

interface PacedAccount {
  readonly account: LimitPoolMember["account"];
  readonly pace: WeeklyPace;
  readonly color: string;
}

const CARD_COLUMNS = "grid items-center gap-x-6 gap-y-3 md:grid-cols-[11rem_minmax(0,1fr)]";

const isOver = (pace: WeeklyPace) => pace.status === "target" && pace.leftPercent < 0;

/** What each account can still use today to make its weekly limit last its work days. */
export function TodayCard({
  members,
  color,
  now,
}: {
  readonly members: readonly LimitPoolMember[];
  readonly color: string;
  readonly now: number;
}) {
  const workDays = usePacingWorkDays();
  const gt = useGT();
  const weekId = useId();
  const [showWeek, setShowWeek] = useState(false);
  const accounts = members.flatMap(({ account, window }): PacedAccount[] => {
    const pace = weeklyPace({ window, weeklyReadings: account.weeklyReadings, workDays, now });
    return pace
      ? [{ account, pace, color: normalizeProviderAccentColor(account.accentColor) ?? color }]
      : [];
  });
  if (accounts.length === 0) return null;
  return (
    <div className="@container/pool flex flex-col gap-4 rounded-lg border border-border/60 p-4">
      <div className={CARD_COLUMNS}>
        <div className="flex flex-col items-start gap-1">
          <span className="text-sm font-medium text-foreground">
            {gt({ context: "today's share of the weekly limit" })`Today`}
          </span>
          <TodaySummary accounts={accounts} />
          <span className="-ms-2">
            <Button
              variant="ghost-muted"
              size="xs"
              aria-expanded={showWeek}
              aria-controls={weekId}
              onClick={() => setShowWeek(!showWeek)}
            >
              {showWeek ? gt`Hide week` : gt`Show week`}
              <ChevronDownIcon aria-hidden className={cn("size-3.5", showWeek && "rotate-180")} />
            </Button>
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-1 @2xl/pool:flex-row">
          {accounts.map((entry) => (
            <TodayBar key={entry.account.key} {...entry} showAccountName={members.length > 1} />
          ))}
        </div>
      </div>
      <div
        id={weekId}
        hidden={!showWeek}
        className="flex flex-col gap-4 border-t border-border/60 pt-4 [&[hidden]]:hidden"
      >
        {accounts.map((entry) => (
          <WeekRow key={entry.account.key} {...entry} now={now} />
        ))}
        <p className="text-xs text-muted-foreground">
          <T>
            Each row runs from an account’s last weekly reset to its next one. Dashed days are
            estimates.
          </T>
        </p>
      </div>
    </div>
  );
}

function TodaySummary({ accounts }: { readonly accounts: readonly PacedAccount[] }) {
  const gt = useGT();
  const targets = accounts.filter(({ pace }) => pace.status === "target");
  const over = targets.filter(({ pace }) => isOver(pace));
  const [only] = accounts;
  if (accounts.length === 1 && only?.pace.status === "target") {
    const { leftPercent } = only.pace;
    return (
      <span className="flex items-baseline gap-2">
        <span
          className={cn(
            "text-3xl font-semibold tabular-nums",
            leftPercent < 0 ? "text-warning-foreground" : "text-foreground",
          )}
        >
          {Math.abs(leftPercent)}%
        </span>
        <span className="text-sm text-muted-foreground">
          {leftPercent < 0 ? (
            <T context="usage past today's target">over</T>
          ) : (
            <T context="remaining usage percentage">left</T>
          )}
        </span>
      </span>
    );
  }
  if (targets.length === 0) {
    const waiting = accounts.some(({ pace }) => pace.status === "unknown");
    return (
      <>
        <span className="text-xl font-semibold text-muted-foreground">
          {waiting ? gt`Not ready yet` : gt`Day off`}
        </span>
        <span className="text-xs text-muted-foreground">
          {waiting
            ? gt`No reading from before today. Targets begin on your next work day.`
            : gt`No target today. Anything you use lowers later targets.`}
        </span>
      </>
    );
  }
  const [first] = over;
  return (
    <>
      <T>
        <span className="flex items-baseline gap-2">
          <span className="text-3xl font-semibold text-foreground tabular-nums">
            <Var>{targets.length - over.length}</Var> of <Var>{targets.length}</Var>
          </span>{" "}
          <span className="text-sm text-muted-foreground">on target</span>
        </span>
      </T>
      {over.length === 1 && first?.pace.status === "target" ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          {gt`${{
            name:
              first.account.displayName ??
              (first.account.email
                ? accountInitials(first.account.email)
                : (providerClients.get(first.account.driver)?.label ?? first.account.driver)),
          }} is ${{ percent: -first.pace.leftPercent }}% over`}
        </span>
      ) : null}
    </>
  );
}

function TodayBar({
  account,
  pace,
  color,
  showAccountName,
}: PacedAccount & { readonly showAccountName: boolean }) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const over = isOver(pace);
  let fill = 0;
  let status: string | null = null;
  let badge: string | null = null;
  if (pace.status === "target") {
    const { leftPercent, targetPercent, usedPercent } = pace;
    const shown = showUsed ? usedPercent : leftPercent;
    fill = over ? 100 : targetPercent === 0 ? 0 : (shown / targetPercent) * 100;
    status = over
      ? gt`${{ percent: -leftPercent }}% over`
      : gt`${{ remaining: leftPercent }}% left`;
    badge = gt`${{ used: usedPercent }}% of ${{ target: targetPercent }}%`;
  } else if (pace.status === "dayOff") {
    status = gt`Day off`;
    badge = pace.usedPercent > 0 ? gt`${{ used: pace.usedPercent }}% used` : null;
  } else {
    status = gt`Not ready yet`;
  }
  return (
    <div className="relative h-8 min-w-0 shrink-0 overflow-hidden rounded-md bg-muted @2xl/pool:flex-1">
      <div
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-0 rounded-md",
          over ? "bg-warning/15" : "opacity-35",
        )}
        style={{ width: `${fill}%`, ...(over ? {} : { backgroundColor: color }) }}
      />
      <div className="relative flex h-full min-w-0 items-center gap-1.5 px-2 text-xs">
        {/* A provider's only account already has its reading in the headline. */}
        {showAccountName ? (
          <>
            <AccountName
              account={account}
              className="min-w-0 truncate font-medium text-foreground"
            />
            <span
              className={cn(
                "shrink-0 font-semibold tabular-nums",
                over
                  ? "text-warning-foreground"
                  : pace.status === "target"
                    ? "text-foreground"
                    : "text-muted-foreground",
              )}
            >
              {status}
            </span>
          </>
        ) : null}
        {badge ? <BarBadge>{badge}</BarBadge> : null}
      </div>
    </div>
  );
}

function BarBadge({ children }: { readonly children: ReactNode }) {
  return (
    <span className="ms-auto min-w-0 truncate rounded-sm bg-background/85 px-1.5 py-0.5 text-2xs text-foreground tabular-nums">
      {children}
    </span>
  );
}

function WeekRow({ account, pace, color, now }: PacedAccount & { readonly now: number }) {
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  const resetsAt = formatUpcomingTimestamp(
    new Date(pace.resetsAt).toISOString(),
    timestampFormat,
    now,
    undefined,
    m,
  );
  return (
    <div className={CARD_COLUMNS}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <AccountName account={account} className="truncate text-xs font-medium text-foreground" />
        <span className="text-xs text-muted-foreground">{gt`Resets ${{ resetsAt }}`}</span>
      </div>
      {pace.status === "unknown" ? (
        <span className="text-xs text-muted-foreground">{gt`No reading from before today.`}</span>
      ) : (
        <ol className="flex min-w-0 gap-1">
          {pace.earlierPercent > 0 ? (
            <DaySegment
              label={gt({ context: "days of this week before tracking started" })`Earlier`}
              kind="past"
              percent={pace.earlierPercent}
              color={color}
            />
          ) : null}
          {pace.days.map(({ at, kind, percent }) => (
            <DaySegment
              key={at}
              label={
                kind === "today"
                  ? gt({ context: "today's share of the weekly limit" })`Today`
                  : weekdayShortLabel(new Date(at).getDay())
              }
              kind={kind}
              percent={percent}
              target={kind === "today" && pace.status === "target" ? pace.targetPercent : percent}
              color={color}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function DaySegment({
  label,
  kind,
  percent,
  target = percent,
  color,
}: {
  readonly label: string;
  readonly kind: PacedDay["kind"];
  readonly percent: number;
  readonly target?: number;
  readonly color: string;
}) {
  const over = percent > target;
  const size = Math.max(percent, target);
  return (
    <li
      // A day's width is its share of the week, with room for its label when the share is tiny.
      style={{ flexGrow: Math.max(size, 11) }}
      className={cn(
        "relative h-9 min-w-0 basis-0 overflow-hidden rounded-md text-xs @2xl/pool:h-8",
        kind === "later" ? "border border-dashed border-border" : "bg-muted",
      )}
    >
      {kind !== "later" && size > 0 ? (
        <div
          aria-hidden
          className={cn(
            "absolute inset-y-0 left-0 rounded-md",
            over ? "bg-warning/15" : "opacity-35",
          )}
          style={{
            width: `${(percent / size) * 100}%`,
            ...(over ? {} : { backgroundColor: color }),
          }}
        />
      ) : null}
      {over ? (
        <span
          aria-hidden
          className="absolute inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
          style={{ left: `${(target / size) * 100}%` }}
        />
      ) : null}
      <span
        className={cn(
          "relative flex h-full min-w-0 flex-col items-center justify-center gap-0.5 text-3xs leading-none whitespace-nowrap @2xl/pool:flex-row @2xl/pool:justify-start @2xl/pool:gap-1.5 @2xl/pool:px-2 @2xl/pool:text-xs",
          kind === "later" ? "text-muted-foreground" : "text-foreground",
        )}
      >
        <span>{label}</span>
        <span className={cn("font-semibold tabular-nums", over && "text-warning-foreground")}>
          {percent}%
        </span>
      </span>
    </li>
  );
}

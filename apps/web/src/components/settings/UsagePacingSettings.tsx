import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { part, plural, useGT } from "gt-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { Switch } from "../ui/switch";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { weekdayShortLabel } from "./scheduledTasksSettings.logic";
import { SettingResetButton, SettingsRow, SettingsSection } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function UsagePacingSettings() {
  const setting = useSearchableSetting();
  const gt = useGT();
  const enabled = useClientSettings((settings) => settings.usagePacingEnabled);
  const workDays = useClientSettings((settings) => settings.usageWorkDays);
  const count = workDays.length;
  return (
    <SettingsSection id="usage-pacing" title={gt`Usage pacing`}>
      <SettingsRow
        {...setting("pace-weekly-limits")}
        description={gt`Split each account’s weekly allowance across the work days left before that account resets.`}
        control={
          <Switch
            checked={enabled}
            onCheckedChange={(checked) => updateClientSettings({ usagePacingEnabled: checked })}
            aria-label={gt`Pace weekly limits`}
          />
        }
      />
      <SettingsRow
        {...setting("usage-work-days")}
        description={gt`${plural(
          { count },
          {
            one: part`${{ count }} day selected, with a full week to itself.`,
            other: part`${{ count }} days selected, about ${{ share: Math.round(100 / Math.max(1, count)) }}% of a full week each.`,
          },
        )}`}
        resetAction={
          workDays.join() !== DEFAULT_UNIFIED_SETTINGS.usageWorkDays.join() ? (
            <SettingResetButton
              ariaLabel={gt`Reset work days to default`}
              onClick={() =>
                updateClientSettings({ usageWorkDays: DEFAULT_UNIFIED_SETTINGS.usageWorkDays })
              }
            />
          ) : null
        }
        control={
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            aria-label={gt`Work days`}
            disabled={!enabled}
            value={workDays.map(String)}
            onValueChange={(days) => {
              // At least one day has to carry the week.
              if (days.length > 0)
                updateClientSettings({ usageWorkDays: days.map(Number).toSorted() });
            }}
          >
            {WEEKDAY_ORDER.map((day) => (
              <Toggle key={day} value={String(day)}>
                {weekdayShortLabel(day)}
              </Toggle>
            ))}
          </ToggleGroup>
        }
      />
    </SettingsSection>
  );
}

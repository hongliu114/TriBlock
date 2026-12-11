import type { PeriodKey, TimeBlockItem, UserSettings } from "@/types/database";

export const PERIOD_ORDER: PeriodKey[] = ["morning", "afternoon", "night"];

export const PERIOD_META: Record<PeriodKey, { label: string }> = {
  morning: { label: "上午" },
  afternoon: { label: "下午" },
  night: { label: "夜晚" },
};

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export interface DayTabItem {
  offset: -1 | 0 | 1 | 2;
  label: "昨天" | "今天" | "明天" | "后天";
  dateKey: string; // YYYY-MM-DD (local time)
  dayNumber: string; // e.g. "08"
  weekday: string; // e.g. "周二"
  readOnly: boolean;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getFourDayWindow(now: Date): DayTabItem[] {
  const defs: { offset: -1 | 0 | 1 | 2; label: DayTabItem["label"] }[] = [
    { offset: -1, label: "昨天" },
    { offset: 0, label: "今天" },
    { offset: 1, label: "明天" },
    { offset: 2, label: "后天" },
  ];

  return defs.map(({ offset, label }) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return {
      offset,
      label,
      dateKey: formatLocalDateKey(d),
      dayNumber: String(d.getDate()).padStart(2, "0"),
      weekday: WEEKDAYS[d.getDay()],
      readOnly: offset === -1,
    };
  });
}

export function parseTimeToMinutes(timeStr: string): number {
  const [h = 0, m = 0] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

export function getPeriodIndex(period: PeriodKey): number {
  return PERIOD_ORDER.indexOf(period);
}

export function getPeriodRange(
  settings: UserSettings,
  period: PeriodKey
): {
  start: string;
  end: string;
  startMin: number;
  endMin: number;
  label: string;
} {
  const map: Record<PeriodKey, { start: string; end: string }> = {
    morning: { start: settings.morning_start, end: settings.morning_end },
    afternoon: { start: settings.afternoon_start, end: settings.afternoon_end },
    night: { start: settings.night_start, end: settings.night_end },
  };
  const { start, end } = map[period];
  return {
    start,
    end,
    startMin: parseTimeToMinutes(start),
    endMin: parseTimeToMinutes(end),
    label: PERIOD_META[period].label,
  };
}

export interface TodayTimeAnalysis {
  /** 当前正在进行的时段；若在间隙或未开始或已结束则为 null */
  activePeriod: PeriodKey | null;
  /** 今天应默认放大的焦点时段；若已过夜晚结束时间则为 null（均匀三等分展开） */
  defaultFocusPeriod: PeriodKey | null;
  /** 是否已过今天夜晚结束时间 */
  isAfterNightEnd: boolean;
  /** 当前正在进行时段的剩余液位 100 -> 0（刚开始满液，随时间缓缓下降） */
  remainingLevelByPeriod: Record<PeriodKey, number>;
}

export function analyzeTodayPeriods(
  settings: UserSettings,
  now: Date
): TodayTimeAnalysis {
  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

  const morning = getPeriodRange(settings, "morning");
  const afternoon = getPeriodRange(settings, "afternoon");
  const night = getPeriodRange(settings, "night");

  const remainingLevelByPeriod: Record<PeriodKey, number> = {
    morning: 0,
    afternoon: 0,
    night: 0,
  };

  if (nowMin >= night.endMin) {
    return {
      activePeriod: null,
      defaultFocusPeriod: null,
      isAfterNightEnd: true,
      remainingLevelByPeriod,
    };
  }

  let activePeriod: PeriodKey | null = null;
  let defaultFocusPeriod: PeriodKey | null = null;

  const ranges: [PeriodKey, { startMin: number; endMin: number }][] = [
    ["morning", morning],
    ["afternoon", afternoon],
    ["night", night],
  ];

  for (const [key, range] of ranges) {
    if (nowMin >= range.startMin && nowMin < range.endMin) {
      activePeriod = key;
      defaultFocusPeriod = key;
      const total = Math.max(1, range.endMin - range.startMin);
      const elapsedRatio = (nowMin - range.startMin) / total;
      remainingLevelByPeriod[key] = Math.min(
        100,
        Math.max(0, (1 - elapsedRatio) * 100)
      );
      break;
    }
  }

  if (!defaultFocusPeriod) {
    for (const [key, range] of ranges) {
      if (nowMin < range.startMin) {
        defaultFocusPeriod = key;
        break;
      }
    }
  }

  return {
    activePeriod,
    defaultFocusPeriod,
    isAfterNightEnd: false,
    remainingLevelByPeriod,
  };
}

export function getPeriodSettleTime(
  settings: UserSettings,
  period: PeriodKey
): { time: string; minutes: number } {
  const followEnd = settings.settle_follow_period_end !== false;
  const endTime =
    period === "morning"
      ? settings.morning_end
      : period === "afternoon"
        ? settings.afternoon_end
        : settings.night_end;
  const customTime =
    period === "morning"
      ? settings.morning_settle_time
      : period === "afternoon"
        ? settings.afternoon_settle_time
        : settings.night_settle_time;
  const time = followEnd ? endTime : customTime || endTime;
  return {
    time,
    minutes: parseTimeToMinutes(time),
  };
}

/** 判断某板块是否已到/已过主动设定的结算时间（默认等于时段结束时间） */
export function isBlockPastEndTime(
  block: Pick<TimeBlockItem, "date" | "period">,
  settings: UserSettings,
  now: Date
): boolean {
  const todayKey = formatLocalDateKey(now);
  if (block.date < todayKey) return true;
  if (block.date > todayKey) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const settle = getPeriodSettleTime(settings, block.period);
  return nowMin >= settle.minutes;
}

/** 漏接检测：查找昨天和今天所有“已过结束时间、有内容、仍为 pending”的板块并按时间正序排列 */
export function findMissedPendingBlocks(
  blocks: TimeBlockItem[],
  settings: UserSettings,
  now: Date
): TimeBlockItem[] {
  const days = getFourDayWindow(now);
  const yesterdayKey = days[0].dateKey;
  const todayKey = days[1].dateKey;

  return blocks
    .filter((b) => {
      if (b.status !== "pending" || !b.main_task.trim()) return false;
      if (b.date !== yesterdayKey && b.date !== todayKey) return false;
      return isBlockPastEndTime(b, settings, now);
    })
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return getPeriodIndex(a.period) - getPeriodIndex(b.period);
    });
}

export interface PostponeSlotOption {
  dateKey: string;
  dayLabel: "今天" | "明天" | "后天";
  period: PeriodKey;
  periodLabel: string;
  existingBlock: TimeBlockItem | null;
}

/** 获取可选顺延目标槽位（今天后续时段 / 明天 / 后天） */
export function getPostponeTargetSlots(
  sourceBlock: Pick<TimeBlockItem, "date" | "period">,
  settings: UserSettings,
  now: Date,
  allBlocks: TimeBlockItem[]
): PostponeSlotOption[] {
  const days = getFourDayWindow(now);
  const today = days[1];
  const tomorrow = days[2];
  const dayAfter = days[3];
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const blockLookup = new Map<string, TimeBlockItem>();
  for (const b of allBlocks) {
    blockLookup.set(`${b.date}|${b.period}`, b);
  }

  const candidateDays: { dateKey: string; dayLabel: "今天" | "明天" | "后天" }[] = [
    { dateKey: today.dateKey, dayLabel: "今天" },
    { dateKey: tomorrow.dateKey, dayLabel: "明天" },
    { dateKey: dayAfter.dateKey, dayLabel: "后天" },
  ];

  const options: PostponeSlotOption[] = [];

  for (const d of candidateDays) {
    for (const period of PERIOD_ORDER) {
      // 不能顺延到自己或自己之前的槽位
      if (d.dateKey < sourceBlock.date) continue;
      if (
        d.dateKey === sourceBlock.date &&
        getPeriodIndex(period) <= getPeriodIndex(sourceBlock.period)
      ) {
        continue;
      }
      // 今天已结束的时段不可作为顺延目标
      if (d.dateKey === today.dateKey) {
        const range = getPeriodRange(settings, period);
        if (nowMin >= range.endMin) continue;
      }

      options.push({
        dateKey: d.dateKey,
        dayLabel: d.dayLabel,
        period,
        periodLabel: PERIOD_META[period].label,
        existingBlock: blockLookup.get(`${d.dateKey}|${period}`) ?? null,
      });
    }
  }

  return options;
}

export function getDayLabelByDateKey(dateKey: string, now: Date): string {
  const days = getFourDayWindow(now);
  const found = days.find((d) => d.dateKey === dateKey);
  if (found) return found.label;
  return dateKey.slice(5).replace("-", "月") + "日";
}

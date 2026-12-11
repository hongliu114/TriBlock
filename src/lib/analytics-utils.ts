import {
  getChartColorVar,
  type AttributeItem,
  type PeriodKey,
  type TimeBlockItem,
} from "@/types/database";
import { PERIOD_META, PERIOD_ORDER } from "@/lib/time-utils";

export type AnalyticsRangeMode = "month" | "quarter";

export interface AnalyticsMonthSlice {
  year: number;
  monthIndex: number; // 0-11
  label: string; // e.g. "12月"
  days: {
    dayNum: number;
    dateKey: string;
  }[];
}

export interface AnalyticsWindow {
  mode: AnalyticsRangeMode;
  title: string;
  startDate: string;
  endDate: string;
  months: AnalyticsMonthSlice[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildMonthSlice(year: number, monthIndex: number): AnalyticsMonthSlice {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const dayNum = i + 1;
    return {
      dayNum,
      dateKey: `${year}-${pad2(monthIndex + 1)}-${pad2(dayNum)}`,
    };
  });
  return {
    year,
    monthIndex,
    label: `${monthIndex + 1}月`,
    days,
  };
}

export function getAnalyticsWindow(
  mode: AnalyticsRangeMode,
  anchorYear: number,
  anchorMonth: number // 0-11
): AnalyticsWindow {
  if (mode === "month") {
    const slice = buildMonthSlice(anchorYear, anchorMonth);
    return {
      mode,
      title: `${anchorYear}年${anchorMonth + 1}月`,
      startDate: slice.days[0].dateKey,
      endDate: slice.days[slice.days.length - 1].dateKey,
      months: [slice],
    };
  }

  const quarterIndex = Math.floor(anchorMonth / 3);
  const startMonth = quarterIndex * 3;
  const months = [
    buildMonthSlice(anchorYear, startMonth),
    buildMonthSlice(anchorYear, startMonth + 1),
    buildMonthSlice(anchorYear, startMonth + 2),
  ];
  return {
    mode,
    title: `${anchorYear} Q${quarterIndex + 1}`,
    startDate: months[0].days[0].dateKey,
    endDate: months[2].days[months[2].days.length - 1].dateKey,
    months,
  };
}

export interface EnergyRhythmItem {
  period: PeriodKey;
  label: string;
  effectiveCount: number;
  plannedCount: number;
  rate: number | null;
}

export function computeEnergyRhythm(blocks: TimeBlockItem[]): EnergyRhythmItem[] {
  return PERIOD_ORDER.map((period) => {
    const scoped = blocks.filter((b) => b.period === period);
    const plannedCount = scoped.length;
    const effectiveCount = scoped.filter(
      (b) => b.status === "completed" || b.status === "progressed"
    ).length;
    const rate =
      plannedCount > 0 ? Math.round((effectiveCount / plannedCount) * 100) : null;

    return {
      period,
      label: PERIOD_META[period].label,
      effectiveCount,
      plannedCount,
      rate,
    };
  });
}

export interface AttributeShareItem {
  attributeId: string;
  name: string;
  colorVar: string;
  count: number;
  percent: number;
}

export function computeAttributeShares(
  blocks: TimeBlockItem[],
  attributes: AttributeItem[]
): { totalInvested: number; items: AttributeShareItem[] } {
  const invested = blocks.filter(
    (b) => b.status !== "postponed" && b.status !== "abandoned"
  );

  const attrMap = new Map(attributes.map((a) => [a.id, a]));

  const groupMap = new Map<
    string,
    {
      attributeId: string;
      name: string;
      colorVar: string;
      count: number;
    }
  >();

  for (const b of invested) {
    const attrKey = b.attribute_id ?? "__unassigned__";
    const attr = b.attribute_id ? attrMap.get(b.attribute_id) : undefined;
    let group = groupMap.get(attrKey);
    if (!group) {
      group = {
        attributeId: attrKey,
        name: attr?.name ?? "其他",
        colorVar: attr ? getChartColorVar(attr.color_key) : "var(--chart-5)",
        count: 0,
      };
      groupMap.set(attrKey, group);
    }
    group.count += 1;
  }

  const totalInvested = invested.length;

  const items: AttributeShareItem[] = Array.from(groupMap.values())
    .sort((a, b) => b.count - a.count)
    .map((g) => ({
      attributeId: g.attributeId,
      name: g.name,
      colorVar: g.colorVar,
      count: g.count,
      percent:
        totalInvested > 0 ? Math.round((g.count / totalInvested) * 100) : 0,
    }));

  return { totalInvested, items };
}

export interface UsageStats {
  /** 已记录的时段板块总数 */
  totalBlocks: number;
  /** 有记录的去重天数 */
  activeDays: number;
}

/** 统计全部本地记录中的时段个数与使用天数 */
export function computeUsageStats(blocks: TimeBlockItem[]): UsageStats {
  const uniqueDates = new Set<string>();
  for (const b of blocks) {
    if (b.date) uniqueDates.add(b.date);
  }
  return {
    totalBlocks: blocks.length,
    activeDays: uniqueDates.size,
  };
}

export interface DailySamplingPoint {
  dateKey: string;
  /** 简短日期标签，如 "12/08" */
  shortLabel: string;
  /** 在当前统计窗口所有日期中的位置索引（0..totalDays-1） */
  dayIndex: number;
  efficiencyAvg: number | null;
  mentalAvg: number | null;
  sampleCount: number;
}

export interface DailySamplingSummary {
  totalDays: number;
  points: DailySamplingPoint[];
  overallEfficiencyAvg: number | null;
  overallMentalAvg: number | null;
  /** 最近 7 天均值（以当前窗口最后一次采样日期往前推 7 天为基准） */
  recent7DayEfficiencyAvg: number | null;
  recent7DayMentalAvg: number | null;
  efficiencySamples: number;
  mentalSamples: number;
}

/** 按天均值聚合窗口内的「状态采样」（效率分 / 心理分）供洞察页双折线图展示 */
export function computeDailySamplingTrends(
  blocks: TimeBlockItem[],
  windowInfo: AnalyticsWindow
): DailySamplingSummary {
  const allDays = windowInfo.months.flatMap((m) => m.days);
  const indexByDate = new Map<string, number>();
  allDays.forEach((d, idx) => indexByDate.set(d.dateKey, idx));

  const dailyBuckets = new Map<
    string,
    { effSum: number; effCount: number; menSum: number; menCount: number }
  >();

  let effTotalSum = 0;
  let effTotalCount = 0;
  let menTotalSum = 0;
  let menTotalCount = 0;

  for (const b of blocks) {
    if (!indexByDate.has(b.date)) continue;
    const hasEff =
      typeof b.efficiency_score === "number" &&
      b.efficiency_score >= 1 &&
      b.efficiency_score <= 5;
    const hasMen =
      typeof b.mental_score === "number" &&
      b.mental_score >= 1 &&
      b.mental_score <= 5;
    if (!hasEff && !hasMen) continue;

    let bucket = dailyBuckets.get(b.date);
    if (!bucket) {
      bucket = { effSum: 0, effCount: 0, menSum: 0, menCount: 0 };
      dailyBuckets.set(b.date, bucket);
    }
    if (hasEff) {
      bucket.effSum += b.efficiency_score as number;
      bucket.effCount += 1;
      effTotalSum += b.efficiency_score as number;
      effTotalCount += 1;
    }
    if (hasMen) {
      bucket.menSum += b.mental_score as number;
      bucket.menCount += 1;
      menTotalSum += b.mental_score as number;
      menTotalCount += 1;
    }
  }

  const points: DailySamplingPoint[] = [];
  for (const d of allDays) {
    const bucket = dailyBuckets.get(d.dateKey);
    if (!bucket) continue;
    points.push({
      dateKey: d.dateKey,
      shortLabel: d.dateKey.slice(5).replace("-", "/"),
      dayIndex: indexByDate.get(d.dateKey) ?? 0,
      efficiencyAvg:
        bucket.effCount > 0
          ? Math.round((bucket.effSum / bucket.effCount) * 10) / 10
          : null,
      mentalAvg:
        bucket.menCount > 0
          ? Math.round((bucket.menSum / bucket.menCount) * 10) / 10
          : null,
      sampleCount: Math.max(bucket.effCount, bucket.menCount),
    });
  }

  // 计算最近 7 天均值（以窗口内最新有效采样日往前推 7 个自然日）
  const latestDayIndex =
    points.length > 0 ? points[points.length - 1].dayIndex : -1;
  const min7DayIndex = Math.max(0, latestDayIndex - 6);
  let eff7Sum = 0;
  let eff7Count = 0;
  let men7Sum = 0;
  let men7Count = 0;

  if (latestDayIndex >= 0) {
    for (const b of blocks) {
      const idx = indexByDate.get(b.date);
      if (idx === undefined || idx < min7DayIndex || idx > latestDayIndex) {
        continue;
      }
      if (
        typeof b.efficiency_score === "number" &&
        b.efficiency_score >= 1 &&
        b.efficiency_score <= 5
      ) {
        eff7Sum += b.efficiency_score;
        eff7Count += 1;
      }
      if (
        typeof b.mental_score === "number" &&
        b.mental_score >= 1 &&
        b.mental_score <= 5
      ) {
        men7Sum += b.mental_score;
        men7Count += 1;
      }
    }
  }

  return {
    totalDays: allDays.length,
    points,
    overallEfficiencyAvg:
      effTotalCount > 0
        ? Math.round((effTotalSum / effTotalCount) * 10) / 10
        : null,
    overallMentalAvg:
      menTotalCount > 0
        ? Math.round((menTotalSum / menTotalCount) * 10) / 10
        : null,
    recent7DayEfficiencyAvg:
      eff7Count > 0 ? Math.round((eff7Sum / eff7Count) * 10) / 10 : null,
    recent7DayMentalAvg:
      men7Count > 0 ? Math.round((men7Sum / men7Count) * 10) / 10 : null,
    efficiencySamples: effTotalCount,
    mentalSamples: menTotalCount,
  };
}

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import {
  LOCAL_USER_ID,
  fetchAttributes,
  fetchTimeBlocks,
} from "@/lib/data-service";
import {
  computeAttributeShares,
  computeDailySamplingTrends,
  computeEnergyRhythm,
  getAnalyticsWindow,
  type AnalyticsRangeMode,
} from "@/lib/analytics-utils";
import { SamplingLineChartCard } from "@/components/sampling-line-chart";
import { PERIOD_META, PERIOD_ORDER } from "@/lib/time-utils";
import {
  getChartColorVar,
  type AttributeItem,
  type PeriodKey,
  type TimeBlockItem,
  type TimeBlockStatus,
} from "@/types/database";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const STATUS_SHORT_LABEL: Record<TimeBlockStatus, string> = {
  pending: "待结算",
  completed: "已完成",
  progressed: "已推进",
  postponed: "已顺延",
  abandoned: "已放弃",
};

const PERIOD_SHORT_LABEL: Record<PeriodKey, string> = {
  morning: "早",
  afternoon: "午",
  night: "夜",
};

const DONUT_SIZE = 188;
const DONUT_RADIUS = 68;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const ENERGY_BAR_SEGMENTS = 24;

export function AnalyticsPage() {
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();

  const [mode, setMode] = useState<AnalyticsRangeMode>("month");
  const [anchorYear, setAnchorYear] = useState<number>(currentYear);
  const [anchorMonth, setAnchorMonth] = useState<number>(currentMonth);

  const [loading, setLoading] = useState(true);
  const [attributes, setAttributes] = useState<AttributeItem[]>([]);
  const [blocks, setBlocks] = useState<TimeBlockItem[]>([]);

  const [inspectedBlock, setInspectedBlock] = useState<TimeBlockItem | null>(
    null
  );
  const [selectedAttrId, setSelectedAttrId] = useState<string | null>(null);

  const windowInfo = useMemo(
    () => getAnalyticsWindow(mode, anchorYear, anchorMonth),
    [mode, anchorYear, anchorMonth]
  );

  const isAtLatest = useMemo(() => {
    if (mode === "month") {
      return (
        anchorYear > currentYear ||
        (anchorYear === currentYear && anchorMonth >= currentMonth)
      );
    }
    const anchorQ = Math.floor(anchorMonth / 3);
    const currentQ = Math.floor(currentMonth / 3);
    return (
      anchorYear > currentYear ||
      (anchorYear === currentYear && anchorQ >= currentQ)
    );
  }, [mode, anchorYear, anchorMonth, currentYear, currentMonth]);

  const shiftWindow = (delta: -1 | 1) => {
    if (delta === 1 && isAtLatest) return;
    const stepMonths = mode === "month" ? delta : delta * 3;
    const nextDate = new Date(anchorYear, anchorMonth + stepMonths, 1);
    setAnchorYear(nextDate.getFullYear());
    setAnchorMonth(nextDate.getMonth());
    setInspectedBlock(null);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchAttributes(LOCAL_USER_ID),
      fetchTimeBlocks(LOCAL_USER_ID, {
        startDate: windowInfo.startDate,
        endDate: windowInfo.endDate,
      }),
    ])
      .then(([attrs, blks]) => {
        if (!active) return;
        setAttributes(attrs);
        setBlocks(blks);
        setInspectedBlock(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [windowInfo.startDate, windowInfo.endDate]);

  const attrMap = useMemo(
    () => new Map(attributes.map((a) => [a.id, a])),
    [attributes]
  );

  const blockLookup = useMemo(() => {
    const map = new Map<string, TimeBlockItem>();
    for (const b of blocks) {
      map.set(`${b.date}|${b.period}`, b);
    }
    return map;
  }, [blocks]);

  const energyRhythm = useMemo(() => computeEnergyRhythm(blocks), [blocks]);

  const attributeShares = useMemo(
    () => computeAttributeShares(blocks, attributes),
    [blocks, attributes]
  );

  const samplingTrends = useMemo(
    () => computeDailySamplingTrends(blocks, windowInfo),
    [blocks, windowInfo]
  );

  const windowAxisTicks = useMemo(() => {
    const allDays = windowInfo.months.flatMap((m) => m.days);
    const fmt = (k?: string) => (k ? k.slice(5).replace("-", "/") : "");
    return {
      start: fmt(allDays[0]?.dateKey),
      mid: fmt(allDays[Math.floor(allDays.length / 2)]?.dateKey),
      end: fmt(allDays[allDays.length - 1]?.dateKey),
    };
  }, [windowInfo]);

  const efficiencySeries = useMemo(
    () =>
      samplingTrends.points
        .filter((p) => p.efficiencyAvg !== null)
        .map((p) => ({
          dateKey: p.dateKey,
          shortLabel: p.shortLabel,
          dayIndex: p.dayIndex,
          value: p.efficiencyAvg as number,
        })),
    [samplingTrends]
  );

  const mentalSeries = useMemo(
    () =>
      samplingTrends.points
        .filter((p) => p.mentalAvg !== null)
        .map((p) => ({
          dateKey: p.dateKey,
          shortLabel: p.shortLabel,
          dayIndex: p.dayIndex,
          value: p.mentalAvg as number,
        })),
    [samplingTrends]
  );

  const activeSelectedAttr = useMemo(() => {
    if (!selectedAttrId) return null;
    return (
      attributeShares.items.find((i) => i.attributeId === selectedAttrId) ??
      null
    );
  }, [selectedAttrId, attributeShares.items]);

  // 预计算环形饼图每段弧长与起始偏移
  const donutSegments = useMemo(() => {
    const total = attributeShares.totalInvested;
    if (total === 0) return [];
    const gap = attributeShares.items.length > 1 ? 3 : 0;
    let offset = 0;
    return attributeShares.items.map((item) => {
      const rawLength = (item.count / total) * DONUT_CIRCUMFERENCE;
      const visibleLength = Math.max(2, rawLength - gap);
      const seg = {
        ...item,
        dashArray: `${visibleLength} ${DONUT_CIRCUMFERENCE - visibleLength}`,
        dashOffset: -offset,
      };
      offset += rawLength;
      return seg;
    });
  }, [attributeShares]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      {/* 顶部标题与按月/按季切换 */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight lg:text-2xl">洞察</h1>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full bg-card p-0.5">
            {(
              [
                { value: "month", label: "月" },
                { value: "quarter", label: "季" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setMode(opt.value);
                  setInspectedBlock(null);
                }}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                  mode === opt.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-full bg-card px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => shiftWindow(-1)}
              className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label="上一周期"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-[5.25rem] text-center font-mono text-xs font-semibold">
              {windowInfo.title}
            </span>
            <button
              type="button"
              disabled={isAtLatest}
              onClick={() => shiftWindow(1)}
              className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-default"
              aria-label="下一周期"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </header>

      {/* 模块 1：三行无描边「色块挂毯」（纯色完成 / 浅色推进 / 浅灰空弃） */}
      <Card className="gap-4 p-4 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">色块挂毯</h2>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-[3px] bg-primary" />
              完成
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="size-2.5 rounded-[3px]"
                style={{
                  backgroundColor:
                    "color-mix(in srgb, var(--primary) 34%, var(--card))",
                }}
              />
              推进
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-[3px] bg-muted" />
              空/弃
            </span>
          </div>
        </div>

        <div
          className={cn(
            "flex flex-col gap-4",
            mode === "quarter" && "lg:grid lg:grid-cols-3 lg:gap-5"
          )}
        >
          {windowInfo.months.map((m) => (
            <div
              key={`${m.year}-${m.monthIndex}`}
              className="flex flex-col gap-1.5"
            >
              {mode === "quarter" && (
                <div className="text-xs font-medium text-muted-foreground">
                  {m.label}
                </div>
              )}

              {/* 日期标尺 */}
              <div className="flex items-center gap-1.5">
                <span className="w-5 shrink-0 lg:w-7" />
                <div
                  className="grid flex-1 gap-[2px] sm:gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${m.days.length}, minmax(0, 1fr))`,
                  }}
                >
                  {m.days.map((d) => {
                    const showTick =
                      d.dayNum === 1 ||
                      d.dayNum % 5 === 0 ||
                      (d.dayNum === m.days.length && m.days.length < 30);
                    return (
                      <span
                        key={d.dateKey}
                        className="text-center font-mono text-[9px] text-muted-foreground/70"
                      >
                        {showTick && mode === "month"
                          ? d.dayNum
                          : d.dayNum === 1 || d.dayNum === 15
                            ? d.dayNum
                            : ""}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* 3 行（上午 / 下午 / 夜晚）——内部元素全部无描边 */}
              {PERIOD_ORDER.map((period) => (
                <div key={period} className="flex items-center gap-1.5">
                  <span className="w-5 shrink-0 text-[11px] font-medium text-muted-foreground lg:w-7">
                    <span className="lg:hidden">
                      {PERIOD_SHORT_LABEL[period]}
                    </span>
                    <span className="hidden lg:inline">
                      {PERIOD_META[period].label}
                    </span>
                  </span>

                  <div
                    className="grid flex-1 gap-[2px] sm:gap-1"
                    style={{
                      gridTemplateColumns: `repeat(${m.days.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {m.days.map((d) => {
                      const block = blockLookup.get(`${d.dateKey}|${period}`);
                      const attr = block?.attribute_id
                        ? attrMap.get(block.attribute_id)
                        : null;
                      const colorVar = getChartColorVar(attr?.color_key);
                      const isSelected = Boolean(
                        block && inspectedBlock?.id === block.id
                      );

                      const isCompleted = block?.status === "completed";
                      const isProgressed = block?.status === "progressed";
                      const isPending = block?.status === "pending";

                      let cellStyle: React.CSSProperties | undefined;
                      if (isCompleted) {
                        cellStyle = { backgroundColor: colorVar };
                      } else if (isProgressed) {
                        cellStyle = {
                          backgroundColor: `color-mix(in srgb, ${colorVar} 34%, var(--card))`,
                        };
                      } else if (isPending) {
                        cellStyle = {
                          backgroundColor: `color-mix(in srgb, ${colorVar} 18%, var(--card))`,
                        };
                      }

                      return (
                        <button
                          key={`${d.dateKey}-${period}`}
                          type="button"
                          disabled={!block}
                          onClick={() => {
                            if (!block) return;
                            setInspectedBlock((prev) =>
                              prev?.id === block.id ? null : block
                            );
                          }}
                          style={cellStyle}
                          aria-label={
                            block
                              ? `${d.dateKey} ${PERIOD_META[period].label} ${block.main_task}`
                              : `${d.dateKey} ${PERIOD_META[period].label}`
                          }
                          className={cn(
                            "border-0 rounded-[3px] transition-transform duration-150 lg:rounded-md",
                            mode === "month"
                              ? "h-6 sm:h-7 lg:h-8"
                              : "h-4 sm:h-5 lg:h-6",
                            !isCompleted &&
                              !isProgressed &&
                              !isPending &&
                              "bg-muted/75",
                            block && "cursor-pointer hover:scale-110",
                            isSelected &&
                              "ring-2 ring-foreground ring-offset-1 ring-offset-card"
                          )}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* 点选色块后的极简详情条 */}
        {inspectedBlock && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/45 px-3.5 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: getChartColorVar(
                    inspectedBlock.attribute_id
                      ? attrMap.get(inspectedBlock.attribute_id)?.color_key
                      : null
                  ),
                }}
              />
              <span className="shrink-0 font-mono text-muted-foreground">
                {inspectedBlock.date.slice(5)}{" "}
                {PERIOD_META[inspectedBlock.period].label}
              </span>
              <span className="truncate font-semibold text-foreground">
                {inspectedBlock.main_task}
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-foreground">
              {STATUS_SHORT_LABEL[inspectedBlock.status]}
            </span>
          </div>
        )}
      </Card>

      {/* 下半区：精力节律 + 属性投入环形饼图 */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* 模块 2：精力节律（4/5 宽度，单个圆角矩形长宽比对齐色块挂毯） */}
        <Card className="gap-5 p-4 lg:col-span-5 lg:p-6">
          <h2 className="text-sm font-semibold">精力节律</h2>

          <div className="mx-auto flex w-4/5 flex-col gap-4">
            {energyRhythm.map((item) => {
              const filledCount =
                item.rate !== null
                  ? Math.round((item.rate / 100) * ENERGY_BAR_SEGMENTS)
                  : 0;
              return (
                <div key={item.period} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-medium text-foreground">
                      {item.label}
                    </span>
                    <div className="flex items-baseline gap-2 font-mono">
                      <span className="text-sm font-bold text-foreground">
                        {item.rate !== null ? `${item.rate}%` : "—"}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {item.effectiveCount}/{item.plannedCount}
                      </span>
                    </div>
                  </div>

                  <div
                    className="grid gap-[2px] sm:gap-[3px]"
                    style={{
                      gridTemplateColumns: `repeat(${ENERGY_BAR_SEGMENTS}, minmax(0, 1fr))`,
                    }}
                    aria-label={`${item.label}精力节律 ${item.rate ?? 0}%`}
                  >
                    {Array.from({ length: ENERGY_BAR_SEGMENTS }).map(
                      (_, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            "h-6 rounded-[3px] transition-colors duration-200 sm:h-7 lg:h-8 lg:rounded-md",
                            idx < filledCount ? "bg-primary" : "bg-muted/85"
                          )}
                        />
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* 模块 3：属性投入「环形饼图」 */}
        <Card className="gap-4 p-4 lg:col-span-7 lg:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">属性投入</h2>
            <span className="font-mono text-xs text-muted-foreground">
              {attributeShares.totalInvested} 块
            </span>
          </div>

          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-7">
            {/* 扁平 SVG 环形饼图 */}
            <div
              className="relative shrink-0"
              style={{ width: DONUT_SIZE, height: DONUT_SIZE }}
            >
              <svg
                width={DONUT_SIZE}
                height={DONUT_SIZE}
                viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
                className="-rotate-90"
              >
                {/* 底环 */}
                <circle
                  cx={DONUT_SIZE / 2}
                  cy={DONUT_SIZE / 2}
                  r={DONUT_RADIUS}
                  fill="none"
                  strokeWidth="24"
                  className="stroke-muted/70"
                />

                {donutSegments.map((seg) => {
                  const selected =
                    activeSelectedAttr?.attributeId === seg.attributeId;
                  const dimmed = Boolean(activeSelectedAttr && !selected);
                  return (
                    <circle
                      key={seg.attributeId}
                      cx={DONUT_SIZE / 2}
                      cy={DONUT_SIZE / 2}
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke={seg.colorVar}
                      strokeWidth={selected ? 28 : 24}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      strokeLinecap="butt"
                      onClick={() =>
                        setSelectedAttrId((prev) =>
                          prev === seg.attributeId ? null : seg.attributeId
                        )
                      }
                      className={cn(
                        "transition-all duration-150 cursor-pointer",
                        dimmed && "opacity-25"
                      )}
                    />
                  );
                })}
              </svg>

              {/* 环形中心数值 */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                {activeSelectedAttr ? (
                  <>
                    <span className="text-xs font-medium text-muted-foreground">
                      {activeSelectedAttr.name}
                    </span>
                    <span className="mt-0.5 font-mono text-2xl font-extrabold leading-none">
                      {activeSelectedAttr.percent}%
                    </span>
                    <span className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {activeSelectedAttr.count} 块
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-mono text-3xl font-extrabold leading-none">
                      {attributeShares.totalInvested}
                    </span>
                    <span className="mt-1 text-[11px] text-muted-foreground">
                      总板块
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* 图例列表 */}
            <div className="flex w-full flex-1 flex-col gap-1.5">
              {attributeShares.items.length === 0 ? (
                <div className="py-4 text-center text-xs text-muted-foreground sm:text-left">
                  暂无记录
                </div>
              ) : (
                attributeShares.items.map((item) => {
                  const selected =
                    activeSelectedAttr?.attributeId === item.attributeId;
                  return (
                    <button
                      key={item.attributeId}
                      type="button"
                      onClick={() =>
                        setSelectedAttrId((prev) =>
                          prev === item.attributeId ? null : item.attributeId
                        )
                      }
                      className={cn(
                        "flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors cursor-pointer",
                        selected
                          ? "bg-muted font-semibold"
                          : "hover:bg-muted/50"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="size-3 shrink-0 rounded-full"
                          style={{ backgroundColor: item.colorVar }}
                        />
                        <span className="truncate font-medium">{item.name}</span>
                      </div>
                      <div className="flex shrink-0 items-baseline gap-2.5 font-mono">
                        <span className="text-muted-foreground">
                          {item.count} 块
                        </span>
                        <span className="w-9 text-right font-semibold">
                          {item.percent}%
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* 模块 4：状态采样双折线图（效率曲线 & 心理曲线，按天均值 + 7 天均值） */}
      <div className="grid gap-5 lg:grid-cols-2">
        <SamplingLineChartCard
          title="效率采样"
          color="var(--primary)"
          recent7DayAvg={samplingTrends.recent7DayEfficiencyAvg}
          totalDays={samplingTrends.totalDays}
          startTickLabel={windowAxisTicks.start}
          midTickLabel={windowAxisTicks.mid}
          endTickLabel={windowAxisTicks.end}
          data={efficiencySeries}
        />
        <SamplingLineChartCard
          title="心理采样"
          color="var(--chart-2)"
          recent7DayAvg={samplingTrends.recent7DayMentalAvg}
          totalDays={samplingTrends.totalDays}
          startTickLabel={windowAxisTicks.start}
          midTickLabel={windowAxisTicks.mid}
          endTickLabel={windowAxisTicks.end}
          data={mentalSeries}
        />
      </div>
    </div>
  );
}

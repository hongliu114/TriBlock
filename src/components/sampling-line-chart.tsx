import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";

export interface LineChartDatum {
  dateKey: string;
  shortLabel: string;
  dayIndex: number;
  value: number;
}

interface SamplingLineChartCardProps {
  title: string;
  color: string;
  recent7DayAvg: number | null;
  totalDays: number;
  startTickLabel: string;
  midTickLabel: string;
  endTickLabel: string;
  data: LineChartDatum[];
}

const CHART_W = 360;
const CHART_H = 148;
const PAD_LEFT = 22;
const PAD_RIGHT = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 24;
const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM;

function scoreToY(score: number): number {
  const clamped = Math.max(1, Math.min(5, score));
  const ratio = (clamped - 1) / 4;
  return PAD_TOP + (1 - ratio) * PLOT_H;
}

export function SamplingLineChartCard({
  title,
  color,
  recent7DayAvg,
  totalDays,
  startTickLabel,
  midTickLabel,
  endTickLabel,
  data,
}: SamplingLineChartCardProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const coords = useMemo(() => {
    const denom = Math.max(1, totalDays - 1);
    return data.map((d) => ({
      ...d,
      x: PAD_LEFT + (d.dayIndex / denom) * PLOT_W,
      y: scoreToY(d.value),
    }));
  }, [data, totalDays]);

  const activePoint = useMemo(() => {
    if (!selectedKey) return null;
    return coords.find((c) => c.dateKey === selectedKey) ?? null;
  }, [coords, selectedKey]);

  const linePath = useMemo(() => {
    if (coords.length === 0) return "";
    return coords
      .map(
        (p, idx) =>
          `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`
      )
      .join(" ");
  }, [coords]);

  const baseY = scoreToY(1);

  return (
    <Card className="gap-3 p-4 lg:p-6">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: color }}
          />
          <h2 className="text-sm font-semibold">{title}</h2>
        </div>

        <div className="flex items-baseline gap-2 font-mono text-xs">
          {activePoint ? (
            <span className="rounded-full bg-muted/75 px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
              {activePoint.shortLabel} · {activePoint.value.toFixed(1)}
            </span>
          ) : (
            <span className="text-muted-foreground">
              7天均值{" "}
              <strong className="text-sm font-bold text-foreground">
                {recent7DayAvg !== null ? recent7DayAvg.toFixed(1) : "—"}
              </strong>
            </span>
          )}
        </div>
      </div>

      {coords.length === 0 ? (
        <div className="flex h-[148px] items-center justify-center text-xs text-muted-foreground">
          暂无采样
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="h-auto w-full select-none overflow-visible"
          role="img"
          aria-label={title}
        >
          {/* 水平参考刻度线（1 / 3 / 5） */}
          {[5, 3, 1].map((tick) => {
            const y = scoreToY(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={CHART_W - PAD_RIGHT}
                  y2={y}
                  className="stroke-border/80"
                  strokeWidth="1"
                  strokeDasharray={tick === 1 ? undefined : "2 3"}
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-muted-foreground font-mono text-[9px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* 每个采样点向下延伸到底线的细实线 */}
          {coords.map((p) => {
            const active = activePoint?.dateKey === p.dateKey;
            return (
              <line
                key={`stem-${p.dateKey}`}
                x1={p.x}
                y1={p.y}
                x2={p.x}
                y2={baseY}
                stroke={color}
                strokeWidth={active ? "1.5" : "0.9"}
                strokeOpacity={active ? "0.65" : "0.28"}
              />
            );
          })}

          {/* 主折线 */}
          {coords.length >= 2 && (
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* 实心采样点（支持点选查看当日均值） */}
          {coords.map((p) => {
            const active = activePoint?.dateKey === p.dateKey;
            return (
              <g
                key={p.dateKey}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedKey((prev) =>
                    prev === p.dateKey ? null : p.dateKey
                  )
                }
              >
                <circle cx={p.x} cy={p.y} r="8" fill="transparent" />
                {active && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="6.5"
                    fill={color}
                    fillOpacity="0.18"
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={active ? 4 : coords.length > 45 ? 2 : 2.8}
                  fill={color}
                />
              </g>
            );
          })}

          {/* 底部时间标尺 */}
          <text
            x={PAD_LEFT}
            y={CHART_H - 4}
            textAnchor="start"
            className="fill-muted-foreground font-mono text-[9px]"
          >
            {startTickLabel}
          </text>
          <text
            x={PAD_LEFT + PLOT_W / 2}
            y={CHART_H - 4}
            textAnchor="middle"
            className="fill-muted-foreground font-mono text-[9px]"
          >
            {midTickLabel}
          </text>
          <text
            x={CHART_W - PAD_RIGHT}
            y={CHART_H - 4}
            textAnchor="end"
            className="fill-muted-foreground font-mono text-[9px]"
          >
            {endTickLabel}
          </text>
        </svg>
      )}
    </Card>
  );
}

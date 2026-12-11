import {
  ArrowRight,
  Check,
  CheckCircle2,
  CornerUpRight,
  Plus,
} from "lucide-react";
import { LiquidWaveFill } from "@/components/liquid-wave-fill";
import {
  getChartColorVar,
  type AttributeItem,
  type PeriodKey,
  type TimeBlockItem,
} from "@/types/database";
import { PERIOD_META } from "@/lib/time-utils";
import { cn } from "@/lib/utils";

interface TimeBlockCardProps {
  period: PeriodKey;
  timeRangeLabel: string;
  block: TimeBlockItem | null;
  attribute: AttributeItem | null;
  /** 是否处于焦点放大模式（仅今天夜晚结束前） */
  isFocusMode: boolean;
  /** 在焦点模式下，当前是否展开为主视觉焦点 */
  isFocused: boolean;
  /** 当前正在进行的时段剩余液位 (100 -> 0)，非进行中为 0 */
  liveLevel: number;
  /** 是否已过结算时间且仍未结算（漏接待结算提示） */
  isOverduePending: boolean;
  /** 是否允许点击结算/修改结算（今天或漏接的昨天，且不能是已顺延状态） */
  canSettle: boolean;
  /** 昨天只读（不能编辑任务文本，但漏接 pending 允许结算） */
  readOnly: boolean;
  /** 点击切换焦点 */
  onFocus: () => void;
  /** 点击打开编辑抽屉 */
  onEdit: () => void;
  /** 点击打开交接班结算弹窗 */
  onSettle: (block: TimeBlockItem) => void;
  /** 点击切换副任务完成状态 */
  onToggleSubTask: (block: TimeBlockItem) => void;
}

function StatusGlyph({ status }: { status: TimeBlockItem["status"] }) {
  if (status === "completed") {
    return (
      <span
        className="flex size-5 items-center justify-center rounded-full bg-foreground/10 text-foreground"
        title="已完成"
      >
        <Check className="size-3" />
      </span>
    );
  }
  if (status === "progressed") {
    return (
      <span
        className="flex size-5 items-center justify-center rounded-full bg-foreground/10 text-foreground"
        title="已推进"
      >
        <ArrowRight className="size-3" />
      </span>
    );
  }
  if (status === "postponed") {
    return (
      <span
        className="inline-flex items-center gap-0.5 rounded-full bg-foreground/8 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
        title="已顺延"
      >
        <CornerUpRight className="size-2.5" />
        顺延
      </span>
    );
  }
  if (status === "abandoned") {
    return (
      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
        放弃
      </span>
    );
  }
  return null;
}

export function TimeBlockCard({
  period,
  timeRangeLabel,
  block,
  attribute,
  isFocusMode,
  isFocused,
  liveLevel,
  isOverduePending,
  canSettle,
  readOnly,
  onFocus,
  onEdit,
  onSettle,
  onToggleSubTask,
}: TimeBlockCardProps) {
  const periodLabel = PERIOD_META[period].label;
  const colorVar = getChartColorVar(attribute?.color_key);

  const isCompactNonFocus = isFocusMode && !isFocused;
  const isAbandoned = block?.status === "abandoned";
  const isCompleted = block?.status === "completed";
  const isPostponed = block?.status === "postponed";
  const showLiquid = Boolean(
    block && block.status === "pending" && liveLevel > 0
  );

  // 体积比例（显式 basis-0 确保严格按比例分配）：
  // 焦点模式下，手机端焦点严格占 65%（65 : 17.5 : 17.5）；
  // 电脑端焦点占 ~46%，非焦点两块退让减淡并轻微缩小。
  const flexWeightClass = isFocusMode
    ? isFocused
      ? "flex-[65_1_0%] lg:flex-[1.7_1_0%]"
      : "flex-[17.5_1_0%] lg:flex-[1_1_0%]"
    : "flex-[1_1_0%]";

  const nonFocusRecedeClass = isCompactNonFocus
    ? "scale-[0.965] opacity-80 hover:opacity-95 hover:scale-[0.98]"
    : "";

  // 未规划空槽位
  if (!block) {
    return (
      <button
        type="button"
        disabled={readOnly}
        onClick={() => {
          if (readOnly) return;
          onEdit();
        }}
        className={cn(
          "group relative flex min-h-0 w-full flex-col items-center justify-center rounded-3xl border border-dashed border-border/90 bg-card/90 p-3 text-muted-foreground transition-all duration-150",
          !readOnly &&
            "hover:border-foreground/30 hover:bg-card hover:text-foreground cursor-pointer",
          readOnly && "cursor-default opacity-55",
          flexWeightClass,
          nonFocusRecedeClass
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2.5",
            isCompactNonFocus ? "flex-row lg:flex-col" : "flex-col"
          )}
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{periodLabel}</span>
            <span className="font-mono text-xs opacity-65">
              {timeRangeLabel}
            </span>
          </div>
          {!readOnly && (
            <span
              className={cn(
                "flex items-center justify-center rounded-full border border-dashed border-border bg-background/60 transition-all group-hover:scale-105 group-hover:border-foreground/35",
                isCompactNonFocus ? "size-7 lg:size-9" : "size-9"
              )}
            >
              <Plus className="size-4" />
            </span>
          )}
        </div>
      </button>
    );
  }

  // 主任务留空时自动回退显示大属性名
  const displayTitle = block.main_task.trim() || attribute?.name || "";

  // 卡片底色保持接近纯白，同时被右下角内凹液体遮罩复用以保证 100% 无缝贴合
  const cardBg = isAbandoned
    ? "color-mix(in srgb, var(--muted) 22%, var(--card))"
    : isCompleted || isPostponed
      ? "var(--card)"
      : `color-mix(in srgb, ${colorVar} 1.5%, var(--card))`;

  const handleCardClick = () => {
    if (isFocusMode && !isFocused) {
      onFocus();
      return;
    }
    if (readOnly) {
      if (canSettle) onSettle(block);
      return;
    }
    if (isPostponed) return;
    onEdit();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleCardClick();
        }
      }}
      style={{ backgroundColor: cardBg }}
      className={cn(
        "group relative flex min-h-0 w-full flex-col justify-between overflow-hidden rounded-3xl text-left transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        (!readOnly || (isFocusMode && !isFocused) || canSettle) &&
          !isPostponed &&
          "cursor-pointer",
        isAbandoned && "opacity-75",
        isFocusMode && isFocused
          ? "p-5 lg:p-7"
          : isCompactNonFocus
            ? "px-4 py-2.5 lg:p-6"
            : "p-4 lg:p-6",
        flexWeightClass,
        nonFocusRecedeClass
      )}
    >
      {/* 1. 卡片波点纹理：保持样式与 8° 顺时针倾斜，范围缩至 2/3，密度降至 2/3（间距 19.5px） */}
      {!isAbandoned && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
          style={{
            WebkitMaskImage:
              "linear-gradient(to right, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.46) 29%, rgba(0,0,0,0) 56%)",
            maskImage:
              "linear-gradient(to right, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.46) 29%, rgba(0,0,0,0) 56%)",
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              WebkitMaskImage:
                "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.68) 42%, rgba(0,0,0,0.12) 82%, rgba(0,0,0,0) 100%)",
              maskImage:
                "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.68) 42%, rgba(0,0,0,0.12) 82%, rgba(0,0,0,0) 100%)",
            }}
          >
            <div
              className="absolute -inset-12 origin-center rotate-[8deg]"
              style={{
                backgroundImage: `radial-gradient(circle, color-mix(in srgb, ${colorVar} ${showLiquid ? "26%" : "45%"}, transparent) 1.7px, transparent 1.8px)`,
                backgroundSize: "19.5px 19.5px",
              }}
            />
          </div>
        </div>
      )}

      {/* 2. 当前进行中且待结算板块：从满液位缓缓下降的扁平液体曲线与飘动闪光 */}
      {showLiquid && (
        <LiquidWaveFill
          color={colorVar}
          level={liveLevel}
          compact={isCompactNonFocus}
          className="z-[2]"
        />
      )}

      {/* 3. 右下角液体层紧凑圆角内凹体积（单路径无缝矢量），直接承托无底色结算按钮 */}
      {canSettle && (
        <svg
          aria-hidden="true"
          viewBox="0 0 86 48"
          className={cn(
            "pointer-events-none absolute right-0 bottom-0 z-[6] block h-[48px] w-[86px] lg:h-[52px] lg:w-[92px]",
            isCompactNonFocus && "hidden lg:block"
          )}
        >
          <path
            d="M86 0 A14 14 0 0 1 72 14 L28 14 A14 14 0 0 0 14 28 L14 34 A14 14 0 0 1 0 48 L86 48 Z"
            style={{ fill: cardBg }}
          />
        </svg>
      )}

      {/* 手机端非焦点紧凑态：精简为清晰单行+状态，契合 17.5% 高度不拥挤 */}
      {isCompactNonFocus && (
        <div className="relative z-20 flex h-full w-full items-center justify-between gap-3 lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{
                backgroundColor: isAbandoned
                  ? "var(--muted-foreground)"
                  : colorVar,
              }}
            />
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {periodLabel}
            </span>
            <span
              className={cn(
                "truncate font-serif text-2xl font-bold",
                isAbandoned && "line-through text-muted-foreground font-medium"
              )}
            >
              {displayTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isOverduePending && canSettle ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSettle(block);
                }}
                className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground cursor-pointer"
              >
                结算
              </button>
            ) : (
              <StatusGlyph status={block.status} />
            )}
          </div>
        </div>
      )}

      {/* 完整卡片内容（焦点态、均匀三等分态、以及所有电脑端卡片） */}
      <div
        className={cn(
          "relative z-20 flex min-h-0 flex-1 flex-col justify-between",
          isCompactNonFocus && "hidden lg:flex"
        )}
      >
        {/* 顶部栏：主任务居左上（首行最多占 5 个汉字宽度，避让右上角信息；第 2 行起可完整延展） */}
        <div className="relative">
          {/* 右上角普通小字属性与时段信息 */}
          <div className="absolute top-0 right-0 z-10 flex flex-col items-end gap-0.5 pt-0.5 text-right leading-tight">
            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground/75">
              {attribute && (
                <>
                  <span>{attribute.name}</span>
                  <span className="opacity-35">·</span>
                </>
              )}
              <span>{periodLabel}</span>
            </div>

            <div className="font-mono text-[11px] text-muted-foreground">
              {timeRangeLabel}
            </div>

            {block.status !== "pending" && (
              <button
                type="button"
                disabled={!canSettle}
                onClick={(e) => {
                  e.stopPropagation();
                  if (canSettle) onSettle(block);
                }}
                className={cn(
                  "mt-0.5",
                  canSettle && "cursor-pointer hover:scale-105 transition-transform"
                )}
                title={canSettle ? "修改结算" : undefined}
              >
                <StatusGlyph status={block.status} />
              </button>
            )}
          </div>

          <h2
            className={cn(
              "block overflow-hidden font-serif font-bold tracking-tight break-words text-foreground",
              isFocusMode && isFocused
                ? "text-[2.9rem] sm:text-[3.4rem] lg:text-[3.9rem] leading-[1.15] max-h-[3.6em] lg:max-h-[4.8em]"
                : isCompactNonFocus
                  ? "text-[1.875rem] lg:text-[2.25rem] leading-[1.18] max-h-[3.7em] lg:max-h-[4.8em]"
                  : "text-[2.3rem] sm:text-[2.8rem] lg:text-[3.15rem] leading-[1.15] max-h-[3.6em] lg:max-h-[4.8em]",
              isAbandoned && "line-through text-muted-foreground font-semibold",
              isCompleted && "text-foreground/85"
            )}
          >
            {/* 仅作用于第 1 行的右上占位浮块：将首行宽度限制在约 4 个汉字内，同时确保不碰右上信息 */}
            <span
              aria-hidden="true"
              className="float-right h-[max(2.35rem,1.16em)] w-[max(6.8rem,calc(100%-4.15em))]"
            />
            {displayTitle}
          </h2>
        </div>

        {/* 沉底区：左侧副任务（右侧为紧凑内凹结算体积预留安全距离） */}
        <div
          className={cn(
            "flex items-end justify-between gap-2 pt-2",
            canSettle && "pr-[76px] lg:pr-[82px]"
          )}
        >
          {block.sub_task ? (
            <button
              type="button"
              disabled={readOnly || isPostponed}
              onClick={(e) => {
                e.stopPropagation();
                if (!readOnly && !isPostponed) onToggleSubTask(block);
              }}
              className={cn(
                "inline-flex min-w-0 max-w-full items-center gap-2 py-1 text-left text-xs text-foreground/80 transition-colors lg:text-sm",
                !readOnly &&
                  !isPostponed &&
                  "hover:text-foreground cursor-pointer",
                (readOnly || isPostponed) && "cursor-default"
              )}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                  block.sub_task_completed
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-foreground/50 bg-transparent"
                )}
              >
                {block.sub_task_completed && <Check className="size-2.5" />}
              </span>
              <span
                className={cn(
                  "truncate",
                  block.sub_task_completed && "line-through opacity-60"
                )}
              >
                {block.sub_task}
              </span>
            </button>
          ) : (
            <div />
          )}
        </div>
      </div>

      {/* 嵌入右下角内凹体积的无底色紧凑结算按钮 */}
      {canSettle && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSettle(block);
          }}
          className={cn(
            "absolute right-1 bottom-1 z-20 inline-flex h-[30px] w-[68px] items-center justify-center gap-1 rounded-[10px] bg-transparent text-[11px] font-medium transition-colors cursor-pointer lg:right-1.5 lg:bottom-1.5 lg:h-[34px] lg:w-[72px] lg:text-xs",
            isCompactNonFocus && "hidden lg:inline-flex",
            isOverduePending
              ? "font-semibold text-primary hover:text-primary/80"
              : "text-foreground/75 hover:text-primary"
          )}
        >
          <CheckCircle2 className="size-3.5" />
          <span>{block.status === "pending" ? "结算" : "修改"}</span>
        </button>
      )}
    </div>
  );
}

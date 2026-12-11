import { useEffect, useMemo, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CornerUpRight,
  Loader2,
  X,
} from "lucide-react";
import {
  getChartColorVar,
  type AttributeItem,
  type PeriodKey,
  type TimeBlockItem,
} from "@/types/database";
import {
  PERIOD_META,
  type PostponeSlotOption,
} from "@/lib/time-utils";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SettleActionStatus =
  | "completed"
  | "progressed"
  | "postponed"
  | "abandoned";

export interface HandoverConfirmPayload {
  status: SettleActionStatus;
  reason_tag: string | null;
  efficiency_score: number | null;
  mental_score: number | null;
  postponeTarget?: {
    dateKey: string;
    period: PeriodKey;
  };
}

const REASON_TAGS = [
  "预估太满",
  "突发打断",
  "精力耗尽",
  "优先级变更",
] as const;

const SCORE_VALUES = [1, 2, 3, 4, 5] as const;

interface HandoverModalProps {
  open: boolean;
  block: TimeBlockItem | null;
  dayLabel: string;
  attribute: AttributeItem | null;
  /** 若有多个漏接板块，显示如 1 / 3 */
  queuePosition?: { current: number; total: number } | null;
  /** 是否开启 1-5 分打分 */
  enableRating: boolean;
  /** 可选顺延目标槽位 */
  postponeOptions: PostponeSlotOption[];
  onLater: () => void;
  onConfirm: (payload: HandoverConfirmPayload) => Promise<void>;
}

const ACTIONS: {
  value: SettleActionStatus;
  label: string;
  icon: typeof Check;
}[] = [
  { value: "completed", label: "已完成", icon: Check },
  { value: "progressed", label: "已推进", icon: ArrowRight },
  { value: "postponed", label: "顺延", icon: CornerUpRight },
  { value: "abandoned", label: "放弃", icon: X },
];

export function HandoverModal({
  open,
  block,
  dayLabel,
  attribute,
  queuePosition,
  enableRating,
  postponeOptions,
  onLater,
  onConfirm,
}: HandoverModalProps) {
  const [selectedStatus, setSelectedStatus] =
    useState<SettleActionStatus | null>(null);
  const [reasonTag, setReasonTag] = useState<string | null>(null);
  const [efficiencyScore, setEfficiencyScore] = useState<number | null>(null);
  const [mentalScore, setMentalScore] = useState<number | null>(null);

  // 顺延选择 & 满员拦截状态
  const [targetSlotKey, setTargetSlotKey] = useState<string | null>(null);
  const [collisionSlot, setCollisionSlot] = useState<PostponeSlotOption | null>(
    null
  );
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !block) return;
    const prevStatus =
      block.status !== "pending"
        ? (block.status as SettleActionStatus)
        : null;
    setSelectedStatus(prevStatus);
    setReasonTag(block.reason_tag ?? null);
    setEfficiencyScore(block.efficiency_score ?? null);
    setMentalScore(block.mental_score ?? null);
    setTargetSlotKey(null);
    setCollisionSlot(null);
    setOverwriteConfirmed(false);
  }, [open, block?.id, block?.status]);

  const groupedPostponeOptions = useMemo(() => {
    const groups: { dayLabel: string; items: PostponeSlotOption[] }[] = [];
    for (const opt of postponeOptions) {
      let group = groups.find((g) => g.dayLabel === opt.dayLabel);
      if (!group) {
        group = { dayLabel: opt.dayLabel, items: [] };
        groups.push(group);
      }
      group.items.push(opt);
    }
    return groups;
  }, [postponeOptions]);

  const selectedPostponeSlot = useMemo(() => {
    if (!targetSlotKey) return null;
    return (
      postponeOptions.find((o) => `${o.dateKey}|${o.period}` === targetSlotKey) ??
      null
    );
  }, [postponeOptions, targetSlotKey]);

  if (!block) return null;

  const colorVar = getChartColorVar(attribute?.color_key);
  const showReasonTags =
    selectedStatus === "postponed" || selectedStatus === "abandoned";

  const handlePickSlot = (opt: PostponeSlotOption) => {
    const key = `${opt.dateKey}|${opt.period}`;
    if (opt.existingBlock) {
      // 触发满员拦截
      setCollisionSlot(opt);
      setTargetSlotKey(key);
      setOverwriteConfirmed(false);
    } else {
      setCollisionSlot(null);
      setTargetSlotKey(key);
      setOverwriteConfirmed(true);
    }
  };

  const canSubmit = (() => {
    if (!selectedStatus) return false;
    if (selectedStatus === "postponed") {
      if (!selectedPostponeSlot) return false;
      if (selectedPostponeSlot.existingBlock && !overwriteConfirmed) {
        return false;
      }
    }
    return true;
  })();

  const handleConfirm = async () => {
    if (!canSubmit || !selectedStatus) return;
    setSubmitting(true);
    try {
      await onConfirm({
        status: selectedStatus,
        reason_tag: showReasonTags ? reasonTag : null,
        efficiency_score: enableRating ? efficiencyScore : null,
        mental_score: enableRating ? mentalScore : null,
        postponeTarget:
          selectedStatus === "postponed" && selectedPostponeSlot
            ? {
                dateKey: selectedPostponeSlot.dateKey,
                period: selectedPostponeSlot.period,
              }
            : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onLater();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed z-50 box-border flex max-h-[88dvh] w-full flex-col overflow-y-auto bg-card text-card-foreground outline-none duration-200",
            "right-0 bottom-0 left-0 rounded-t-3xl px-5 pt-5 pb-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "lg:right-auto lg:bottom-auto lg:top-1/2 lg:left-1/2 lg:max-w-lg lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:p-7"
          )}
          style={{
            paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
          }}
        >
          {/* 顶部把手（手机端） */}
          <div className="mx-auto mb-3.5 h-1 w-10 shrink-0 rounded-full bg-border lg:hidden" />

          {/* 顶部时段与队列 + 稍后再说 */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: colorVar }}
              />
              <DialogPrimitive.Title className="text-sm font-semibold">
                {dayLabel} · {PERIOD_META[block.period].label}
              </DialogPrimitive.Title>
              {queuePosition && queuePosition.total > 1 && (
                <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {queuePosition.current}/{queuePosition.total}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onLater}
              className="rounded-full px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
            >
              稍后再说
            </button>
          </div>

          {/* 板块任务摘要卡片 */}
          <div
            className="mt-3.5 rounded-2xl border px-4 py-3.5"
            style={{
              backgroundColor: `color-mix(in srgb, ${colorVar} 10%, var(--background))`,
              borderColor: `color-mix(in srgb, ${colorVar} 30%, var(--border))`,
            }}
          >
            {attribute && (
              <div className="mb-1 text-[11px] font-medium text-muted-foreground">
                {attribute.name}
              </div>
            )}
            <div className="text-lg font-bold leading-snug">
              {block.main_task}
            </div>
            {block.sub_task && (
              <div className="mt-1 text-xs text-muted-foreground">
                {block.sub_task}
              </div>
            )}
          </div>

          {/* 1. 状态四选一 */}
          <div className="mt-4 grid grid-cols-4 gap-2">
            {ACTIONS.map((act) => {
              const Icon = act.icon;
              const active = selectedStatus === act.value;
              return (
                <button
                  key={act.value}
                  type="button"
                  onClick={() => {
                    setSelectedStatus(act.value);
                    if (act.value !== "postponed") {
                      setCollisionSlot(null);
                      setTargetSlotKey(null);
                      setOverwriteConfirmed(false);
                    }
                  }}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1.5 rounded-2xl border py-3 text-xs font-semibold transition-all cursor-pointer",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-background/60 text-foreground/80 hover:border-foreground/30 hover:bg-muted/50"
                  )}
                >
                  <Icon className="size-4" />
                  <span>{act.label}</span>
                </button>
              );
            })}
          </div>

          {/* 2. 顺延目标槽位选择 & 满员拦截 */}
          {selectedStatus === "postponed" && (
            <div className="mt-4 flex flex-col gap-3 rounded-2xl border bg-muted/30 p-3.5">
              <div className="text-xs font-semibold text-muted-foreground">
                顺延至
              </div>

              {groupedPostponeOptions.length === 0 ? (
                <div className="text-xs text-muted-foreground">
                  暂无后续可用槽位
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {groupedPostponeOptions.map((group) => (
                    <div
                      key={group.dayLabel}
                      className="flex items-center gap-2.5"
                    >
                      <span className="w-9 shrink-0 text-xs font-medium text-muted-foreground">
                        {group.dayLabel}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {group.items.map((opt) => {
                          const key = `${opt.dateKey}|${opt.period}`;
                          const isSelected = targetSlotKey === key;
                          const isOccupied = Boolean(opt.existingBlock);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handlePickSlot(opt)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all cursor-pointer",
                                isSelected
                                  ? isOccupied && !overwriteConfirmed
                                    ? "border-destructive bg-destructive/15 text-destructive"
                                    : "border-primary bg-primary text-primary-foreground"
                                  : isOccupied
                                    ? "border-border bg-muted/80 text-muted-foreground hover:border-foreground/35"
                                    : "border-border bg-background text-foreground hover:border-foreground/35"
                              )}
                            >
                              <span>{opt.periodLabel}</span>
                              {isOccupied && (
                                <span
                                  className={cn(
                                    "size-1.5 rounded-full",
                                    isSelected && overwriteConfirmed
                                      ? "bg-primary-foreground"
                                      : "bg-amber-500"
                                  )}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 满员拦截确认区 */}
              {collisionSlot && collisionSlot.existingBlock && (
                <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span>目标板块已满</span>
                  </div>
                  <div className="mt-1 truncate text-foreground/80">
                    已有：{collisionSlot.existingBlock.main_task}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={overwriteConfirmed ? "default" : "destructive"}
                      className="h-7 rounded-lg px-3 text-xs"
                      onClick={() => setOverwriteConfirmed(true)}
                    >
                      {overwriteConfirmed ? "已确认覆盖" : "覆盖替换旧任务"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-lg px-3 text-xs"
                      onClick={() => {
                        setCollisionSlot(null);
                        setTargetSlotKey(null);
                        setOverwriteConfirmed(false);
                      }}
                    >
                      另选空槽位
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. 可选微标签（仅顺延或放弃时展示） */}
          {showReasonTags && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {REASON_TAGS.map((tag) => {
                const active = reasonTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setReasonTag(active ? null : tag)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-all cursor-pointer",
                      active
                        ? "border-foreground/50 bg-secondary text-secondary-foreground"
                        : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}

          {/* 4. 极简状态打分（受设置开关控制） */}
          {enableRating && selectedStatus && (
            <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border bg-background/50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  本次效率
                </span>
                <div className="flex items-center gap-1.5">
                  {SCORE_VALUES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setEfficiencyScore(efficiencyScore === n ? null : n)
                      }
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full border font-mono text-xs font-semibold transition-all cursor-pointer",
                        efficiencyScore === n
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-foreground/35 hover:text-foreground"
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  心理状态
                </span>
                <div className="flex items-center gap-1.5">
                  {SCORE_VALUES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setMentalScore(mentalScore === n ? null : n)
                      }
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full border font-mono text-xs font-semibold transition-all cursor-pointer",
                        mentalScore === n
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-foreground/35 hover:text-foreground"
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 底部提交 */}
          <div className="mt-5 flex justify-end">
            <Button
              type="button"
              size="lg"
              disabled={!canSubmit || submitting}
              onClick={() => void handleConfirm()}
              className="w-full rounded-xl"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              确认结算
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

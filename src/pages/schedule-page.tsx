import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import {
  LOCAL_USER_ID,
  deleteTimeBlock,
  fetchAttributes,
  fetchTimeBlocks,
  fetchUserSettings,
  upsertTimeBlock,
} from "@/lib/data-service";
import { syncHandoverNotifications } from "@/lib/notifications";
import {
  PERIOD_ORDER,
  analyzeTodayPeriods,
  findMissedPendingBlocks,
  getDayLabelByDateKey,
  getFourDayWindow,
  getPeriodRange,
  getPostponeTargetSlots,
  isBlockPastEndTime,
} from "@/lib/time-utils";
import type {
  AttributeItem,
  PeriodKey,
  TimeBlockItem,
  UserSettings,
} from "@/types/database";
import { TimeBlockCard } from "@/components/time-block-card";
import { BlockEditorDrawer } from "@/components/block-editor-drawer";
import {
  HandoverModal,
  type HandoverConfirmPayload,
} from "@/components/handover-modal";
import { cn } from "@/lib/utils";

export function SchedulePage() {
  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(1); // 默认「今天」
  const [manualFocusPeriod, setManualFocusPeriod] = useState<PeriodKey | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [attributes, setAttributes] = useState<AttributeItem[]>([]);
  const [blocks, setBlocks] = useState<TimeBlockItem[]>([]);

  // 编辑抽屉状态
  const [editingPeriod, setEditingPeriod] = useState<PeriodKey | null>(null);

  // 交接班结算队列（支持漏接多条逐一结算 & 手动单条结算/修改）
  const [handoverQueue, setHandoverQueue] = useState<TimeBlockItem[]>([]);
  const [handoverTotal, setHandoverTotal] = useState<number>(0);
  const snoozedIdsRef = useRef<Set<string>>(new Set());

  // 4 日横向跟手滑动状态（与顶部日期滑块实时联动）
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    lockedAxis: "x" | "y" | null;
  } | null>(null);

  // 顶部日期栏滑块直接拖动状态
  const navRef = useRef<HTMLElement | null>(null);
  const [navDragIndexFloat, setNavDragIndexFloat] = useState<number | null>(
    null
  );
  const navDragRef = useRef<{
    pointerId: number;
    startX: number;
    startIdx: number;
    moved: boolean;
  } | null>(null);

  // 每 30 秒刷新当前时间，保持液体水位与焦点时段平滑更新
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const days = useMemo(
    () => getFourDayWindow(now),
    [now.getFullYear(), now.getMonth(), now.getDate()]
  );

  const activeDay = days[selectedDayIdx] ?? days[1];

  const loadData = useCallback(async () => {
    const startDate = days[0].dateKey;
    const endDate = days[days.length - 1].dateKey;
    const [s, attrs, blks] = await Promise.all([
      fetchUserSettings(LOCAL_USER_ID),
      fetchAttributes(LOCAL_USER_ID),
      fetchTimeBlocks(LOCAL_USER_ID, { startDate, endDate }),
    ]);
    setSettings(s);
    setAttributes(attrs);
    setBlocks(blks);
    setLoading(false);
    return { s, blks };
  }, [days]);

  // 漏接检测函数
  const checkMissedHandovers = useCallback(
    (
      currentBlocks: TimeBlockItem[],
      currentSettings: UserSettings,
      checkTime: Date
    ) => {
      const missed = findMissedPendingBlocks(
        currentBlocks,
        currentSettings,
        checkTime
      ).filter((b) => !snoozedIdsRef.current.has(b.id));

      if (missed.length > 0) {
        setHandoverQueue(missed);
        setHandoverTotal(missed.length);
      }
    },
    []
  );

  // 首次打开 App 检测漏接
  useEffect(() => {
    let active = true;
    void loadData().then(({ s, blks }) => {
      if (!active) return;
      checkMissedHandovers(blks, s, new Date());
    });
    return () => {
      active = false;
    };
  }, [loadData, checkMissedHandovers]);

  // 从后台切回前台时自动刷新时间并检测漏接（同时兼容浏览器与 Android 原生前后台切换）
  useEffect(() => {
    const handleResume = () => {
      const freshNow = new Date();
      setNow(freshNow);
      void loadData().then(({ s, blks }) => {
        checkMissedHandovers(blks, s, freshNow);
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleResume();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const nativeListenerPromise = Capacitor.isNativePlatform()
      ? CapacitorApp.addListener("appStateChange", ({ isActive }) => {
          if (isActive) handleResume();
        })
      : null;

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (nativeListenerPromise) {
        void nativeListenerPromise.then((h) => h.remove());
      }
    };
  }, [loadData, checkMissedHandovers]);

  const selectDay = useCallback((nextIdx: number) => {
    const clamped = Math.max(0, Math.min(3, nextIdx));
    setSelectedDayIdx(clamped);
    setManualFocusPeriod(null);
  }, []);

  const activeHandoverBlock = handoverQueue[0] ?? null;

  // 电脑端键盘 ← / → 左右滑动切换 4 天
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingPeriod !== null || activeHandoverBlock !== null) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        selectDay(selectedDayIdx - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        selectDay(selectedDayIdx + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingPeriod, activeHandoverBlock, selectedDayIdx, selectDay]);

  const todayAnalysis = useMemo(() => {
    if (!settings) return null;
    return analyzeTodayPeriods(settings, now);
  }, [settings, now]);

  const attrMap = useMemo(
    () => new Map(attributes.map((a) => [a.id, a])),
    [attributes]
  );

  const blocksByDay = useMemo(() => {
    const outer = new Map<string, Record<PeriodKey, TimeBlockItem | null>>();
    for (const day of days) {
      outer.set(day.dateKey, { morning: null, afternoon: null, night: null });
    }
    for (const b of blocks) {
      const slot = outer.get(b.date);
      if (slot) slot[b.period] = b;
    }
    return outer;
  }, [days, blocks]);

  const handleToggleSubTask = async (block: TimeBlockItem) => {
    const nextDone = !block.sub_task_completed;
    setBlocks((prev) =>
      prev.map((item) =>
        item.id === block.id ? { ...item, sub_task_completed: nextDone } : item
      )
    );
    await upsertTimeBlock(LOCAL_USER_ID, {
      date: block.date,
      period: block.period,
      attribute_id: block.attribute_id,
      main_task: block.main_task,
      sub_task: block.sub_task,
      sub_task_completed: nextDone,
    });
  };

  const handleSaveBlock = async (payload: {
    attribute_id: string;
    main_task: string;
    sub_task: string | null;
  }) => {
    if (!editingPeriod) return;
    const saved = await upsertTimeBlock(LOCAL_USER_ID, {
      date: activeDay.dateKey,
      period: editingPeriod,
      attribute_id: payload.attribute_id,
      main_task: payload.main_task,
      sub_task: payload.sub_task,
    });
    setBlocks((prev) => {
      const idx = prev.findIndex(
        (b) => b.date === saved.date && b.period === saved.period
      );
      if (idx === -1) return [...prev, saved];
      const next = [...prev];
      next[idx] = saved;
      return next;
    });
    void syncHandoverNotifications(LOCAL_USER_ID);
  };

  const handleDeleteBlock = async (blockId: string) => {
    await deleteTimeBlock(blockId);
    setBlocks((prev) => prev.filter((b) => b.id !== blockId));
    void syncHandoverNotifications(LOCAL_USER_ID);
  };

  // 打开单条结算弹窗（提前结算 / 漏接补结 / 再次修改）
  const openManualHandover = (block: TimeBlockItem) => {
    if (block.status === "postponed") return;
    setHandoverQueue([block]);
    setHandoverTotal(1);
  };

  // 稍后再说：收起弹窗，并将当前队列中待结算项加入本次会话暂缓集合
  const handleHandoverLater = () => {
    for (const item of handoverQueue) {
      if (item.status === "pending") {
        snoozedIdsRef.current.add(item.id);
      }
    }
    setHandoverQueue([]);
    setHandoverTotal(0);
  };

  // 确认结算：落库状态、原因标签、打分，若顺延则整块搬运至目标槽位
  const handleConfirmHandover = async (payload: HandoverConfirmPayload) => {
    const current = handoverQueue[0];
    if (!current) return;

    const settledAt = new Date().toISOString();

    const updatedSource = await upsertTimeBlock(LOCAL_USER_ID, {
      date: current.date,
      period: current.period,
      attribute_id: current.attribute_id,
      main_task: current.main_task,
      sub_task: current.sub_task,
      sub_task_completed: current.sub_task_completed,
      status: payload.status,
      reason_tag: payload.reason_tag,
      efficiency_score: payload.efficiency_score,
      mental_score: payload.mental_score,
      settled_at: settledAt,
    });

    let createdTarget: TimeBlockItem | null = null;
    if (payload.status === "postponed" && payload.postponeTarget) {
      createdTarget = await upsertTimeBlock(LOCAL_USER_ID, {
        date: payload.postponeTarget.dateKey,
        period: payload.postponeTarget.period,
        attribute_id: current.attribute_id,
        main_task: current.main_task,
        sub_task: current.sub_task,
        sub_task_completed: current.sub_task_completed,
        status: "pending",
        reason_tag: null,
        efficiency_score: null,
        mental_score: null,
        settled_at: null,
      });
    }

    setBlocks((prev) => {
      let next = prev.map((b) =>
        b.date === updatedSource.date && b.period === updatedSource.period
          ? updatedSource
          : b
      );
      if (createdTarget) {
        const idx = next.findIndex(
          (b) =>
            b.date === createdTarget!.date && b.period === createdTarget!.period
        );
        if (idx === -1) {
          next = [...next, createdTarget];
        } else {
          next = [...next];
          next[idx] = createdTarget;
        }
      }
      return next;
    });

    snoozedIdsRef.current.delete(current.id);
    setHandoverQueue((prev) => prev.slice(1));
    void syncHandoverNotifications(LOCAL_USER_ID);
  };

  const postponeOptions = useMemo(() => {
    if (!activeHandoverBlock || !settings) return [];
    return getPostponeTargetSlots(activeHandoverBlock, settings, now, blocks);
  }, [activeHandoverBlock, settings, now, blocks]);

  if (loading || !settings) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }

  const editingRange = editingPeriod
    ? getPeriodRange(settings, editingPeriod)
    : null;
  const activeDayBlocks = blocksByDay.get(activeDay.dateKey) ?? {
    morning: null,
    afternoon: null,
    night: null,
  };

  // 计算顶部日期栏绿色滑块实时位置（0..3，联动卡片拖拽与日期栏直接左右滑动）
  const stageWidth = stageRef.current?.clientWidth || 360;
  const liveThumbIndex =
    navDragIndexFloat !== null
      ? navDragIndexFloat
      : isDragging
        ? Math.max(0, Math.min(3, selectedDayIdx - dragOffsetPx / stageWidth))
        : selectedDayIdx;
  const activeVisualIdx = Math.round(liveThumbIndex);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3.5 overflow-hidden lg:gap-5">
      {/* 顶部极简 4 日滑动切换栏（平滑滑动指示块 + 支持直接左右滑动切换） */}
      <header className="flex shrink-0 items-center justify-between gap-3">
        <div className="hidden items-baseline gap-2 lg:flex">
          <span className="text-lg font-semibold tracking-tight">
            {activeDay.dateKey.slice(5).replace("-", "月")}日
          </span>
          <span className="text-xs text-muted-foreground">
            {activeDay.weekday}
          </span>
        </div>

        <nav
          ref={navRef}
          aria-label="日期切换"
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === "mouse") return;
            navDragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startIdx: selectedDayIdx,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const st = navDragRef.current;
            const navEl = navRef.current;
            if (!st || !navEl || st.pointerId !== e.pointerId) return;
            const dx = e.clientX - st.startX;
            if (!st.moved && Math.abs(dx) > 6) {
              st.moved = true;
              try {
                navEl.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }
            if (st.moved) {
              const rect = navEl.getBoundingClientRect();
              const innerW = Math.max(1, rect.width - 8);
              const rawIdx = ((e.clientX - rect.left - 4) / innerW) * 4 - 0.5;
              setNavDragIndexFloat(Math.max(0, Math.min(3, rawIdx)));
            }
          }}
          onPointerUp={(e) => {
            const st = navDragRef.current;
            const navEl = navRef.current;
            if (!st || st.pointerId !== e.pointerId) return;
            navDragRef.current = null;
            if (st.moved && navEl) {
              try {
                navEl.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              const targetIdx =
                navDragIndexFloat !== null
                  ? Math.round(navDragIndexFloat)
                  : selectedDayIdx;
              setNavDragIndexFloat(null);
              selectDay(targetIdx);
            } else {
              setNavDragIndexFloat(null);
            }
          }}
          onPointerCancel={() => {
            navDragRef.current = null;
            setNavDragIndexFloat(null);
          }}
          className="relative grid w-full grid-cols-4 rounded-[8px] bg-card p-1 select-none touch-none lg:mx-auto lg:w-auto lg:min-w-[340px]"
        >
          {/* 平滑左右滑动的高亮指示块 */}
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-1 bottom-1 left-1 rounded-[6px] bg-primary will-change-transform",
              navDragIndexFloat === null &&
                !isDragging &&
                "transition-transform duration-250 ease-out"
            )}
            style={{
              width: "calc((100% - 8px) / 4)",
              transform: `translate3d(${liveThumbIndex * 100}%, 0, 0)`,
            }}
          />

          {days.map((day, idx) => {
            const active = idx === activeVisualIdx;
            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => selectDay(idx)}
                className={cn(
                  "relative z-10 flex items-center justify-center gap-1.5 rounded-[6px] px-2.5 py-2 text-sm font-medium transition-colors duration-200 cursor-pointer",
                  active
                    ? "text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{day.label}</span>
                <span
                  className={cn(
                    "font-mono text-[11px]",
                    active ? "opacity-85" : "opacity-55"
                  )}
                >
                  {day.dayNumber}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="hidden w-24 justify-end lg:flex">
          {activeDay.readOnly && (
            <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
              回顾
            </span>
          )}
        </div>
      </header>

      {/* 4 日横向滑动舞台：锁定单屏高度，四天平滑左右切换 */}
      <div
        ref={stageRef}
        className="relative -mx-2 min-h-0 flex-1 overflow-hidden touch-pan-y"
        onTouchStart={(e) => {
          const touch = e.touches[0];
          touchStateRef.current = {
            startX: touch.clientX,
            startY: touch.clientY,
            lockedAxis: null,
          };
          setIsDragging(false);
        }}
        onTouchMove={(e) => {
          const st = touchStateRef.current;
          if (!st) return;
          const touch = e.touches[0];
          const dx = touch.clientX - st.startX;
          const dy = touch.clientY - st.startY;

          if (!st.lockedAxis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
            st.lockedAxis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
          }

          if (st.lockedAxis === "x") {
            setIsDragging(true);
            const atLeftEdge = selectedDayIdx === 0 && dx > 0;
            const atRightEdge = selectedDayIdx === 3 && dx < 0;
            setDragOffsetPx(atLeftEdge || atRightEdge ? dx * 0.25 : dx);
          }
        }}
        onTouchEnd={() => {
          const st = touchStateRef.current;
          touchStateRef.current = null;
          if (st?.lockedAxis === "x") {
            if (dragOffsetPx < -55) {
              selectDay(selectedDayIdx + 1);
            } else if (dragOffsetPx > 55) {
              selectDay(selectedDayIdx - 1);
            }
          }
          setIsDragging(false);
          setDragOffsetPx(0);
        }}
        onTouchCancel={() => {
          touchStateRef.current = null;
          setIsDragging(false);
          setDragOffsetPx(0);
        }}
      >
        <div
          className={cn(
            "flex h-full w-[400%] will-change-transform",
            !isDragging &&
              navDragIndexFloat === null &&
              "transition-transform duration-300 ease-out"
          )}
          style={{
            transform: `translate3d(calc(-${(navDragIndexFloat ?? selectedDayIdx) * 25}% + ${dragOffsetPx}px), 0, 0)`,
          }}
        >
          {days.map((day, dayIndex) => {
            const isToday = day.offset === 0;
            const isYesterday = day.offset === -1;
            const isFocusMode = Boolean(
              isToday && todayAnalysis && !todayAnalysis.isAfterNightEnd
            );
            const focusedPeriod: PeriodKey | null = isFocusMode
              ? manualFocusPeriod ??
                todayAnalysis?.defaultFocusPeriod ??
                "morning"
              : null;
            const dayBlocks = blocksByDay.get(day.dateKey) ?? {
              morning: null,
              afternoon: null,
              night: null,
            };

            return (
              <section
                key={day.dateKey}
                aria-label={`${day.label}三大板块`}
                aria-hidden={dayIndex !== selectedDayIdx}
                className="flex h-full min-h-0 w-1/4 shrink-0 flex-col gap-2.5 px-2 lg:flex-row lg:items-stretch lg:gap-5"
              >
                {PERIOD_ORDER.map((period) => {
                  const range = getPeriodRange(settings, period);
                  const block = dayBlocks[period];
                  const attribute = block?.attribute_id
                    ? attrMap.get(block.attribute_id) ?? null
                    : null;
                  const liveLevel =
                    isToday && todayAnalysis
                      ? todayAnalysis.remainingLevelByPeriod[period]
                      : 0;
                  const isOverduePending = Boolean(
                    block &&
                      block.status === "pending" &&
                      isBlockPastEndTime(block, settings, now)
                  );
                  // 今天允许提前结算与修改结算（已顺延锁定不可重复结算）；昨天仅漏接 pending 允许补结
                  const canSettle = Boolean(
                    block &&
                      block.status !== "postponed" &&
                      (isToday || (isYesterday && isOverduePending))
                  );

                  return (
                    <TimeBlockCard
                      key={`${day.dateKey}-${period}`}
                      period={period}
                      timeRangeLabel={`${range.start}–${range.end}`}
                      block={block}
                      attribute={attribute}
                      isFocusMode={isFocusMode}
                      isFocused={focusedPeriod === period}
                      liveLevel={liveLevel}
                      isOverduePending={isOverduePending}
                      canSettle={canSettle}
                      readOnly={day.readOnly}
                      onFocus={() => setManualFocusPeriod(period)}
                      onEdit={() => setEditingPeriod(period)}
                      onSettle={openManualHandover}
                      onToggleSubTask={(b) => void handleToggleSubTask(b)}
                    />
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>

      {/* 极简任务编辑抽屉 */}
      {editingPeriod && editingRange && (
        <BlockEditorDrawer
          open={Boolean(editingPeriod)}
          onOpenChange={(open) => {
            if (!open) setEditingPeriod(null);
          }}
          dayLabel={activeDay.label}
          period={editingPeriod}
          timeRangeLabel={`${editingRange.start}–${editingRange.end}`}
          initialBlock={activeDayBlocks[editingPeriod]}
          attributes={attributes}
          onSave={handleSaveBlock}
          onDelete={handleDeleteBlock}
        />
      )}

      {/* 交接班结算弹窗 */}
      <HandoverModal
        open={Boolean(activeHandoverBlock)}
        block={activeHandoverBlock}
        dayLabel={
          activeHandoverBlock
            ? getDayLabelByDateKey(activeHandoverBlock.date, now)
            : ""
        }
        attribute={
          activeHandoverBlock?.attribute_id
            ? attrMap.get(activeHandoverBlock.attribute_id) ?? null
            : null
        }
        queuePosition={
          handoverTotal > 1
            ? {
                current: handoverTotal - handoverQueue.length + 1,
                total: handoverTotal,
              }
            : null
        }
        enableRating={settings.enable_rating}
        postponeOptions={postponeOptions}
        onLater={handleHandoverLater}
        onConfirm={handleConfirmHandover}
      />
    </div>
  );
}

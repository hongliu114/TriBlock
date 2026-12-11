import { useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ActiveEndpoint = "start" | "end";
type DialMode = "hour" | "minute";

const OUTER_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const INNER_HOURS = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
const FIVE_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

const DIAL_SIZE = 272;
const CENTER = DIAL_SIZE / 2;
const OUTER_RADIUS = 104;
const INNER_RADIUS = 66;
const MINUTE_RADIUS = 100;

function parseTime(t: string): { h: number; m: number } {
  const [rawH = "08", rawM = "00"] = t.split(":");
  const h = Math.min(23, Math.max(0, Number.parseInt(rawH, 10) || 0));
  const mRaw = Number.parseInt(rawM, 10) || 0;
  const m = Math.min(55, Math.max(0, Math.round(mRaw / 5) * 5));
  return { h, m };
}

function formatTime(h: number, m: number): string {
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function toMinutes(t: string): number {
  const { h, m } = parseTime(t);
  return h * 60 + m;
}

function polarPosition(index12: number, radius: number) {
  const angleDeg = index12 * 30 - 90;
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: CENTER + radius * Math.cos(rad),
    y: CENTER + radius * Math.sin(rad),
  };
}

interface VisualClockRangeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialStart: string;
  initialEnd: string;
  /** 可选外部校验函数（校验与相邻时段不重叠等），返回错误提示或 null */
  validateRange?: (start: string, end: string) => string | null;
  onConfirm: (start: string, end: string) => Promise<void> | void;
}

export function VisualClockRangeDialog({
  open,
  onOpenChange,
  title,
  initialStart,
  initialEnd,
  validateRange,
  onConfirm,
}: VisualClockRangeDialogProps) {
  const [startVal, setStartVal] = useState(initialStart);
  const [endVal, setEndVal] = useState(initialEnd);
  const [endpoint, setEndpoint] = useState<ActiveEndpoint>("start");
  const [dialMode, setDialMode] = useState<DialMode>("hour");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dialRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setStartVal(initialStart);
    setEndVal(initialEnd);
    setEndpoint("start");
    setDialMode("hour");
    setErrorMsg(null);
  }, [open, initialStart, initialEnd]);

  const currentStr = endpoint === "start" ? startVal : endVal;
  const { h: curHour, m: curMin } = parseTime(currentStr);

  const setCurrentTime = (nextH: number, nextM: number) => {
    const formatted = formatTime(nextH, nextM);
    setErrorMsg(null);
    if (endpoint === "start") {
      setStartVal(formatted);
    } else {
      setEndVal(formatted);
    }
  };

  // 通过指针坐标计算最接近的小时（双环）或 5 分钟刻度
  const applyPointerPosition = (clientX: number, clientY: number) => {
    const el = dialRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);

    // 12 点方向为 0 度，顺时针 0..360
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const step12 = Math.round(deg / 30) % 12;

    if (dialMode === "hour") {
      const isInner = dist < (OUTER_RADIUS + INNER_RADIUS) / 2;
      const pickedHour = isInner ? step12 + 12 : step12;
      setCurrentTime(pickedHour, curMin);
    } else {
      const pickedMin = step12 * 5;
      setCurrentTime(curHour, pickedMin);
    }
  };

  // 计算表针终点坐标
  const handPos = (() => {
    if (dialMode === "hour") {
      const isInner = curHour >= 12;
      return polarPosition(
        curHour % 12,
        isInner ? INNER_RADIUS : OUTER_RADIUS
      );
    }
    return polarPosition(Math.round(curMin / 5) % 12, MINUTE_RADIUS);
  })();

  const handleSave = async () => {
    if (toMinutes(startVal) >= toMinutes(endVal)) {
      setErrorMsg("开始时间须早于结束时间");
      return;
    }
    if (validateRange) {
      const err = validateRange(startVal, endVal);
      if (err) {
        setErrorMsg(err);
        return;
      }
    }
    setSaving(true);
    try {
      await onConfirm(startVal, endVal);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const startParts = parseTime(startVal);
  const endParts = parseTime(endVal);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed z-50 box-border flex max-h-[92dvh] w-full flex-col overflow-y-auto bg-card text-card-foreground outline-none duration-200",
            "right-0 bottom-0 left-0 rounded-t-3xl px-5 pt-5 pb-7 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "lg:right-auto lg:bottom-auto lg:top-1/2 lg:left-1/2 lg:max-w-sm lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:p-6"
          )}
          style={{
            paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border lg:hidden" />

          {/* 标题栏 */}
          <div className="flex items-center justify-between">
            <DialogPrimitive.Title className="text-base font-semibold">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label="关闭"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* 顶部 开始 / 结束 数字时钟切换卡 */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {(
              [
                { key: "start", label: "开始", parts: startParts },
                { key: "end", label: "结束", parts: endParts },
              ] as const
            ).map((item) => {
              const isEndpointActive = endpoint === item.key;
              return (
                <div
                  key={item.key}
                  onClick={() => {
                    if (!isEndpointActive) {
                      setEndpoint(item.key);
                      setDialMode("hour");
                    }
                  }}
                  className={cn(
                    "flex flex-col items-center rounded-2xl border py-2.5 transition-all cursor-pointer",
                    isEndpointActive
                      ? "border-primary bg-primary/10"
                      : "border-border bg-muted/35 opacity-75 hover:opacity-100"
                  )}
                >
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {item.label}
                  </span>
                  <div className="mt-0.5 flex items-center font-mono text-2xl font-bold tracking-tight tabular-nums">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEndpoint(item.key);
                        setDialMode("hour");
                      }}
                      className={cn(
                        "rounded-lg px-1.5 py-0.5 transition-colors cursor-pointer",
                        isEndpointActive && dialMode === "hour"
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground"
                      )}
                    >
                      {String(item.parts.h).padStart(2, "0")}
                    </button>
                    <span className="px-0.5 text-muted-foreground">:</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEndpoint(item.key);
                        setDialMode("minute");
                      }}
                      className={cn(
                        "rounded-lg px-1.5 py-0.5 transition-colors cursor-pointer",
                        isEndpointActive && dialMode === "minute"
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground"
                      )}
                    >
                      {String(item.parts.m).padStart(2, "0")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 现代化可视化圆形表盘（支持点击与顺滑拖动） */}
          <div className="mt-5 flex flex-col items-center">
            <div
              ref={dialRef}
              onPointerDown={(e) => {
                draggingRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(
                  e.pointerId
                );
                applyPointerPosition(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                applyPointerPosition(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (!draggingRef.current) return;
                draggingRef.current = false;
                try {
                  (e.currentTarget as HTMLDivElement).releasePointerCapture(
                    e.pointerId
                  );
                } catch {
                  // ignore
                }
                if (dialMode === "hour") {
                  setDialMode("minute");
                }
              }}
              className="relative select-none touch-none rounded-full bg-muted/55"
              style={{ width: DIAL_SIZE, height: DIAL_SIZE }}
            >
              {/* SVG 表针与内环装饰圈 */}
              <svg
                width={DIAL_SIZE}
                height={DIAL_SIZE}
                viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
                className="pointer-events-none absolute inset-0"
              >
                {dialMode === "hour" && (
                  <circle
                    cx={CENTER}
                    cy={CENTER}
                    r={INNER_RADIUS}
                    fill="none"
                    className="stroke-border/70"
                    strokeDasharray="2 4"
                    strokeWidth="1"
                  />
                )}
                {/* 指针连线与末端圆点同步定位，杜绝 SVG 属性过渡不同步 */}
                <line
                  x1={CENTER}
                  y1={CENTER}
                  x2={handPos.x}
                  y2={handPos.y}
                  className="stroke-primary"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle
                  cx={handPos.x}
                  cy={handPos.y}
                  r={dialMode === "hour" && curHour >= 12 ? 15 : 17}
                  className="fill-primary"
                />
                {/* 表盘中心圆轴 */}
                <circle cx={CENTER} cy={CENTER} r="4.5" className="fill-primary" />
              </svg>

              {/* 小时模式：外环 00-11 + 内环 12-23 */}
              {dialMode === "hour" ? (
                <>
                  {OUTER_HOURS.map((h) => {
                    const pos = polarPosition(h, OUTER_RADIUS);
                    const active = curHour === h;
                    return (
                      <span
                        key={h}
                        style={{ left: pos.x, top: pos.y }}
                        className={cn(
                          "pointer-events-none absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-xs font-semibold transition-colors",
                          active
                            ? "text-primary-foreground"
                            : "text-foreground"
                        )}
                      >
                        {String(h).padStart(2, "0")}
                      </span>
                    );
                  })}
                  {INNER_HOURS.map((h) => {
                    const pos = polarPosition(h - 12, INNER_RADIUS);
                    const active = curHour === h;
                    return (
                      <span
                        key={h}
                        style={{ left: pos.x, top: pos.y }}
                        className={cn(
                          "pointer-events-none absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-[11px] font-medium transition-colors",
                          active
                            ? "text-primary-foreground font-semibold"
                            : "text-muted-foreground"
                        )}
                      >
                        {String(h).padStart(2, "0")}
                      </span>
                    );
                  })}
                </>
              ) : (
                /* 分钟模式：5 分钟步进 00-55 */
                FIVE_MINUTES.map((m, idx) => {
                  const pos = polarPosition(idx, MINUTE_RADIUS);
                  const active = curMin === m;
                  return (
                    <span
                      key={m}
                      style={{ left: pos.x, top: pos.y }}
                      className={cn(
                        "pointer-events-none absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-xs font-semibold transition-colors",
                        active ? "text-primary-foreground" : "text-foreground"
                      )}
                    >
                      {String(m).padStart(2, "0")}
                    </span>
                  );
                })
              )}
            </div>

            {/* 底部 时 / 分 快捷切回 */}
            <div className="mt-4 flex items-center gap-1 rounded-full border bg-muted/40 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDialMode("hour")}
                className={cn(
                  "rounded-full px-3.5 py-1 font-medium transition-colors cursor-pointer",
                  dialMode === "hour"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground"
                )}
              >
                时
              </button>
              <button
                type="button"
                onClick={() => setDialMode("minute")}
                className={cn(
                  "rounded-full px-3.5 py-1 font-medium transition-colors cursor-pointer",
                  dialMode === "minute"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground"
                )}
              >
                分
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="mt-3 text-center text-xs text-destructive">
              {errorMsg}
            </p>
          )}

          {/* 底部按钮 */}
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button
              type="button"
              className="rounded-xl"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              确定
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

interface VisualSingleClockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialTime: string;
  /** 默认同步时间（例如该时段结束时间），若当前不同则提供一键还原按钮 */
  syncDefaultTime?: string;
  onConfirm: (nextTime: string) => Promise<void> | void;
}

/** 单时间点 24 小时可视化表盘弹窗（用于各时段独立设定结算时间） */
export function VisualSingleClockDialog({
  open,
  onOpenChange,
  title,
  initialTime,
  syncDefaultTime,
  onConfirm,
}: VisualSingleClockDialogProps) {
  const [timeVal, setTimeVal] = useState(initialTime);
  const [dialMode, setDialMode] = useState<DialMode>("hour");
  const [saving, setSaving] = useState(false);

  const dialRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setTimeVal(initialTime);
    setDialMode("hour");
  }, [open, initialTime]);

  const { h: curHour, m: curMin } = parseTime(timeVal);

  const applyPointerPosition = (clientX: number, clientY: number) => {
    const el = dialRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);

    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const step12 = Math.round(deg / 30) % 12;

    if (dialMode === "hour") {
      const isInner = dist < (OUTER_RADIUS + INNER_RADIUS) / 2;
      const pickedHour = isInner ? step12 + 12 : step12;
      setTimeVal(formatTime(pickedHour, curMin));
    } else {
      const pickedMin = step12 * 5;
      setTimeVal(formatTime(curHour, pickedMin));
    }
  };

  const handPos = (() => {
    if (dialMode === "hour") {
      const isInner = curHour >= 12;
      return polarPosition(
        curHour % 12,
        isInner ? INNER_RADIUS : OUTER_RADIUS
      );
    }
    return polarPosition(Math.round(curMin / 5) % 12, MINUTE_RADIUS);
  })();

  const handleSave = async () => {
    setSaving(true);
    try {
      await onConfirm(timeVal);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed z-50 box-border flex max-h-[92dvh] w-full flex-col overflow-y-auto bg-card text-card-foreground outline-none duration-200",
            "right-0 bottom-0 left-0 rounded-t-3xl px-5 pt-5 pb-7 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "lg:right-auto lg:bottom-auto lg:top-1/2 lg:left-1/2 lg:max-w-sm lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:p-6"
          )}
          style={{
            paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border lg:hidden" />

          <div className="flex items-center justify-between">
            <DialogPrimitive.Title className="text-base font-semibold">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label="关闭"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* 顶部数字时钟显示 + 一键跟随结束时间 */}
          <div className="mt-4 flex items-center justify-between rounded-2xl bg-muted/45 px-4 py-3">
            <div className="flex items-center font-mono text-2xl font-bold tracking-tight tabular-nums">
              <button
                type="button"
                onClick={() => setDialMode("hour")}
                className={cn(
                  "rounded-lg px-2 py-0.5 transition-colors cursor-pointer",
                  dialMode === "hour"
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground"
                )}
              >
                {String(curHour).padStart(2, "0")}
              </button>
              <span className="px-0.5 text-muted-foreground">:</span>
              <button
                type="button"
                onClick={() => setDialMode("minute")}
                className={cn(
                  "rounded-lg px-2 py-0.5 transition-colors cursor-pointer",
                  dialMode === "minute"
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground"
                )}
              >
                {String(curMin).padStart(2, "0")}
              </button>
            </div>

            {syncDefaultTime && timeVal !== syncDefaultTime && (
              <button
                type="button"
                onClick={() => setTimeVal(syncDefaultTime)}
                className="rounded-full bg-card px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                同结束 {syncDefaultTime}
              </button>
            )}
          </div>

          {/* 24 小时双环 / 5 分钟表盘 */}
          <div className="mt-5 flex flex-col items-center">
            <div
              ref={dialRef}
              onPointerDown={(e) => {
                draggingRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(
                  e.pointerId
                );
                applyPointerPosition(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                applyPointerPosition(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (!draggingRef.current) return;
                draggingRef.current = false;
                try {
                  (e.currentTarget as HTMLDivElement).releasePointerCapture(
                    e.pointerId
                  );
                } catch {
                  // ignore
                }
                if (dialMode === "hour") {
                  setDialMode("minute");
                }
              }}
              className="relative select-none touch-none rounded-full bg-muted/55"
              style={{ width: DIAL_SIZE, height: DIAL_SIZE }}
            >
              <svg
                width={DIAL_SIZE}
                height={DIAL_SIZE}
                viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
                className="pointer-events-none absolute inset-0"
              >
                {dialMode === "hour" && (
                  <circle
                    cx={CENTER}
                    cy={CENTER}
                    r={INNER_RADIUS}
                    fill="none"
                    className="stroke-border/70"
                    strokeDasharray="2 4"
                    strokeWidth="1"
                  />
                )}
                <line
                  x1={CENTER}
                  y1={CENTER}
                  x2={handPos.x}
                  y2={handPos.y}
                  className="stroke-primary"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle
                  cx={handPos.x}
                  cy={handPos.y}
                  r={dialMode === "hour" && curHour >= 12 ? 15 : 17}
                  className="fill-primary"
                />
                <circle cx={CENTER} cy={CENTER} r="4.5" className="fill-primary" />
              </svg>

              {dialMode === "hour" ? (
                <>
                  {OUTER_HOURS.map((h) => {
                    const pos = polarPosition(h, OUTER_RADIUS);
                    const active = curHour === h;
                    return (
                      <span
                        key={h}
                        style={{ left: pos.x, top: pos.y }}
                        className={cn(
                          "pointer-events-none absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-xs font-semibold transition-colors",
                          active ? "text-primary-foreground" : "text-foreground"
                        )}
                      >
                        {String(h).padStart(2, "0")}
                      </span>
                    );
                  })}
                  {INNER_HOURS.map((h) => {
                    const pos = polarPosition(h - 12, INNER_RADIUS);
                    const active = curHour === h;
                    return (
                      <span
                        key={h}
                        style={{ left: pos.x, top: pos.y }}
                        className={cn(
                          "pointer-events-none absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-[11px] font-medium transition-colors",
                          active
                            ? "text-primary-foreground font-semibold"
                            : "text-muted-foreground"
                        )}
                      >
                        {String(h).padStart(2, "0")}
                      </span>
                    );
                  })}
                </>
              ) : (
                FIVE_MINUTES.map((m, idx) => {
                  const pos = polarPosition(idx, MINUTE_RADIUS);
                  const active = curMin === m;
                  return (
                    <span
                      key={m}
                      style={{ left: pos.x, top: pos.y }}
                      className={cn(
                        "pointer-events-none absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-xs font-semibold transition-colors",
                        active ? "text-primary-foreground" : "text-foreground"
                      )}
                    >
                      {String(m).padStart(2, "0")}
                    </span>
                  );
                })
              )}
            </div>

            <div className="mt-4 flex items-center gap-1 rounded-full bg-muted/50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDialMode("hour")}
                className={cn(
                  "rounded-full px-3.5 py-1 font-medium transition-colors cursor-pointer",
                  dialMode === "hour"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground"
                )}
              >
                时
              </button>
              <button
                type="button"
                onClick={() => setDialMode("minute")}
                className={cn(
                  "rounded-full px-3.5 py-1 font-medium transition-colors cursor-pointer",
                  dialMode === "minute"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground"
                )}
              >
                分
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button
              type="button"
              className="rounded-xl"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              确定
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

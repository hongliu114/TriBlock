import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Loader2, Trash2, X } from "lucide-react";
import {
  getChartColorVar,
  type AttributeItem,
  type PeriodKey,
  type TimeBlockItem,
} from "@/types/database";
import { PERIOD_META } from "@/lib/time-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface BlockEditorDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dayLabel: string;
  period: PeriodKey;
  timeRangeLabel: string;
  initialBlock: TimeBlockItem | null;
  attributes: AttributeItem[];
  onSave: (payload: {
    attribute_id: string;
    main_task: string;
    sub_task: string | null;
  }) => Promise<void>;
  onDelete?: (blockId: string) => Promise<void>;
}

export function BlockEditorDrawer({
  open,
  onOpenChange,
  dayLabel,
  period,
  timeRangeLabel,
  initialBlock,
  attributes,
  onSave,
  onDelete,
}: BlockEditorDrawerProps) {
  const [attributeId, setAttributeId] = useState<string>("");
  const [mainTask, setMainTask] = useState("");
  const [subTask, setSubTask] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const defaultAttrId =
      initialBlock?.attribute_id &&
      attributes.some((a) => a.id === initialBlock.attribute_id)
        ? initialBlock.attribute_id
        : attributes[0]?.id ?? "";

    setAttributeId(defaultAttrId);
    setMainTask(initialBlock?.main_task ?? "");
    setSubTask(initialBlock?.sub_task ?? "");
  }, [open, initialBlock, attributes]);

  const selectedAttr = useMemo(
    () => attributes.find((a) => a.id === attributeId) ?? attributes[0],
    [attributes, attributeId]
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!attributeId) return;
    const resolvedMainTask =
      mainTask.trim() || selectedAttr?.name?.trim() || "";
    if (!resolvedMainTask) return;
    setSaving(true);
    try {
      await onSave({
        attribute_id: attributeId,
        main_task: resolvedMainTask,
        sub_task: subTask.trim() || null,
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialBlock || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(initialBlock.id);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const activeColorVar = getChartColorVar(selectedAttr?.color_key);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed z-50 box-border flex max-h-[85dvh] w-full flex-col overflow-y-auto bg-card text-card-foreground outline-none duration-200",
            "right-0 bottom-0 left-0 rounded-t-3xl px-5 pt-5 pb-7 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "lg:right-auto lg:bottom-auto lg:top-1/2 lg:left-1/2 lg:max-w-lg lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:p-7"
          )}
          style={{
            paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border lg:hidden" />

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="size-3 rounded-full"
                style={{ backgroundColor: activeColorVar }}
              />
              <DialogPrimitive.Title className="text-base font-semibold">
                {dayLabel} · {PERIOD_META[period].label}
              </DialogPrimitive.Title>
              <span className="font-mono text-xs text-muted-foreground">
                {timeRangeLabel}
              </span>
            </div>

            <DialogPrimitive.Close
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label="关闭"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-5 flex flex-col gap-5"
          >
            {/* 1. 大属性 */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                大属性
              </span>
              <div className="flex flex-wrap gap-2">
                {attributes.map((attr) => {
                  const colorVar = getChartColorVar(attr.color_key);
                  const selected = attr.id === attributeId;
                  return (
                    <button
                      key={attr.id}
                      type="button"
                      onClick={() => setAttributeId(attr.id)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all cursor-pointer",
                        selected
                          ? "ring-2 ring-ring/40"
                          : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                      )}
                      style={
                        selected
                          ? {
                              backgroundColor: `color-mix(in srgb, ${colorVar} 18%, var(--card))`,
                              borderColor: `color-mix(in srgb, ${colorVar} 55%, var(--border))`,
                              color: "var(--foreground)",
                            }
                          : undefined
                      }
                    >
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: colorVar }}
                      />
                      {attr.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. 主任务（选填，留空默认使用所选大属性名） */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                主任务（选填）
              </span>
              <Input
                value={mainTask}
                onChange={(e) => setMainTask(e.target.value)}
                placeholder={`留空则显示「${selectedAttr?.name ?? "属性名"}」`}
                className="h-11 rounded-xl text-[15px]"
              />
            </div>

            {/* 3. 副任务（选填） */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                副任务（选填）
              </span>
              <Input
                value={subTask}
                onChange={(e) => setSubTask(e.target.value)}
                placeholder="顺手推进的一件小事"
                className="h-11 rounded-xl text-[15px]"
              />
            </div>

            <div className="mt-1 flex items-center justify-between gap-3">
              {initialBlock && onDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => void handleDelete()}
                  disabled={saving}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="清空板块"
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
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
                  type="submit"
                  className="rounded-xl px-6"
                  disabled={saving || !attributeId}
                >
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  保存
                </Button>
              </div>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

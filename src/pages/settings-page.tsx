import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Monitor,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useTheme, type ThemeMode } from "@/components/theme-provider";
import {
  VisualClockRangeDialog,
  VisualSingleClockDialog,
} from "@/components/visual-clock-picker";
import { getPeriodSettleTime } from "@/lib/time-utils";
import {
  LOCAL_USER_ID,
  clearAllLocalData,
  createAttribute,
  deleteAttribute,
  exportBackupData,
  fetchAttributes,
  fetchTimeBlocks,
  fetchUserSettings,
  importBackupData,
  loadRealisticDemoData,
  updateAttribute,
  updateUserSettings,
  type TriBlockBackupPayload,
} from "@/lib/data-service";
import { computeUsageStats, type UsageStats } from "@/lib/analytics-utils";
import {
  downloadExcelAnalytics,
  downloadJsonBackup,
} from "@/lib/export-utils";
import {
  scheduleFiveSecondTestNotification,
  syncHandoverNotifications,
} from "@/lib/notifications";
import {
  CHART_COLOR_OPTIONS,
  CURATED_COLOR_PALETTES,
  getChartColorVar,
  type AttributeItem,
  type ChartColorKey,
  type PeriodKey,
  type UserSettings,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type SettingsSection =
  | "periods"
  | "appearance"
  | "attributes"
  | "data"
  | "help";

function isSettingsSection(value: string | undefined): value is SettingsSection {
  return (
    value === "periods" ||
    value === "appearance" ||
    value === "attributes" ||
    value === "data" ||
    value === "help"
  );
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "system", label: "系统", icon: Monitor },
];

const PERIOD_ROWS = [
  {
    key: "morning" as PeriodKey,
    label: "上午",
    startKey: "morning_start" as const,
    endKey: "morning_end" as const,
    settleKey: "morning_settle_time" as const,
  },
  {
    key: "afternoon" as PeriodKey,
    label: "下午",
    startKey: "afternoon_start" as const,
    endKey: "afternoon_end" as const,
    settleKey: "afternoon_settle_time" as const,
  },
  {
    key: "night" as PeriodKey,
    label: "夜晚",
    startKey: "night_start" as const,
    endKey: "night_end" as const,
    settleKey: "night_settle_time" as const,
  },
];

const GRID_ENTRIES: {
  section: SettingsSection;
  label: string;
  icon: typeof Clock;
  tint: string;
  iconColor: string;
}[] = [
  {
    section: "periods",
    label: "时段设置",
    icon: Clock,
    tint: "rgba(35, 147, 86, 0.14)",
    iconColor: "#239356",
  },
  {
    section: "appearance",
    label: "外观偏好",
    icon: SlidersHorizontal,
    tint: "rgba(0, 90, 157, 0.14)",
    iconColor: "#005a9d",
  },
  {
    section: "attributes",
    label: "属性设置",
    icon: LayoutGrid,
    tint: "rgba(130, 130, 196, 0.18)",
    iconColor: "#7c7cb8",
  },
  {
    section: "data",
    label: "数据管理",
    icon: Database,
    tint: "rgba(229, 155, 89, 0.16)",
    iconColor: "#d68438",
  },
];

const SECTION_TITLES: Record<SettingsSection, string> = {
  periods: "时段设置",
  appearance: "外观偏好",
  attributes: "属性设置",
  data: "数据管理",
  help: "帮助手册",
};

export function SettingsPage() {
  const { section: rawSection } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const activeSection: SettingsSection | null = isSettingsSection(rawSection)
    ? rawSection
    : null;

  const { theme, setTheme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [attributes, setAttributes] = useState<AttributeItem[]>([]);
  const [usageStats, setUsageStats] = useState<UsageStats>({
    totalBlocks: 0,
    activeDays: 0,
  });

  // 可视化时钟弹窗（区间 + 独立结算时间）
  const [editingClockPeriod, setEditingClockPeriod] = useState<PeriodKey | null>(
    null
  );
  const [editingSettlePeriod, setEditingSettlePeriod] =
    useState<PeriodKey | null>(null);
  const [savingRating, setSavingRating] = useState(false);
  const [savingFollowEnd, setSavingFollowEnd] = useState(false);

  // 新建/编辑大属性弹窗（二级） + 更多颜色弹窗（三级）
  const [attrDialogOpen, setAttrDialogOpen] = useState(false);
  const [moreColorsOpen, setMoreColorsOpen] = useState(false);
  const [editingAttr, setEditingAttr] = useState<AttributeItem | null>(null);
  const [attrName, setAttrName] = useState("");
  const [attrColor, setAttrColor] = useState<ChartColorKey>("chart-1");
  const [savingAttr, setSavingAttr] = useState(false);

  // 导入备份确认
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    payload: TriBlockBackupPayload;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (text: string) => {
    setToastMsg(text);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === text ? null : prev));
    }, 2600);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s, attrs, allBlocks] = await Promise.all([
        fetchUserSettings(LOCAL_USER_ID),
        fetchAttributes(LOCAL_USER_ID),
        fetchTimeBlocks(LOCAL_USER_ID),
      ]);
      setSettings(s);
      setAttributes(attrs);
      setUsageStats(computeUsageStats(allBlocks));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const validatePeriodUpdate = (
    period: PeriodKey,
    nextStart: string,
    nextEnd: string
  ): string | null => {
    if (!settings) return null;
    const ms =
      period === "morning"
        ? timeToMinutes(nextStart)
        : timeToMinutes(settings.morning_start);
    const me =
      period === "morning"
        ? timeToMinutes(nextEnd)
        : timeToMinutes(settings.morning_end);
    const as =
      period === "afternoon"
        ? timeToMinutes(nextStart)
        : timeToMinutes(settings.afternoon_start);
    const ae =
      period === "afternoon"
        ? timeToMinutes(nextEnd)
        : timeToMinutes(settings.afternoon_end);
    const ns =
      period === "night"
        ? timeToMinutes(nextStart)
        : timeToMinutes(settings.night_start);
    const ne =
      period === "night"
        ? timeToMinutes(nextEnd)
        : timeToMinutes(settings.night_end);

    if (ms >= me || as >= ae || ns >= ne) {
      return "开始时间须早于结束时间";
    }
    if (me > as || ae > ns) {
      return "与相邻时段重叠";
    }
    return null;
  };

  const handleConfirmClockRange = async (
    period: PeriodKey,
    nextStart: string,
    nextEnd: string
  ) => {
    if (!settings) return;
    const prevEnd =
      period === "morning"
        ? settings.morning_end
        : period === "afternoon"
          ? settings.afternoon_end
          : settings.night_end;
    const prevSettle = getPeriodSettleTime(settings, period).time;
    const shouldSyncSettle = prevSettle === prevEnd;

    const patch =
      period === "morning"
        ? {
            morning_start: nextStart,
            morning_end: nextEnd,
            ...(shouldSyncSettle ? { morning_settle_time: nextEnd } : {}),
          }
        : period === "afternoon"
          ? {
              afternoon_start: nextStart,
              afternoon_end: nextEnd,
              ...(shouldSyncSettle ? { afternoon_settle_time: nextEnd } : {}),
            }
          : {
              night_start: nextStart,
              night_end: nextEnd,
              ...(shouldSyncSettle ? { night_settle_time: nextEnd } : {}),
            };

    const updated = await updateUserSettings(LOCAL_USER_ID, patch);
    setSettings(updated);
    void syncHandoverNotifications(LOCAL_USER_ID);
    showToast("时段已更新");
  };

  const handleToggleFollowPeriodEnd = async (checked: boolean) => {
    if (!settings) return;
    setSettings({ ...settings, settle_follow_period_end: checked });
    setSavingFollowEnd(true);
    try {
      const updated = await updateUserSettings(LOCAL_USER_ID, {
        settle_follow_period_end: checked,
        ...(!checked
          ? {
              morning_settle_time:
                settings.morning_settle_time || settings.morning_end,
              afternoon_settle_time:
                settings.afternoon_settle_time || settings.afternoon_end,
              night_settle_time:
                settings.night_settle_time || settings.night_end,
            }
          : {}),
      });
      setSettings(updated);
      void syncHandoverNotifications(LOCAL_USER_ID);
    } finally {
      setSavingFollowEnd(false);
    }
  };

  const handleConfirmSettleTime = async (
    period: PeriodKey,
    nextSettle: string
  ) => {
    const patch =
      period === "morning"
        ? {
            settle_follow_period_end: false,
            morning_settle_time: nextSettle,
          }
        : period === "afternoon"
          ? {
              settle_follow_period_end: false,
              afternoon_settle_time: nextSettle,
            }
          : {
              settle_follow_period_end: false,
              night_settle_time: nextSettle,
            };

    const updated = await updateUserSettings(LOCAL_USER_ID, patch);
    setSettings(updated);
    void syncHandoverNotifications(LOCAL_USER_ID);
    showToast("结算时间已更新");
  };

  const handleToggleRating = async (checked: boolean) => {
    if (!settings) return;
    setSettings({ ...settings, enable_rating: checked });
    setSavingRating(true);
    try {
      const updated = await updateUserSettings(LOCAL_USER_ID, {
        enable_rating: checked,
      });
      setSettings(updated);
    } finally {
      setSavingRating(false);
    }
  };

  const openCreateAttr = () => {
    setEditingAttr(null);
    setAttrName("");
    const usedColors = new Set(attributes.map((a) => a.color_key));
    const nextColor =
      CHART_COLOR_OPTIONS.find((c) => !usedColors.has(c.key))?.key ?? "chart-1";
    setAttrColor(nextColor);
    setMoreColorsOpen(false);
    setAttrDialogOpen(true);
  };

  const openEditAttr = (attr: AttributeItem) => {
    setEditingAttr(attr);
    setAttrName(attr.name);
    setAttrColor(attr.color_key);
    setMoreColorsOpen(false);
    setAttrDialogOpen(true);
  };

  const handleSubmitAttr = async () => {
    const trimmed = attrName.trim();
    if (!trimmed) return;

    setSavingAttr(true);
    try {
      if (editingAttr) {
        const updated = await updateAttribute(editingAttr.id, {
          name: trimmed,
          color_key: attrColor,
        });
        setAttributes((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      } else {
        const maxOrder = attributes.reduce(
          (max, item) => Math.max(max, item.sort_order),
          0
        );
        const created = await createAttribute(LOCAL_USER_ID, {
          name: trimmed,
          color_key: attrColor,
          sort_order: maxOrder + 1,
        });
        setAttributes((prev) => [...prev, created]);
      }
      setMoreColorsOpen(false);
      setAttrDialogOpen(false);
    } finally {
      setSavingAttr(false);
    }
  };

  const handleDeleteAttr = async (attr: AttributeItem) => {
    if (attributes.length <= 1) {
      showToast("至少保留 1 个大属性");
      return;
    }
    const ok = window.confirm(`删除「${attr.name}」？`);
    if (!ok) return;

    await deleteAttribute(attr.id);
    setAttributes((prev) => prev.filter((item) => item.id !== attr.id));
  };

  const handleExportJson = async () => {
    try {
      const backup = await exportBackupData(LOCAL_USER_ID);
      const saved = await downloadJsonBackup(backup);
      if (saved) showToast("已保存 JSON 备份");
    } catch {
      showToast("导出失败，请重试");
    }
  };

  const handleExportExcel = async () => {
    try {
      const backup = await exportBackupData(LOCAL_USER_ID);
      const saved = await downloadExcelAnalytics(backup);
      if (saved) showToast("已保存 Excel 数据表");
    } catch {
      showToast("导出失败，请重试");
    }
  };

  const handleLoadDemo = async () => {
    const ok = window.confirm("载入近 3 个月拟真演示数据？（会替换当前本机记录）");
    if (!ok) return;
    await loadRealisticDemoData(LOCAL_USER_ID);
    await loadAll();
    void syncHandoverNotifications(LOCAL_USER_ID);
    showToast("已载入演示数据");
  };

  const handleClearAll = async () => {
    const ok = window.confirm("清空本机全部记录并恢复初始默认？");
    if (!ok) return;
    await clearAllLocalData(LOCAL_USER_ID);
    await loadAll();
    void syncHandoverNotifications(LOCAL_USER_ID);
    showToast("已清空并重置");
  };

  const handlePickImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<TriBlockBackupPayload>;
      if (
        !parsed ||
        parsed.app !== "TriBlock" ||
        !parsed.data ||
        !Array.isArray(parsed.data.attributes) ||
        !Array.isArray(parsed.data.timeBlocks)
      ) {
        showToast("无效的 TriBlock 备份文件");
        return;
      }
      setPendingImport({
        fileName: file.name,
        payload: parsed as TriBlockBackupPayload,
      });
    } catch {
      showToast("无法解析该 JSON 文件");
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setImporting(true);
    try {
      await importBackupData(pendingImport.payload, LOCAL_USER_ID);
      setPendingImport(null);
      await loadAll();
      void syncHandoverNotifications(LOCAL_USER_ID);
      showToast("备份已恢复");
    } finally {
      setImporting(false);
    }
  };

  const handleTestNotification = async () => {
    const res = await scheduleFiveSecondTestNotification();
    showToast(res.message);
  };

  if (loading || !settings) {
    return (
      <div className="flex flex-1 items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }

  const activeClockRow = PERIOD_ROWS.find((r) => r.key === editingClockPeriod);
  const activeSettleRow = PERIOD_ROWS.find((r) => r.key === editingSettlePeriod);

  const renderToast = () =>
    toastMsg ? (
      <div className="fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-card px-4 py-2 text-xs font-medium ring-1 ring-border">
        {toastMsg}
      </div>
    ) : null;

  // 二级子页面顶部返回栏
  const renderSubHeader = (
    section: SettingsSection,
    rightAction?: React.ReactNode
  ) => (
    <header className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => navigate("/settings")}
          aria-label="返回设置"
          className="flex size-9 items-center justify-center rounded-xl bg-card text-foreground transition-colors hover:bg-muted cursor-pointer"
        >
          <ArrowLeft className="size-4" />
        </button>
        <h1 className="text-lg font-bold tracking-tight lg:text-xl">
          {SECTION_TITLES[section]}
        </h1>
      </div>
      {rightAction}
    </header>
  );

  // 一级主页面（仿参考图布局：统计条 + 4格图标卡片 + 分组列表卡片）
  if (!activeSection) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3.5">
        {renderToast()}

        {/* 1. 顶部核心统计条：时段个数 | 使用天数（左右对称，分隔线严格居中） */}
        <Card className="grid grid-cols-[1fr_auto_1fr] items-center gap-0 px-4 py-3.5">
          <div className="flex items-baseline justify-center gap-2.5">
            <span className="text-xs text-muted-foreground">时段个数</span>
            <span className="font-mono text-lg font-semibold italic tabular-nums text-foreground">
              {usageStats.totalBlocks}
            </span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-baseline justify-center gap-2.5">
            <span className="text-xs text-muted-foreground">使用天数</span>
            <span className="font-mono text-lg font-semibold italic tabular-nums text-foreground">
              {usageStats.activeDays}
            </span>
          </div>
        </Card>

        {/* 2. 主功能 4 格宫格卡片 */}
        <Card className="px-3 py-5 sm:px-5">
          <div className="grid grid-cols-4 gap-2 sm:gap-4">
            {GRID_ENTRIES.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.section}
                  type="button"
                  onClick={() => navigate(`/settings/${item.section}`)}
                  className="flex flex-col items-center gap-2 rounded-xl py-2 transition-colors hover:bg-muted/50 cursor-pointer"
                >
                  <span
                    className="flex size-11 items-center justify-center rounded-2xl"
                    style={{ backgroundColor: item.tint }}
                  >
                    <Icon
                      className="size-5"
                      style={{ color: item.iconColor }}
                    />
                  </span>
                  <span className="text-xs font-medium text-foreground">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* 3. 提醒分组卡片 */}
        <Card className="gap-1.5 px-4 py-3.5">
          <div className="px-1 pb-1 text-xs text-muted-foreground">提醒</div>
          <button
            type="button"
            onClick={() => void handleTestNotification()}
            className="flex items-center justify-between rounded-xl px-1 py-2.5 text-left transition-colors hover:bg-muted/45 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex size-8 items-center justify-center rounded-xl"
                style={{ backgroundColor: "rgba(248, 94, 52, 0.14)" }}
              >
                <Bell className="size-4" style={{ color: "#f85e34" }} />
              </span>
              <span className="text-sm font-medium text-foreground">
                通知弹窗测试
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <span>5秒后</span>
              <ChevronRight className="size-4 opacity-60" />
            </div>
          </button>
        </Card>

        {/* 4. 其他分组卡片：留出帮助手册接口 */}
        <Card className="gap-1.5 px-4 py-3.5">
          <div className="px-1 pb-1 text-xs text-muted-foreground">其他</div>
          <button
            type="button"
            onClick={() => navigate("/settings/help")}
            className="flex items-center justify-between rounded-xl px-1 py-2.5 text-left transition-colors hover:bg-muted/45 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex size-8 items-center justify-center rounded-xl"
                style={{ backgroundColor: "rgba(102, 160, 55, 0.16)" }}
              >
                <BookOpen className="size-4" style={{ color: "#66a037" }} />
              </span>
              <span className="text-sm font-medium text-foreground">
                帮助手册
              </span>
            </div>
            <ChevronRight className="size-4 text-muted-foreground opacity-60" />
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4">
      {renderToast()}

      {/* 二级页 1：时段设置（区间 + 独立结算时间） */}
      {activeSection === "periods" && (
        <>
          {renderSubHeader("periods")}

          <Card className="gap-2 p-3 sm:p-4">
            <div className="px-3 pt-1 text-xs text-muted-foreground">
              每日时段
            </div>
            {PERIOD_ROWS.map((row, index) => (
              <div key={row.key}>
                <button
                  type="button"
                  onClick={() => setEditingClockPeriod(row.key)}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/45 cursor-pointer"
                >
                  <span className="text-sm font-medium">{row.label}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {settings[row.startKey]} – {settings[row.endKey]}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </div>
                </button>
                {index < PERIOD_ROWS.length - 1 && (
                  <div className="mx-3 h-px bg-border/60" />
                )}
              </div>
            ))}
          </Card>

          <Card className="gap-2 p-3 sm:p-4">
            <div className="px-3 pt-1 text-xs text-muted-foreground">
              结算时间
            </div>

            <div className="flex items-center justify-between gap-4 px-3 py-2.5">
              <span className="text-sm font-medium">跟随时段结束触发</span>
              <Switch
                checked={settings.settle_follow_period_end !== false}
                onCheckedChange={(c) => void handleToggleFollowPeriodEnd(c)}
                disabled={savingFollowEnd}
                aria-label="跟随时段结束触发"
              />
            </div>

            {settings.settle_follow_period_end === false && (
              <>
                <div className="mx-3 h-px bg-border/60" />
                {PERIOD_ROWS.map((row, index) => {
                  const settleTime = getPeriodSettleTime(settings, row.key).time;
                  return (
                    <div key={row.key}>
                      <button
                        type="button"
                        onClick={() => setEditingSettlePeriod(row.key)}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/45 cursor-pointer"
                      >
                        <span className="text-sm font-medium">{row.label}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold tabular-nums">
                            {settleTime}
                          </span>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </div>
                      </button>
                      {index < PERIOD_ROWS.length - 1 && (
                        <div className="mx-3 h-px bg-border/60" />
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </Card>

          {activeClockRow && (
            <VisualClockRangeDialog
              open={Boolean(editingClockPeriod)}
              onOpenChange={(open) => {
                if (!open) setEditingClockPeriod(null);
              }}
              title={`${activeClockRow.label}时段`}
              initialStart={settings[activeClockRow.startKey]}
              initialEnd={settings[activeClockRow.endKey]}
              validateRange={(s, e) =>
                validatePeriodUpdate(activeClockRow.key, s, e)
              }
              onConfirm={(s, e) =>
                handleConfirmClockRange(activeClockRow.key, s, e)
              }
            />
          )}

          {activeSettleRow && (
            <VisualSingleClockDialog
              open={Boolean(editingSettlePeriod)}
              onOpenChange={(open) => {
                if (!open) setEditingSettlePeriod(null);
              }}
              title={`${activeSettleRow.label}结算时间`}
              initialTime={getPeriodSettleTime(settings, activeSettleRow.key).time}
              syncDefaultTime={settings[activeSettleRow.endKey]}
              onConfirm={(t) => handleConfirmSettleTime(activeSettleRow.key, t)}
            />
          )}
        </>
      )}

      {/* 二级页 2：外观偏好 */}
      {activeSection === "appearance" && (
        <>
          {renderSubHeader("appearance")}
          <Card className="gap-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">外观</span>
              <div className="flex items-center rounded-full bg-muted/70 p-0.5">
                {THEME_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTheme(opt.value)}
                      className={cn(
                        "flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icon className="size-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-border/60" />

            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium">状态采样</span>
              <Switch
                checked={settings.enable_rating}
                onCheckedChange={(c) => void handleToggleRating(c)}
                disabled={savingRating}
                aria-label="状态采样"
              />
            </div>
          </Card>
        </>
      )}

      {/* 二级页 3：属性设置 */}
      {activeSection === "attributes" && (
        <>
          {renderSubHeader(
            "attributes",
            <Button size="sm" onClick={openCreateAttr} className="rounded-xl">
              <Plus className="size-4" />
              新增
            </Button>
          )}

          <Card className="gap-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {attributes.map((attr) => {
                const colorVar = getChartColorVar(attr.color_key);
                return (
                  <div
                    key={attr.id}
                    className="flex items-center justify-between gap-2 rounded-2xl px-4 py-3.5 transition-colors"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${colorVar} 11%, var(--background))`,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="size-4 shrink-0 rounded-full"
                        style={{ backgroundColor: colorVar }}
                      />
                      <span className="truncate font-semibold">{attr.name}</span>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        onClick={() => openEditAttr(attr)}
                        aria-label={`编辑 ${attr.name}`}
                      >
                        <Edit3 className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDeleteAttr(attr)}
                        aria-label={`删除 ${attr.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* 二级弹窗：新建 / 编辑大属性 */}
          <Dialog
            open={attrDialogOpen}
            onOpenChange={(open) => {
              setAttrDialogOpen(open);
              if (!open) setMoreColorsOpen(false);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {editingAttr ? "编辑大属性" : "新增大属性"}
                </DialogTitle>
              </DialogHeader>

              <div className="flex flex-col gap-4 py-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="attr-name-input">名称</Label>
                  <Input
                    id="attr-name-input"
                    placeholder="工作 / 学习 / 生活"
                    value={attrName}
                    onChange={(e) => setAttrName(e.target.value)}
                  />
                </div>

                <div className="flex flex-col gap-2.5">
                  <Label>主色</Label>
                  <div className="grid grid-cols-6 gap-2">
                    {CHART_COLOR_OPTIONS.map((opt) => {
                      const selected = attrColor === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setAttrColor(opt.key)}
                          className={cn(
                            "flex items-center justify-center rounded-xl py-2.5 transition-all cursor-pointer",
                            selected
                              ? "bg-muted ring-2 ring-ring/60"
                              : "bg-muted/40 hover:bg-muted/75"
                          )}
                        >
                          <span
                            className="flex size-7 items-center justify-center rounded-full"
                            style={{ backgroundColor: opt.cssVar }}
                          >
                            {selected && (
                              <Check className="size-3.5 text-white drop-shadow-xs" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 更多颜色：点击打开三级卡片 */}
                  <button
                    type="button"
                    onClick={() => setMoreColorsOpen(true)}
                    className="flex items-center justify-between rounded-xl bg-muted/55 px-3.5 py-2.5 text-xs font-medium transition-colors hover:bg-muted cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Palette className="size-3.5 text-muted-foreground" />
                      <span>更多颜色</span>
                      {attrColor.startsWith("#") && (
                        <span
                          className="size-3.5 rounded-full"
                          style={{ backgroundColor: attrColor }}
                        />
                      )}
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setAttrDialogOpen(false)}
                  disabled={savingAttr}
                >
                  取消
                </Button>
                <Button
                  onClick={() => void handleSubmitAttr()}
                  disabled={savingAttr || !attrName.trim()}
                >
                  {savingAttr && <Loader2 className="size-4 animate-spin" />}
                  保存
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* 三级卡片：更多颜色（每个色系由方形色块无缝拼接成轻微圆角的横条） */}
          <Dialog open={moreColorsOpen} onOpenChange={setMoreColorsOpen}>
            <DialogContent
              overlayClassName="z-[60]"
              className="z-[60] max-w-sm gap-4 p-5"
            >
              <DialogHeader>
                <DialogTitle>更多颜色</DialogTitle>
              </DialogHeader>

              <div className="flex flex-col gap-4 py-1">
                {CURATED_COLOR_PALETTES.map((palette) => (
                  <div key={palette.id} className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      {palette.name}
                    </span>
                    <div className="grid grid-cols-6 gap-0 overflow-hidden rounded-[7px]">
                      {palette.colors.map((c) => {
                        const selected =
                          attrColor.toLowerCase() === c.hex.toLowerCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.label}
                            aria-label={`${palette.name} ${c.label}`}
                            onClick={() => {
                              setAttrColor(c.hex);
                              setMoreColorsOpen(false);
                            }}
                            style={{ backgroundColor: c.hex }}
                            className="relative flex aspect-square w-full items-center justify-center transition-opacity hover:opacity-90 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                          >
                            {selected && (
                              <span className="flex size-5 items-center justify-center rounded-full bg-black/25 text-white">
                                <Check className="size-3.5 stroke-[2.5]" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* 二级页 4：数据管理 */}
      {activeSection === "data" && (
        <>
          {renderSubHeader("data")}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handlePickImportFile(e)}
            className="hidden"
          />

          <Card className="gap-3">
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleExportJson()}
                className="h-11 rounded-xl"
              >
                <Upload className="size-3.5" />
                导出 JSON
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="h-11 rounded-xl"
              >
                <Download className="size-3.5" />
                导入 JSON
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleExportExcel()}
                className="h-11 rounded-xl"
              >
                <FileSpreadsheet className="size-3.5" />
                导出 Excel
              </Button>
            </div>
          </Card>

          <Card className="gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleLoadDemo()}
                className="h-10 rounded-xl text-xs"
              >
                <Sparkles className="size-3.5" />
                载入演示数据
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => void handleClearAll()}
                className="h-10 rounded-xl text-xs"
              >
                <RotateCcw className="size-3.5" />
                清空数据
              </Button>
            </div>
          </Card>

          {/* 导入备份确认 */}
          <Dialog
            open={Boolean(pendingImport)}
            onOpenChange={(open) => {
              if (!open) setPendingImport(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>确认覆盖恢复？</DialogTitle>
                <DialogDescription>{pendingImport?.fileName}</DialogDescription>
              </DialogHeader>

              {pendingImport && (
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-3 text-center">
                  <div>
                    <div className="text-lg font-bold">
                      {pendingImport.payload.data.attributes.length}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      大属性
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-bold">
                      {pendingImport.payload.data.timeBlocks.length}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      板块记录
                    </div>
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setPendingImport(null)}
                  disabled={importing}
                >
                  取消
                </Button>
                <Button
                  onClick={() => void handleConfirmImport()}
                  disabled={importing}
                >
                  {importing && <Loader2 className="size-4 animate-spin" />}
                  覆盖恢复
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* 二级页 5：帮助手册（预留内容接口） */}
      {activeSection === "help" && (
        <>
          {renderSubHeader("help")}
          <Card className="items-center justify-center gap-3 py-14 text-center">
            <span
              className="flex size-12 items-center justify-center rounded-2xl"
              style={{ backgroundColor: "rgba(102, 160, 55, 0.14)" }}
            >
              <BookOpen className="size-5" style={{ color: "#66a037" }} />
            </span>
            <div className="text-sm font-medium text-muted-foreground">
              帮助手册整理中
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

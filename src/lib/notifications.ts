import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import {
  LOCAL_USER_ID,
  fetchTimeBlocks,
  fetchUserSettings,
} from "@/lib/data-service";
import {
  PERIOD_META,
  getFourDayWindow,
  getPeriodIndex,
  getPeriodSettleTime,
} from "@/lib/time-utils";
import type { TimeBlockItem, UserSettings } from "@/types/database";

export const HANDOVER_CHANNEL_ID = "triblock_handover_v2";
const LEGACY_CHANNEL_ID = "triblock_handover_high";
export const HANDOVER_ID_MIN = 1000;
export const HANDOVER_ID_MAX = 1999;
export const TEST_NOTIFICATION_ID = 9999;

export interface PlannedNotification {
  id: number;
  title: string;
  body: string;
  at: Date;
  dateKey: string;
  period: TimeBlockItem["period"];
}

let channelInitialized = false;

/**
 * 纯函数：根据时段设置和今天/明天的待结算板块，计算需要调度的整点本地提醒清单。
 * - 仅调度今天与明天状态为 pending 且有主任务内容的板块
 * - 仅调度结束时间严格晚于当前时间（+5 秒缓冲）的板块
 * - 为每个槽位生成确定性 ID（1001..1006），彻底避免重复提醒
 */
export function buildHandoverNotificationPlan(
  settings: UserSettings,
  blocks: TimeBlockItem[],
  now = new Date()
): PlannedNotification[] {
  const days = getFourDayWindow(now);
  const todayKey = days[1].dateKey;
  const tomorrowKey = days[2].dateKey;
  const minTriggerMs = now.getTime() + 5_000;

  const targetBlocks = blocks.filter(
    (b) =>
      b.status === "pending" &&
      b.main_task.trim().length > 0 &&
      (b.date === todayKey || b.date === tomorrowKey)
  );

  const plan: PlannedNotification[] = [];

  for (const b of targetBlocks) {
    const [y, m, d] = b.date.split("-").map(Number);
    const settle = getPeriodSettleTime(settings, b.period);
    const [settleH, settleM] = settle.time.split(":").map(Number);
    const triggerAt = new Date(y, m - 1, d, settleH, settleM, 0, 0);

    if (triggerAt.getTime() <= minTriggerMs) continue;

    const dayOffset = b.date === todayKey ? 0 : 1;
    const periodIdx = getPeriodIndex(b.period);
    const id = HANDOVER_ID_MIN + 1 + dayOffset * 3 + periodIdx;

    plan.push({
      id,
      title: `TriBlock · ${PERIOD_META[b.period].label}板块已结束`,
      body: `${b.main_task} · 点此交接班结算`,
      at: triggerAt,
      dateKey: b.date,
      period: b.period,
    });
  }

  return plan.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** 初始化 Android 高优先级通知渠道（importance: 5，确保澎湃 OS 弹出顶部悬浮横幅） */
export async function ensureNotificationChannel(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;

  try {
    const perm = await LocalNotifications.checkPermissions();
    let display = perm.display;
    if (display !== "granted") {
      const requested = await LocalNotifications.requestPermissions();
      display = requested.display;
    }
    if (display !== "granted") {
      return false;
    }

    if (!channelInitialized && Capacitor.getPlatform() === "android") {
      // 清理旧版误带无效 raw/default 音频路径的静音渠道，避免继续抑制悬浮横幅
      try {
        await LocalNotifications.deleteChannel({ id: LEGACY_CHANNEL_ID });
      } catch {
        // ignore if legacy channel does not exist
      }

      // 不传 sound 字段，让 Android 自动绑定真实系统默认提示音；
      // importance: 4 (IMPORTANCE_HIGH) + 有声 + 震动是触发顶部悬浮横幅的标准条件
      await LocalNotifications.createChannel({
        id: HANDOVER_CHANNEL_ID,
        name: "交接班整点提醒",
        description: "每个板块结束时弹出顶部悬浮通知",
        importance: 4,
        visibility: 1,
        vibration: true,
        lights: true,
        lightColor: "#4ca318",
      });
      channelInitialized = true;
    }
    return true;
  } catch {
    return false;
  }
}

/** 清理旧调度并按最新设置/任务重新调度今天与明天的交接班通知 */
export async function syncHandoverNotifications(
  userId = LOCAL_USER_ID
): Promise<number> {
  if (!Capacitor.isNativePlatform()) return 0;

  try {
    const granted = await ensureNotificationChannel();
    if (!granted) return 0;

    // 1. 清理旧的交接班提醒，保留 5 秒测试通知不误删
    const pending = await LocalNotifications.getPending();
    const toCancel = pending.notifications
      .filter((n) => n.id >= HANDOVER_ID_MIN && n.id <= HANDOVER_ID_MAX)
      .map((n) => ({ id: n.id }));

    if (toCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: toCancel });
    }

    // 2. 读取今天和明天的板块并按最新时段重新调度
    const now = new Date();
    const days = getFourDayWindow(now);
    const [settings, blocks] = await Promise.all([
      fetchUserSettings(userId),
      fetchTimeBlocks(userId, {
        startDate: days[1].dateKey,
        endDate: days[2].dateKey,
      }),
    ]);

    const plan = buildHandoverNotificationPlan(settings, blocks, now);
    if (plan.length === 0) return 0;

    await LocalNotifications.schedule({
      notifications: plan.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        channelId: HANDOVER_CHANNEL_ID,
        schedule: {
          at: item.at,
          allowWhileIdle: true,
        },
        extra: {
          dateKey: item.dateKey,
          period: item.period,
        },
      })),
    });

    return plan.length;
  } catch {
    return 0;
  }
}

/** 5 秒后触发一条高优先级测试悬浮弹窗（兼容原生安卓与桌面浏览器预览） */
export async function scheduleFiveSecondTestNotification(): Promise<{
  ok: boolean;
  message: string;
}> {
  if (Capacitor.isNativePlatform()) {
    const granted = await ensureNotificationChannel();
    if (!granted) {
      return {
        ok: false,
        message: "请在系统设置中开启 TriBlock 的通知与悬浮通知权限",
      };
    }

    try {
      await LocalNotifications.cancel({
        notifications: [{ id: TEST_NOTIFICATION_ID }],
      });
    } catch {
      // ignore if not pending
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: "TriBlock 交接班提醒测试",
          body: "顶部悬浮横幅与声音震动已就绪",
          channelId: HANDOVER_CHANNEL_ID,
          schedule: {
            at: new Date(Date.now() + 5_000),
            allowWhileIdle: true,
          },
        },
      ],
    });

    return {
      ok: true,
      message: "已预约 5 秒后弹出悬浮通知，可切回桌面或锁屏测试",
    };
  }

  // 浏览器环境兜底：5 秒后发桌面通知
  if ("Notification" in window) {
    let permission = Notification.permission;
    if (permission !== "granted" && permission !== "denied") {
      permission = await Notification.requestPermission();
    }
    if (permission === "granted") {
      window.setTimeout(() => {
        new Notification("TriBlock 交接班提醒测试", {
          body: "5 秒测试通知已送达（打包安卓后将以顶部悬浮横幅弹出）",
        });
      }, 5_000);
      return {
        ok: true,
        message: "已预约 5 秒后发送测试通知",
      };
    }
  }

  return {
    ok: false,
    message: "当前浏览器未授予通知权限",
  };
}

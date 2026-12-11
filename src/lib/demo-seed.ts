import {
  BACKUP_SCHEMA_VERSION,
  LOCAL_USER_ID,
  type TriBlockBackupPayload,
} from "@/lib/storage/types";
import {
  DEFAULT_USER_SETTINGS,
  type AttributeItem,
  type PeriodKey,
  type TimeBlockItem,
  type TimeBlockStatus,
} from "@/types/database";
import { formatLocalDateKey, PERIOD_ORDER } from "@/lib/time-utils";

function createRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

/** 生成近 3 个月拟真演示数据（5 个大属性，无大项目层级） */
export function buildRealisticDemoBackup(now = new Date()): TriBlockBackupPayload {
  const rng = createRng(20261208);
  const nowIso = now.toISOString();

  const attributes: AttributeItem[] = [
    {
      id: "demo-attr-work",
      user_id: LOCAL_USER_ID,
      name: "工作",
      color_key: "chart-1",
      sort_order: 1,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "demo-attr-study",
      user_id: LOCAL_USER_ID,
      name: "学习",
      color_key: "chart-2",
      sort_order: 2,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "demo-attr-create",
      user_id: LOCAL_USER_ID,
      name: "创作",
      color_key: "chart-3",
      sort_order: 3,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "demo-attr-health",
      user_id: LOCAL_USER_ID,
      name: "运动",
      color_key: "chart-4",
      sort_order: 4,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "demo-attr-life",
      user_id: LOCAL_USER_ID,
      name: "生活",
      color_key: "chart-5",
      sort_order: 5,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "demo-attr-leisure",
      user_id: LOCAL_USER_ID,
      name: "阅读",
      color_key: "chart-6",
      sort_order: 6,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const taskPool: Record<string, { main: string; sub: string | null }[]> = {
    "demo-attr-work": [
      { main: "打磨核心视图交互动效", sub: "核对手机端安全区留白" },
      { main: "梳理长期洞察数据结构", sub: "验证月季统计口径" },
      { main: "核心模块性能优化与压测", sub: "导出基准耗时对比" },
      { main: "接口文档对齐与联调", sub: null },
      { main: "准备季度复盘演示稿", sub: "补充关键里程碑" },
      { main: "团队同步会与需求拆解", sub: "确认下周优先级" },
    ],
    "demo-attr-study": [
      { main: "精读经济学人 2 篇长文", sub: "整理 15 个地道表达" },
      { main: "播客影子跟读 45 分钟", sub: null },
      { main: "拆解 3 款极简效率 App", sub: "记录信息层级与留白" },
      { main: "研读网格系统与色彩理论", sub: "整理读书卡片" },
    ],
    "demo-attr-create": [
      { main: "撰写第 18 期产品思考周刊", sub: "校对配图与排版" },
      { main: "整理本月灵感卡片成纲", sub: null },
      { main: "录制极简日程流体验脚本", sub: "挑选背景氛围音" },
    ],
    "demo-attr-health": [
      { main: "有氧慢跑 8 公里", sub: "跑后拉伸 15 分钟" },
      { main: "核心力量与间歇跑训练", sub: null },
      { main: "晚间瑜伽与冥想放松", sub: "记录静息心率" },
    ],
    "demo-attr-life": [
      { main: "整理书桌与线材收纳", sub: "清理闲置数码配件" },
      { main: "采购本周食材与备餐", sub: null },
      { main: "陪家人散步与晚餐", sub: null },
    ],
    "demo-attr-leisure": [
      { main: "阅读设计心理学 3 章", sub: "摘录核心笔记" },
      { main: "翻阅建筑与色彩画册", sub: null },
      { main: "睡前纸质书深度阅读", sub: null },
    ],
  };

  const reasons = ["预估太满", "突发打断", "精力耗尽", "优先级变更"] as const;

  const timeBlocks: TimeBlockItem[] = [];
  const startDate = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const yesterdayDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1
  );

  const cursor = new Date(startDate);
  let seq = 1;
  while (cursor <= yesterdayDate) {
    const dateKey = formatLocalDateKey(cursor);
    const dayOfWeek = cursor.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    for (const period of PERIOD_ORDER) {
      const skipProb = isWeekend ? 0.28 : period === "night" ? 0.22 : 0.1;
      if (rng() < skipProb) continue;

      let attrId: string;
      const r = rng();
      if (!isWeekend && (period === "morning" || period === "afternoon")) {
        if (r < 0.54) attrId = "demo-attr-work";
        else if (r < 0.76) attrId = "demo-attr-study";
        else if (r < 0.9) attrId = "demo-attr-create";
        else attrId = "demo-attr-life";
      } else if (period === "night") {
        if (r < 0.28) attrId = "demo-attr-health";
        else if (r < 0.5) attrId = "demo-attr-leisure";
        else if (r < 0.72) attrId = "demo-attr-study";
        else if (r < 0.88) attrId = "demo-attr-create";
        else attrId = "demo-attr-life";
      } else {
        if (r < 0.22) attrId = "demo-attr-create";
        else if (r < 0.44) attrId = "demo-attr-life";
        else if (r < 0.66) attrId = "demo-attr-health";
        else if (r < 0.84) attrId = "demo-attr-leisure";
        else attrId = "demo-attr-study";
      }

      const tpl = pick(rng, taskPool[attrId]);

      const sr = rng();
      let status: TimeBlockStatus;
      if (period === "morning") {
        if (sr < 0.62) status = "completed";
        else if (sr < 0.86) status = "progressed";
        else if (sr < 0.94) status = "postponed";
        else status = "abandoned";
      } else if (period === "afternoon") {
        if (sr < 0.44) status = "completed";
        else if (sr < 0.74) status = "progressed";
        else if (sr < 0.9) status = "postponed";
        else status = "abandoned";
      } else {
        if (sr < 0.34) status = "completed";
        else if (sr < 0.6) status = "progressed";
        else if (sr < 0.82) status = "postponed";
        else status = "abandoned";
      }

      const effScore =
        status === "completed"
          ? 4 + Math.floor(rng() * 2)
          : status === "progressed"
            ? 3 + Math.floor(rng() * 2)
            : 2 + Math.floor(rng() * 2);
      const menScore =
        status === "completed"
          ? 4 + Math.floor(rng() * 2)
          : status === "abandoned"
            ? 2 + Math.floor(rng() * 2)
            : 3 + Math.floor(rng() * 2);

      timeBlocks.push({
        id: `demo-blk-${seq++}`,
        user_id: LOCAL_USER_ID,
        attribute_id: attrId,
        date: dateKey,
        period,
        main_task: tpl.main,
        sub_task: tpl.sub,
        sub_task_completed: status === "completed" ? true : rng() < 0.45,
        status,
        reason_tag:
          status === "postponed" || status === "abandoned"
            ? pick(rng, reasons)
            : null,
        efficiency_score: effScore,
        mental_score: menScore,
        settled_at: `${dateKey}T23:00:00.000Z`,
        created_at: `${dateKey}T07:30:00.000Z`,
        updated_at: `${dateKey}T23:00:00.000Z`,
      });
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  const todayKey = formatLocalDateKey(now);
  const tomorrowKey = formatLocalDateKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );

  const currentHour = now.getHours();
  const todayAndTomorrow: {
    date: string;
    period: PeriodKey;
    attrId: string;
    main: string;
    sub: string | null;
    status: TimeBlockStatus;
  }[] = [
    {
      date: todayKey,
      period: "morning",
      attrId: "demo-attr-study",
      main: "精读经济学人两篇长文",
      sub: "整理高频结构句型",
      status: currentHour >= 12 ? "completed" : "pending",
    },
    {
      date: todayKey,
      period: "afternoon",
      attrId: "demo-attr-work",
      main: "打磨 TriBlock 视觉与动效",
      sub: "核对可视化时钟与环形饼图",
      status: currentHour >= 18 ? "completed" : "pending",
    },
    {
      date: todayKey,
      period: "night",
      attrId: "demo-attr-health",
      main: "夜跑 6 公里与拉伸",
      sub: null,
      status: "pending",
    },
    {
      date: tomorrowKey,
      period: "morning",
      attrId: "demo-attr-work",
      main: "完成核心接口性能压测",
      sub: "汇总延迟分位指标",
      status: "pending",
    },
    {
      date: tomorrowKey,
      period: "afternoon",
      attrId: "demo-attr-create",
      main: "起草本周极简产品周刊",
      sub: null,
      status: "pending",
    },
  ];

  for (const item of todayAndTomorrow) {
    timeBlocks.push({
      id: `demo-blk-${seq++}`,
      user_id: LOCAL_USER_ID,
      attribute_id: item.attrId,
      date: item.date,
      period: item.period,
      main_task: item.main,
      sub_task: item.sub,
      sub_task_completed: item.status === "completed",
      status: item.status,
      reason_tag: null,
      efficiency_score: item.status === "completed" ? 5 : null,
      mental_score: item.status === "completed" ? 4 : null,
      settled_at: item.status === "completed" ? nowIso : null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  return {
    app: "TriBlock",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: nowIso,
    data: {
      settings: {
        user_id: LOCAL_USER_ID,
        ...DEFAULT_USER_SETTINGS,
        created_at: nowIso,
        updated_at: nowIso,
      },
      attributes,
      timeBlocks,
    },
  };
}

import { beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  analyzeTodayPeriods,
  findMissedPendingBlocks,
  formatLocalDateKey,
  getFourDayWindow,
  getPostponeTargetSlots,
  isBlockPastEndTime,
} from "@/lib/time-utils";
import {
  computeAttributeShares,
  computeDailySamplingTrends,
  computeEnergyRhythm,
  computeUsageStats,
  getAnalyticsWindow,
} from "@/lib/analytics-utils";
import { LocalTriBlockRepository } from "@/lib/storage/local-repository";
import { LOCAL_USER_ID } from "@/lib/storage/types";
import { buildExcelWorkbook } from "@/lib/export-utils";
import { buildRealisticDemoBackup } from "@/lib/demo-seed";
import { buildHandoverNotificationPlan } from "@/lib/notifications";
import {
  CURATED_COLOR_PALETTES,
  DEFAULT_USER_SETTINGS,
  type AttributeItem,
  type TimeBlockItem,
  type UserSettings,
} from "@/types/database";

const BASE_SETTINGS: UserSettings = {
  user_id: LOCAL_USER_ID,
  ...DEFAULT_USER_SETTINGS,
};

function makeLocalDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
) {
  return new Date(year, month - 1, day, hour, minute, second);
}

describe("一、时间引擎与边界时刻测试 (TC-01 ~ TC-06)", () => {
  it("TC-01: 上午开始前间隙 (07:59) 焦点为上午，液位全为 0%", () => {
    const res = analyzeTodayPeriods(
      BASE_SETTINGS,
      makeLocalDate(2026, 12, 8, 7, 59, 0)
    );
    expect(res.isAfterNightEnd).toBe(false);
    expect(res.activePeriod).toBeNull();
    expect(res.defaultFocusPeriod).toBe("morning");
    expect(res.remainingLevelByPeriod).toEqual({
      morning: 0,
      afternoon: 0,
      night: 0,
    });
  });

  it("TC-02: 板块刚开始 (08:00) 满液 100%，中点 (10:00) 精确降到 50%", () => {
    const atStart = analyzeTodayPeriods(
      BASE_SETTINGS,
      makeLocalDate(2026, 12, 8, 8, 0, 0)
    );
    expect(atStart.activePeriod).toBe("morning");
    expect(atStart.defaultFocusPeriod).toBe("morning");
    expect(atStart.remainingLevelByPeriod.morning).toBeCloseTo(100, 3);

    const atMid = analyzeTodayPeriods(
      BASE_SETTINGS,
      makeLocalDate(2026, 12, 8, 10, 0, 0)
    );
    expect(atMid.activePeriod).toBe("morning");
    expect(atMid.remainingLevelByPeriod.morning).toBeCloseTo(50, 3);
    expect(atMid.remainingLevelByPeriod.afternoon).toBe(0);
    expect(atMid.remainingLevelByPeriod.night).toBe(0);
  });

  it("TC-03: 午休 (12:00 / 13:30) 与傍晚间隙 (18:30) 自动指向下一时段且液位为 0", () => {
    for (const dt of [
      makeLocalDate(2026, 12, 8, 12, 0),
      makeLocalDate(2026, 12, 8, 13, 30),
    ]) {
      const r = analyzeTodayPeriods(BASE_SETTINGS, dt);
      expect(r.activePeriod).toBeNull();
      expect(r.defaultFocusPeriod).toBe("afternoon");
      expect(r.remainingLevelByPeriod).toEqual({
        morning: 0,
        afternoon: 0,
        night: 0,
      });
    }

    const eve = analyzeTodayPeriods(
      BASE_SETTINGS,
      makeLocalDate(2026, 12, 8, 18, 30)
    );
    expect(eve.activePeriod).toBeNull();
    expect(eve.defaultFocusPeriod).toBe("night");
  });

  it("TC-04: 夜晚结束后 (23:00 / 23:55) 自动转为均匀三等分 (defaultFocusPeriod = null)", () => {
    for (const dt of [
      makeLocalDate(2026, 12, 8, 23, 0),
      makeLocalDate(2026, 12, 8, 23, 55),
    ]) {
      const r = analyzeTodayPeriods(BASE_SETTINGS, dt);
      expect(r.isAfterNightEnd).toBe(true);
      expect(r.activePeriod).toBeNull();
      expect(r.defaultFocusPeriod).toBeNull();
    }
  });

  it("TC-05: 跨零点 (23:59 -> 次日 00:01) 4 日窗口准确顺移且无时区错位", () => {
    const beforeMidnight = getFourDayWindow(
      makeLocalDate(2026, 12, 8, 23, 59, 59)
    );
    expect(beforeMidnight.map((d) => d.dateKey)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
    ]);
    expect(beforeMidnight[0].readOnly).toBe(true);
    expect(beforeMidnight[1].readOnly).toBe(false);

    const afterMidnight = getFourDayWindow(
      makeLocalDate(2026, 12, 9, 0, 1, 0)
    );
    expect(afterMidnight.map((d) => d.dateKey)).toEqual([
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
    expect(formatLocalDateKey(makeLocalDate(2026, 1, 1, 0, 5))).toBe(
      "2026-01-01"
    );
  });

  it("TC-06: 极端 5 分钟板块与紧贴时段计算精准", () => {
    const extremeSettings: UserSettings = {
      ...BASE_SETTINGS,
      morning_start: "10:00",
      morning_end: "10:05",
      afternoon_start: "10:05",
      afternoon_end: "14:00",
      night_start: "14:00",
      night_end: "23:55",
    };
    const mid = analyzeTodayPeriods(
      extremeSettings,
      makeLocalDate(2026, 12, 8, 10, 2, 30)
    );
    expect(mid.activePeriod).toBe("morning");
    expect(mid.remainingLevelByPeriod.morning).toBeCloseTo(50, 2);

    const exactBoundary = analyzeTodayPeriods(
      extremeSettings,
      makeLocalDate(2026, 12, 8, 10, 5, 0)
    );
    expect(exactBoundary.activePeriod).toBe("afternoon");
    expect(exactBoundary.remainingLevelByPeriod.afternoon).toBeCloseTo(100, 2);
  });
});

describe("二、漏接检测与顺延槽位状态机 (TC-09, TC-12, TC-13)", () => {
  const now = makeLocalDate(2026, 12, 8, 15, 30); // 今天下午进行中

  const sampleBlocks: TimeBlockItem[] = [
    {
      id: "b-today-morning",
      user_id: LOCAL_USER_ID,
      attribute_id: "a1",
      date: "2026-12-08",
      period: "morning",
      main_task: "今天上午漏接",
      sub_task: null,
      sub_task_completed: false,
      status: "pending",
      reason_tag: null,
      efficiency_score: null,
      mental_score: null,
      settled_at: null,
    },
    {
      id: "b-yest-night",
      user_id: LOCAL_USER_ID,
      attribute_id: "a1",
      date: "2026-12-07",
      period: "night",
      main_task: "昨天夜晚漏接",
      sub_task: null,
      sub_task_completed: false,
      status: "pending",
      reason_tag: null,
      efficiency_score: null,
      mental_score: null,
      settled_at: null,
    },
    {
      id: "b-yest-morning",
      user_id: LOCAL_USER_ID,
      attribute_id: "a1",
      date: "2026-12-07",
      period: "morning",
      main_task: "昨天上午漏接",
      sub_task: null,
      sub_task_completed: false,
      status: "pending",
      reason_tag: null,
      efficiency_score: null,
      mental_score: null,
      settled_at: null,
    },
    {
      id: "b-yest-done",
      user_id: LOCAL_USER_ID,
      attribute_id: "a1",
      date: "2026-12-07",
      period: "afternoon",
      main_task: "昨天下午已完成",
      sub_task: null,
      sub_task_completed: false,
      status: "completed",
      reason_tag: null,
      efficiency_score: 5,
      mental_score: 4,
      settled_at: "2026-12-07T18:00:00Z",
    },
    {
      id: "b-tomorrow-occupied",
      user_id: LOCAL_USER_ID,
      attribute_id: "a2",
      date: "2026-12-09",
      period: "morning",
      main_task: "明天上午占位旧任务",
      sub_task: null,
      sub_task_completed: false,
      status: "pending",
      reason_tag: null,
      efficiency_score: null,
      mental_score: null,
      settled_at: null,
    },
  ];

  it("TC-09: 漏接检测仅筛出昨天+今天已过期 pending，并按时间严格正序排列", () => {
    const missed = findMissedPendingBlocks(sampleBlocks, BASE_SETTINGS, now);
    expect(missed.map((b) => b.id)).toEqual([
      "b-yest-morning",
      "b-yest-night",
      "b-today-morning",
    ]);
  });

  it("TC-12 & TC-13: 顺延候选槽排除已过时段并准确标注已有任务供满员拦截", () => {
    const slots = getPostponeTargetSlots(
      { date: "2026-12-08", period: "afternoon" },
      BASE_SETTINGS,
      now,
      sampleBlocks
    );
    // 今天只剩夜晚；明天 3 个；后天 3 个 -> 共 7 个
    expect(slots).toHaveLength(7);
    expect(slots[0]).toMatchObject({
      dateKey: "2026-12-08",
      dayLabel: "今天",
      period: "night",
      existingBlock: null,
    });
    const tomorrowMorning = slots.find(
      (s) => s.dateKey === "2026-12-09" && s.period === "morning"
    );
    expect(tomorrowMorning?.existingBlock?.main_task).toBe("明天上午占位旧任务");
  });
});

describe("三、本地数据持久化、唯一约束、备份导入导出与防损坏 (TC-15 ~ TC-21)", () => {
  let repo: LocalTriBlockRepository;

  beforeEach(() => {
    window.localStorage.clear();
    repo = new LocalTriBlockRepository();
  });

  it("TC-15: 首次启动自动初始化默认时段与 3 个默认大属性", async () => {
    const settings = await repo.getSettings(LOCAL_USER_ID);
    const attrs = await repo.getAttributes(LOCAL_USER_ID);
    expect(settings.morning_start).toBe("08:00");
    expect(settings.night_end).toBe("23:00");
    expect(settings.enable_rating).toBe(true);
    expect(attrs).toHaveLength(3);
  });

  it("TC-16 & TC-08: 同日同时段唯一约束覆盖更新 + 副任务独立勾选持久化", async () => {
    const attrs = await repo.getAttributes(LOCAL_USER_ID);
    const first = await repo.upsertTimeBlock(LOCAL_USER_ID, {
      date: "2026-12-08",
      period: "morning",
      attribute_id: attrs[0].id,
      main_task: "初版任务",
      sub_task: "副任务 A",
      sub_task_completed: false,
    });
    const updated = await repo.upsertTimeBlock(LOCAL_USER_ID, {
      date: "2026-12-08",
      period: "morning",
      attribute_id: attrs[0].id,
      main_task: "更新后任务",
      sub_task: "副任务 A",
      sub_task_completed: true,
    });
    const all = await repo.getTimeBlocks(LOCAL_USER_ID);
    expect(all).toHaveLength(1);
    expect(updated.id).toBe(first.id);
    expect(all[0].main_task).toBe("更新后任务");
    expect(all[0].sub_task_completed).toBe(true);
  });

  it("TC-17: 删除已关联历史任务的大属性时，历史任务完整保留不丢失", async () => {
    const attrs = await repo.getAttributes(LOCAL_USER_ID);
    const targetAttr = attrs[0];
    await repo.upsertTimeBlock(LOCAL_USER_ID, {
      date: "2026-12-08",
      period: "afternoon",
      attribute_id: targetAttr.id,
      main_task: "关联历史任务",
      sub_task: null,
      status: "completed",
    });

    await repo.deleteAttribute(targetAttr.id);
    const remainingAttrs = await repo.getAttributes(LOCAL_USER_ID);
    const blocks = await repo.getTimeBlocks(LOCAL_USER_ID);

    expect(remainingAttrs.some((a) => a.id === targetAttr.id)).toBe(false);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].main_task).toBe("关联历史任务");
    expect(blocks[0].attribute_id).toBeNull();
  });

  it("TC-18: JSON 备份导出 -> 清空 -> 导入 100% 还原所有字段", async () => {
    await repo.updateSettings(LOCAL_USER_ID, {
      morning_start: "07:30",
      enable_rating: false,
    });
    const customAttr = await repo.createAttribute(LOCAL_USER_ID, {
      name: "深度研究",
      color_key: "#7F9483",
      sort_order: 6,
    });
    await repo.upsertTimeBlock(LOCAL_USER_ID, {
      date: "2026-12-08",
      period: "night",
      attribute_id: customAttr.id,
      main_task: "验证备份恢复",
      sub_task: "检查评分和微标签",
      sub_task_completed: true,
      status: "abandoned",
      reason_tag: "精力耗尽",
      efficiency_score: 2,
      mental_score: 3,
      settled_at: "2026-12-08T23:05:00.000Z",
    });

    const exported = await repo.exportBackup(LOCAL_USER_ID);
    window.localStorage.clear();

    const freshRepo = new LocalTriBlockRepository();
    const summary = await freshRepo.importBackup(LOCAL_USER_ID, exported);
    expect(summary.timeBlocksCount).toBe(1);

    const restoredSettings = await freshRepo.getSettings(LOCAL_USER_ID);
    const restoredAttrs = await freshRepo.getAttributes(LOCAL_USER_ID);
    const restoredBlocks = await freshRepo.getTimeBlocks(LOCAL_USER_ID);

    expect(restoredSettings.morning_start).toBe("07:30");
    expect(restoredSettings.enable_rating).toBe(false);
    expect(
      restoredAttrs.some(
        (a) => a.name === "深度研究" && a.color_key === "#7F9483"
      )
    ).toBe(true);
    expect(restoredBlocks[0]).toMatchObject({
      main_task: "验证备份恢复",
      sub_task: "检查评分和微标签",
      sub_task_completed: true,
      status: "abandoned",
      reason_tag: "精力耗尽",
      efficiency_score: 2,
      mental_score: 3,
    });
  });

  it("TC-19: 兼容导入旧版 v1（含废弃 projects 与 project_id）备份 JSON", async () => {
    const legacyV1 = {
      app: "TriBlock",
      schemaVersion: 1,
      exportedAt: "2026-12-01T10:00:00Z",
      data: {
        settings: BASE_SETTINGS,
        attributes: [
          {
            id: "old-a1",
            user_id: LOCAL_USER_ID,
            name: "旧属性",
            color_key: "chart-3",
            sort_order: 1,
          },
        ],
        projects: [{ id: "old-p1", attribute_id: "old-a1", name: "旧项目" }],
        timeBlocks: [
          {
            id: "old-b1",
            user_id: LOCAL_USER_ID,
            attribute_id: "old-a1",
            project_id: "old-p1",
            date: "2026-12-01",
            period: "morning",
            main_task: "旧版任务",
            sub_task: null,
            sub_task_completed: false,
            status: "completed",
          },
        ],
      },
    };
    const res = await repo.importBackup(LOCAL_USER_ID, legacyV1);
    expect(res).toEqual({ attributesCount: 1, timeBlocksCount: 1 });
    const blks = await repo.getTimeBlocks(LOCAL_USER_ID);
    expect(blks[0].main_task).toBe("旧版任务");
  });

  it("TC-20: 坏文件 / 非法结构导入被拦截，且绝不破坏现有本机数据", async () => {
    const attrs = await repo.getAttributes(LOCAL_USER_ID);
    await repo.upsertTimeBlock(LOCAL_USER_ID, {
      date: "2026-12-08",
      period: "morning",
      attribute_id: attrs[0].id,
      main_task: "重要既有数据",
      sub_task: null,
    });

    await expect(repo.importBackup(LOCAL_USER_ID, null)).rejects.toThrow();
    await expect(repo.importBackup(LOCAL_USER_ID, {})).rejects.toThrow();
    await expect(
      repo.importBackup(LOCAL_USER_ID, { app: "OtherApp", data: {} })
    ).rejects.toThrow();
    await expect(
      repo.importBackup(LOCAL_USER_ID, {
        app: "TriBlock",
        data: { attributes: "not-array", timeBlocks: [] },
      })
    ).rejects.toThrow();

    // 原数据丝毫无损
    const stillThere = await repo.getTimeBlocks(LOCAL_USER_ID);
    expect(stillThere).toHaveLength(1);
    expect(stillThere[0].main_task).toBe("重要既有数据");
  });

  it("TC-21: Excel (.xlsx) 导出工作簿包含正确表名、中文表头与数值", () => {
    const demo = buildRealisticDemoBackup(makeLocalDate(2026, 12, 8, 17, 0));
    const wb = buildExcelWorkbook(demo);

    expect(wb.SheetNames).toEqual(["板块任务明细", "大属性"]);
    const blockRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets["板块任务明细"]
    );
    const attrRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets["大属性"]
    );

    expect(attrRows).toHaveLength(6);
    expect(blockRows.length).toBeGreaterThan(100);
    expect(blockRows[0]).toHaveProperty("日期");
    expect(blockRows[0]).toHaveProperty("星期");
    expect(blockRows[0]).toHaveProperty("时段");
    expect(blockRows[0]).toHaveProperty("大属性");
    expect(blockRows[0]).toHaveProperty("主任务");
    expect(blockRows[0]).toHaveProperty("状态");
    expect(blockRows[0]).toHaveProperty("效率分(1-5)");
    expect(blockRows[0]).toHaveProperty("心理分(1-5)");
  });
});

describe("四、长期洞察统计口径手算核对 (TC-22 ~ TC-25)", () => {
  const attrs: AttributeItem[] = [
    { id: "a1", user_id: LOCAL_USER_ID, name: "工作", color_key: "chart-1", sort_order: 1 },
    { id: "a2", user_id: LOCAL_USER_ID, name: "学习", color_key: "chart-2", sort_order: 2 },
  ];

  it("TC-22: 零数据空态时，精力节律全为 null 且环形饼图总投入为 0", () => {
    const rhythm = computeEnergyRhythm([]);
    expect(rhythm.every((r) => r.rate === null && r.plannedCount === 0)).toBe(
      true
    );
    const shares = computeAttributeShares([], attrs);
    expect(shares.totalInvested).toBe(0);
    expect(shares.items).toEqual([]);
  });

  it("TC-23 & TC-24: 精力节律公式与环形饼图排除顺延/放弃精准核对", () => {
    const mk = (
      id: string,
      period: TimeBlockItem["period"],
      attrId: string,
      status: TimeBlockItem["status"]
    ): TimeBlockItem => ({
      id,
      user_id: LOCAL_USER_ID,
      attribute_id: attrId,
      date: "2026-12-05",
      period,
      main_task: id,
      sub_task: null,
      sub_task_completed: false,
      status,
      reason_tag: null,
      efficiency_score: null,
      mental_score: null,
      settled_at: null,
    });

    const blocks: TimeBlockItem[] = [
      // 上午：2 完成 + 1 推进 + 1 放弃 = 有效 3 / 总 4 = 75%
      mk("1", "morning", "a1", "completed"),
      mk("2", "morning", "a1", "completed"),
      mk("3", "morning", "a2", "progressed"),
      mk("4", "morning", "a2", "abandoned"),
      // 下午：1 完成 + 1 顺延 = 有效 1 / 总 2 = 50%
      mk("5", "afternoon", "a1", "completed"),
      mk("6", "afternoon", "a2", "postponed"),
      // 夜晚：0 条
    ];

    const rhythm = computeEnergyRhythm(blocks);
    expect(rhythm[0]).toMatchObject({
      period: "morning",
      effectiveCount: 3,
      plannedCount: 4,
      rate: 75,
    });
    expect(rhythm[1]).toMatchObject({
      period: "afternoon",
      effectiveCount: 1,
      plannedCount: 2,
      rate: 50,
    });
    expect(rhythm[2]).toMatchObject({
      period: "night",
      effectiveCount: 0,
      plannedCount: 0,
      rate: null,
    });

    // 环形饼图：排除 1 条放弃(#4) 和 1 条顺延(#6) -> 总投入 4 块（a1: 3 块 75%, a2: 1 块 25%）
    const shares = computeAttributeShares(blocks, attrs);
    expect(shares.totalInvested).toBe(4);
    expect(shares.items[0]).toMatchObject({
      attributeId: "a1",
      count: 3,
      percent: 75,
    });
    expect(shares.items[1]).toMatchObject({
      attributeId: "a2",
      count: 1,
      percent: 25,
    });
  });

  it("TC-25: 平年二月(28天)、闰年二月(29天)、小月(30天)、大月(31天)与按季窗口准确", () => {
    const feb2026 = getAnalyticsWindow("month", 2026, 1);
    expect(feb2026.months[0].days).toHaveLength(28);
    expect(feb2026.startDate).toBe("2026-02-01");
    expect(feb2026.endDate).toBe("2026-02-28");

    const feb2028 = getAnalyticsWindow("month", 2028, 1);
    expect(feb2028.months[0].days).toHaveLength(29);
    expect(feb2028.endDate).toBe("2028-02-29");

    const apr2026 = getAnalyticsWindow("month", 2026, 3);
    expect(apr2026.months[0].days).toHaveLength(30);

    const q4 = getAnalyticsWindow("quarter", 2026, 11);
    expect(q4.title).toBe("2026 Q4");
    expect(q4.months).toHaveLength(3);
    expect(q4.startDate).toBe("2026-10-01");
    expect(q4.endDate).toBe("2026-12-31");
  });
});

describe("五、本地通知调度引擎测试 (Stage 6)", () => {
  it("仅调度今天与明天未来的 pending 板块，且 ID 确定唯一不重复", () => {
    const now = makeLocalDate(2026, 12, 8, 15, 0, 0); // 今天下午 15:00
    const mkBlock = (
      id: string,
      date: string,
      period: TimeBlockItem["period"],
      status: TimeBlockItem["status"],
      main_task: string
    ): TimeBlockItem => ({
      id,
      user_id: LOCAL_USER_ID,
      attribute_id: "a1",
      date,
      period,
      main_task,
      sub_task: null,
      sub_task_completed: false,
      status,
      reason_tag: null,
      efficiency_score: null,
      mental_score: null,
      settled_at: null,
    });

    const blocks: TimeBlockItem[] = [
      mkBlock("1", "2026-12-08", "morning", "pending", "已过期的上午"),
      mkBlock("2", "2026-12-08", "afternoon", "pending", "进行中的下午"),
      mkBlock("3", "2026-12-08", "night", "completed", "提前完成的夜晚"),
      mkBlock("4", "2026-12-09", "morning", "pending", "明天上午"),
      mkBlock("5", "2026-12-10", "morning", "pending", "后天上午不提前调度"),
    ];

    const plan = buildHandoverNotificationPlan(BASE_SETTINGS, blocks, now);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({
      dateKey: "2026-12-08",
      period: "afternoon",
      title: "TriBlock · 下午板块已结束",
    });
    expect(plan[0].at.getHours()).toBe(18);
    expect(plan[0].at.getMinutes()).toBe(0);

    expect(plan[1]).toMatchObject({
      dateKey: "2026-12-09",
      period: "morning",
      title: "TriBlock · 上午板块已结束",
    });
    expect(plan[1].at.getHours()).toBe(12);
    expect(plan[0].id).not.toBe(plan[1].id);
  });

  it("TC-21: 顶部设置页统计正确汇总时段个数与去重使用天数", () => {
    const sampleBlocks: TimeBlockItem[] = [
      {
        id: "b1",
        user_id: LOCAL_USER_ID,
        attribute_id: "a1",
        date: "2026-12-08",
        period: "morning",
        main_task: "任务 1",
        sub_task: null,
        sub_task_completed: false,
        status: "completed",
        reason_tag: null,
        efficiency_score: null,
        mental_score: null,
        settled_at: null,
      },
      {
        id: "b2",
        user_id: LOCAL_USER_ID,
        attribute_id: "a1",
        date: "2026-12-08",
        period: "afternoon",
        main_task: "任务 2",
        sub_task: null,
        sub_task_completed: false,
        status: "progressed",
        reason_tag: null,
        efficiency_score: null,
        mental_score: null,
        settled_at: null,
      },
      {
        id: "b3",
        user_id: LOCAL_USER_ID,
        attribute_id: "a2",
        date: "2026-12-09",
        period: "night",
        main_task: "任务 3",
        sub_task: null,
        sub_task_completed: false,
        status: "pending",
        reason_tag: null,
        efficiency_score: null,
        mental_score: null,
        settled_at: null,
      },
    ];

    expect(computeUsageStats([])).toEqual({ totalBlocks: 0, activeDays: 0 });
    expect(computeUsageStats(sampleBlocks)).toEqual({
      totalBlocks: 3,
      activeDays: 2,
    });
  });

  it("TC-22: 经典色系扩充至 8 组且每组至少 6 色", () => {
    expect(CURATED_COLOR_PALETTES.length).toBe(8);
    for (const p of CURATED_COLOR_PALETTES) {
      expect(p.colors.length).toBeGreaterThanOrEqual(6);
    }
  });

  it("TC-23: 状态采样按天均值聚合效率分与心理分", () => {
    const win = getAnalyticsWindow("month", 2026, 11);
    const blocks: TimeBlockItem[] = [
      {
        id: "s1",
        user_id: LOCAL_USER_ID,
        attribute_id: "a1",
        date: "2026-12-08",
        period: "morning",
        main_task: "上午",
        sub_task: null,
        sub_task_completed: false,
        status: "completed",
        reason_tag: null,
        efficiency_score: 5,
        mental_score: 4,
        settled_at: null,
      },
      {
        id: "s2",
        user_id: LOCAL_USER_ID,
        attribute_id: "a1",
        date: "2026-12-08",
        period: "afternoon",
        main_task: "下午",
        sub_task: null,
        sub_task_completed: false,
        status: "progressed",
        reason_tag: null,
        efficiency_score: 3,
        mental_score: 2,
        settled_at: null,
      },
      {
        id: "s3",
        user_id: LOCAL_USER_ID,
        attribute_id: "a1",
        date: "2026-12-10",
        period: "morning",
        main_task: "两天后",
        sub_task: null,
        sub_task_completed: false,
        status: "completed",
        reason_tag: null,
        efficiency_score: 4,
        mental_score: 5,
        settled_at: null,
      },
    ];

    const summary = computeDailySamplingTrends(blocks, win);
    expect(summary.points).toHaveLength(2);
    expect(summary.points[0]).toMatchObject({
      dateKey: "2026-12-08",
      efficiencyAvg: 4,
      mentalAvg: 3,
    });
    expect(summary.points[1]).toMatchObject({
      dateKey: "2026-12-10",
      efficiencyAvg: 4,
      mentalAvg: 5,
    });
    expect(summary.overallEfficiencyAvg).toBe(4);
    expect(summary.overallMentalAvg).toBe(3.7);
    expect(summary.recent7DayEfficiencyAvg).toBe(4);
    expect(summary.recent7DayMentalAvg).toBe(3.7);
  });

  it("TC-24: 结算时间开关控制跟随结束时间或独立触发时间", () => {
    const customSettings: UserSettings = {
      ...BASE_SETTINGS,
      settle_follow_period_end: false,
      morning_end: "12:00",
      morning_settle_time: "11:45",
      afternoon_end: "18:00",
      afternoon_settle_time: "18:20",
    };

    const at1150 = makeLocalDate(2026, 12, 8, 11, 50);
    // 关闭跟随：11:50 已过 11:45 自定义结算时间
    expect(
      isBlockPastEndTime(
        { date: "2026-12-08", period: "morning" },
        customSettings,
        at1150
      )
    ).toBe(true);

    // 开启跟随：11:50 尚未到 12:00 时段结束时间
    expect(
      isBlockPastEndTime(
        { date: "2026-12-08", period: "morning" },
        { ...customSettings, settle_follow_period_end: true },
        at1150
      )
    ).toBe(false);

    const blocks: TimeBlockItem[] = [
      {
        id: "n1",
        user_id: LOCAL_USER_ID,
        attribute_id: "a1",
        date: "2026-12-08",
        period: "afternoon",
        main_task: "自定义结算时间测试",
        sub_task: null,
        sub_task_completed: false,
        status: "pending",
        reason_tag: null,
        efficiency_score: null,
        mental_score: null,
        settled_at: null,
      },
    ];

    const plan = buildHandoverNotificationPlan(customSettings, blocks, at1150);
    expect(plan).toHaveLength(1);
    expect(plan[0].at.getHours()).toBe(18);
    expect(plan[0].at.getMinutes()).toBe(20);
  });
});

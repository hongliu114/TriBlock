import * as XLSX from "xlsx";
import { Capacitor } from "@capacitor/core";
import { saveFileToAndroidDevice } from "@/lib/native-bridge";
import type { TriBlockBackupPayload } from "@/lib/data-service";
import type { PeriodKey, TimeBlockStatus } from "@/types/database";

const PERIOD_LABELS: Record<PeriodKey, string> = {
  morning: "上午",
  afternoon: "下午",
  night: "夜晚",
};

const STATUS_LABELS: Record<TimeBlockStatus, string> = {
  pending: "待结算",
  completed: "已完成",
  progressed: "已推进",
  postponed: "已顺延",
  abandoned: "已放弃",
};

const WEEKDAY_LABELS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getWeekdayLabel(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return WEEKDAY_LABELS[dt.getDay()] ?? "";
}

function periodOrder(period: PeriodKey): number {
  if (period === "morning") return 1;
  if (period === "afternoon") return 2;
  return 3;
}

/** 构造 Excel (.xlsx) 工作簿对象（便于导出与自动化测试校验） */
export function buildExcelWorkbook(
  backup: TriBlockBackupPayload
): XLSX.WorkBook {
  const attrMap = new Map(backup.data.attributes.map((a) => [a.id, a]));

  const sortedBlocks = [...backup.data.timeBlocks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return periodOrder(a.period) - periodOrder(b.period);
  });

  const blockRows = sortedBlocks.map((b) => {
    const attr = b.attribute_id ? attrMap.get(b.attribute_id) : undefined;
    return {
      日期: b.date,
      星期: getWeekdayLabel(b.date),
      时段: PERIOD_LABELS[b.period] ?? b.period,
      大属性: attr?.name ?? "",
      主任务: b.main_task,
      副任务: b.sub_task ?? "",
      副任务完成: b.sub_task ? (b.sub_task_completed ? "是" : "否") : "",
      状态: STATUS_LABELS[b.status] ?? b.status,
      原因标签: b.reason_tag ?? "",
      "效率分(1-5)": b.efficiency_score ?? "",
      "心理分(1-5)": b.mental_score ?? "",
      结算时间: b.settled_at
        ? new Date(b.settled_at).toLocaleString("zh-CN", { hour12: false })
        : "",
    };
  });

  const blockSheet =
    blockRows.length > 0
      ? XLSX.utils.json_to_sheet(blockRows)
      : XLSX.utils.aoa_to_sheet([
          [
            "日期",
            "星期",
            "时段",
            "大属性",
            "主任务",
            "副任务",
            "副任务完成",
            "状态",
            "原因标签",
            "效率分(1-5)",
            "心理分(1-5)",
            "结算时间",
          ],
        ]);

  blockSheet["!cols"] = [
    { wch: 12 },
    { wch: 6 },
    { wch: 6 },
    { wch: 10 },
    { wch: 28 },
    { wch: 22 },
    { wch: 10 },
    { wch: 8 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 20 },
  ];

  const attrRows = backup.data.attributes.map((attr) => ({
    大属性: attr.name,
    配色标识: attr.color_key,
  }));

  const attrSheet =
    attrRows.length > 0
      ? XLSX.utils.json_to_sheet(attrRows)
      : XLSX.utils.aoa_to_sheet([["大属性", "配色标识"]]);

  attrSheet["!cols"] = [{ wch: 14 }, { wch: 12 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, blockSheet, "板块任务明细");
  XLSX.utils.book_append_sheet(wb, attrSheet, "大属性");

  return wb;
}

/** 导出完整 JSON 备份（手机端打开系统保存位置选择器，电脑端直接下载） */
export async function downloadJsonBackup(
  backup: TriBlockBackupPayload
): Promise<boolean> {
  const fileName = `triblock-backup-${getTodayDateString()}.json`;
  const jsonText = JSON.stringify(backup, null, 2);

  if (Capacitor.isNativePlatform()) {
    return saveFileToAndroidDevice({
      fileName,
      mimeType: "application/json",
      data: jsonText,
      isBase64: false,
    });
  }

  const blob = new Blob([jsonText], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

/** 导出 Excel (.xlsx) 供数据分析使用（手机端打开系统保存位置选择器，电脑端直接下载） */
export async function downloadExcelAnalytics(
  backup: TriBlockBackupPayload
): Promise<boolean> {
  const fileName = `triblock-data-${getTodayDateString()}.xlsx`;
  const wb = buildExcelWorkbook(backup);

  if (Capacitor.isNativePlatform()) {
    const base64 = XLSX.write(wb, {
      bookType: "xlsx",
      type: "base64",
    }) as string;
    return saveFileToAndroidDevice({
      fileName,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      data: base64,
      isBase64: true,
    });
  }

  XLSX.writeFile(wb, fileName);
  return true;
}

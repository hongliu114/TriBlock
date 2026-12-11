import type {
  AttributeItem,
  ChartColorKey,
  PeriodKey,
  TimeBlockItem,
  UserSettings,
} from "@/types/database";

export const LOCAL_USER_ID = "local-user";
export const BACKUP_SCHEMA_VERSION = 2;

export interface TriBlockBackupPayload {
  app: "TriBlock";
  schemaVersion: number;
  exportedAt: string;
  data: {
    settings: UserSettings;
    attributes: AttributeItem[];
    timeBlocks: TimeBlockItem[];
  };
}

export interface UpsertTimeBlockInput {
  date: string;
  period: PeriodKey;
  attribute_id: string | null;
  main_task: string;
  sub_task: string | null;
  sub_task_completed?: boolean;
  status?: TimeBlockItem["status"];
  reason_tag?: string | null;
  efficiency_score?: number | null;
  mental_score?: number | null;
  settled_at?: string | null;
}

/**
 * 统一数据仓库接口（为后续多端云同步预留）：
 * 当前默认使用 LocalStorage 实现；
 * 未来接入云端同步时，只需实现本接口即可无缝切换。
 */
export interface TriBlockRepository {
  readonly mode: "local" | "cloud";

  ensureBootstrap(userId: string): Promise<void>;

  getSettings(userId: string): Promise<UserSettings>;
  updateSettings(
    userId: string,
    patch: Partial<Omit<UserSettings, "user_id" | "created_at" | "updated_at">>
  ): Promise<UserSettings>;

  getAttributes(userId: string): Promise<AttributeItem[]>;
  createAttribute(
    userId: string,
    payload: { name: string; color_key: ChartColorKey; sort_order: number }
  ): Promise<AttributeItem>;
  updateAttribute(
    id: string,
    payload: { name?: string; color_key?: ChartColorKey; sort_order?: number }
  ): Promise<AttributeItem>;
  deleteAttribute(id: string): Promise<void>;

  getTimeBlocks(
    userId: string,
    range?: { startDate?: string; endDate?: string }
  ): Promise<TimeBlockItem[]>;
  upsertTimeBlock(
    userId: string,
    input: UpsertTimeBlockInput
  ): Promise<TimeBlockItem>;
  deleteTimeBlock(id: string): Promise<void>;

  exportBackup(userId: string): Promise<TriBlockBackupPayload>;
  importBackup(userId: string, payload: unknown): Promise<{
    attributesCount: number;
    timeBlocksCount: number;
  }>;
}

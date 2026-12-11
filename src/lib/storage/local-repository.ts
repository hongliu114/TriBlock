import {
  DEFAULT_ATTRIBUTES,
  DEFAULT_USER_SETTINGS,
  isValidColorKey,
  type AttributeItem,
  type ChartColorKey,
  type TimeBlockItem,
  type UserSettings,
} from "@/types/database";
import {
  BACKUP_SCHEMA_VERSION,
  type TriBlockBackupPayload,
  type TriBlockRepository,
  type UpsertTimeBlockInput,
} from "@/lib/storage/types";

const STORAGE_KEY = "triblock_local_store_v1";

interface LocalStoreData {
  settings: UserSettings | null;
  attributes: AttributeItem[];
  timeBlocks: TimeBlockItem[];
  initialized: boolean;
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readStore(): LocalStoreData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        settings: null,
        attributes: [],
        timeBlocks: [],
        initialized: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      settings: parsed.settings ?? null,
      attributes: Array.isArray(parsed.attributes) ? parsed.attributes : [],
      timeBlocks: Array.isArray(parsed.timeBlocks) ? parsed.timeBlocks : [],
      initialized: Boolean(parsed.initialized),
    };
  } catch {
    return {
      settings: null,
      attributes: [],
      timeBlocks: [],
      initialized: false,
    };
  }
}

function writeStore(data: LocalStoreData): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export class LocalTriBlockRepository implements TriBlockRepository {
  readonly mode = "local" as const;

  async ensureBootstrap(userId: string): Promise<void> {
    const store = readStore();
    const now = new Date().toISOString();
    let dirty = false;

    if (!store.settings) {
      store.settings = {
        user_id: userId,
        ...DEFAULT_USER_SETTINGS,
        created_at: now,
        updated_at: now,
      };
      dirty = true;
    }

    if (!store.initialized && store.attributes.length === 0) {
      store.attributes = DEFAULT_ATTRIBUTES.map((item) => ({
        id: generateId(),
        user_id: userId,
        name: item.name,
        color_key: item.color_key,
        sort_order: item.sort_order,
        created_at: now,
        updated_at: now,
      }));
      store.initialized = true;
      dirty = true;
    } else if (!store.initialized) {
      store.initialized = true;
      dirty = true;
    }

    if (dirty) {
      writeStore(store);
    }
  }

  async getSettings(userId: string): Promise<UserSettings> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    return (
      store.settings ?? {
        user_id: userId,
        ...DEFAULT_USER_SETTINGS,
      }
    );
  }

  async updateSettings(
    userId: string,
    patch: Partial<Omit<UserSettings, "user_id" | "created_at" | "updated_at">>
  ): Promise<UserSettings> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    const now = new Date().toISOString();
    const next: UserSettings = {
      ...(store.settings ?? {
        user_id: userId,
        ...DEFAULT_USER_SETTINGS,
        created_at: now,
      }),
      ...patch,
      user_id: userId,
      updated_at: now,
    };
    store.settings = next;
    writeStore(store);
    return next;
  }

  async getAttributes(userId: string): Promise<AttributeItem[]> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    return [...store.attributes].sort((a, b) => {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return (a.created_at ?? "").localeCompare(b.created_at ?? "");
    });
  }

  async createAttribute(
    userId: string,
    payload: { name: string; color_key: ChartColorKey; sort_order: number }
  ): Promise<AttributeItem> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    const now = new Date().toISOString();
    const created: AttributeItem = {
      id: generateId(),
      user_id: userId,
      name: payload.name.trim(),
      color_key: payload.color_key,
      sort_order: payload.sort_order,
      created_at: now,
      updated_at: now,
    };
    store.attributes.push(created);
    writeStore(store);
    return created;
  }

  async updateAttribute(
    id: string,
    payload: { name?: string; color_key?: ChartColorKey; sort_order?: number }
  ): Promise<AttributeItem> {
    const store = readStore();
    const idx = store.attributes.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error("未找到对应的大属性。");

    const updated: AttributeItem = {
      ...store.attributes[idx],
      ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
      ...(payload.color_key !== undefined
        ? { color_key: payload.color_key }
        : {}),
      ...(payload.sort_order !== undefined
        ? { sort_order: payload.sort_order }
        : {}),
      updated_at: new Date().toISOString(),
    };
    store.attributes[idx] = updated;
    writeStore(store);
    return updated;
  }

  async deleteAttribute(id: string): Promise<void> {
    const store = readStore();
    store.attributes = store.attributes.filter((a) => a.id !== id);
    store.timeBlocks = store.timeBlocks.map((b) =>
      b.attribute_id === id ? { ...b, attribute_id: null } : b
    );
    writeStore(store);
  }

  async getTimeBlocks(
    userId: string,
    range?: { startDate?: string; endDate?: string }
  ): Promise<TimeBlockItem[]> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    return store.timeBlocks.filter((b) => {
      if (range?.startDate && b.date < range.startDate) return false;
      if (range?.endDate && b.date > range.endDate) return false;
      return true;
    });
  }

  async upsertTimeBlock(
    userId: string,
    input: UpsertTimeBlockInput
  ): Promise<TimeBlockItem> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    const now = new Date().toISOString();

    const idx = store.timeBlocks.findIndex(
      (b) => b.date === input.date && b.period === input.period
    );

    if (idx !== -1) {
      const existing = store.timeBlocks[idx];
      const updated: TimeBlockItem = {
        ...existing,
        attribute_id: input.attribute_id,
        main_task: input.main_task.trim(),
        sub_task: input.sub_task?.trim() ? input.sub_task.trim() : null,
        sub_task_completed:
          input.sub_task_completed ?? existing.sub_task_completed,
        status: input.status ?? existing.status,
        reason_tag:
          input.reason_tag !== undefined ? input.reason_tag : existing.reason_tag,
        efficiency_score:
          input.efficiency_score !== undefined
            ? input.efficiency_score
            : existing.efficiency_score,
        mental_score:
          input.mental_score !== undefined
            ? input.mental_score
            : existing.mental_score,
        settled_at:
          input.settled_at !== undefined ? input.settled_at : existing.settled_at,
        updated_at: now,
      };
      store.timeBlocks[idx] = updated;
      writeStore(store);
      return updated;
    }

    const created: TimeBlockItem = {
      id: generateId(),
      user_id: userId,
      attribute_id: input.attribute_id,
      date: input.date,
      period: input.period,
      main_task: input.main_task.trim(),
      sub_task: input.sub_task?.trim() ? input.sub_task.trim() : null,
      sub_task_completed: input.sub_task_completed ?? false,
      status: input.status ?? "pending",
      reason_tag: input.reason_tag ?? null,
      efficiency_score: input.efficiency_score ?? null,
      mental_score: input.mental_score ?? null,
      settled_at: input.settled_at ?? null,
      created_at: now,
      updated_at: now,
    };
    store.timeBlocks.push(created);
    writeStore(store);
    return created;
  }

  async deleteTimeBlock(id: string): Promise<void> {
    const store = readStore();
    store.timeBlocks = store.timeBlocks.filter((b) => b.id !== id);
    writeStore(store);
  }

  async exportBackup(userId: string): Promise<TriBlockBackupPayload> {
    await this.ensureBootstrap(userId);
    const store = readStore();
    return {
      app: "TriBlock",
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        settings: store.settings ?? {
          user_id: userId,
          ...DEFAULT_USER_SETTINGS,
        },
        attributes: store.attributes,
        timeBlocks: store.timeBlocks,
      },
    };
  }

  async importBackup(
    userId: string,
    payload: unknown
  ): Promise<{
    attributesCount: number;
    timeBlocksCount: number;
  }> {
    if (!payload || typeof payload !== "object") {
      throw new Error("无效的备份文件。");
    }

    const obj = payload as Partial<TriBlockBackupPayload>;
    if (obj.app !== "TriBlock" || !obj.data || typeof obj.data !== "object") {
      throw new Error("无效的 TriBlock 备份文件。");
    }

    const { settings, attributes, timeBlocks } = obj.data;

    if (!Array.isArray(attributes) || !Array.isArray(timeBlocks)) {
      throw new Error("备份文件结构不完整。");
    }

    const now = new Date().toISOString();

    const cleanSettings: UserSettings = {
      user_id: userId,
      morning_start: settings?.morning_start || DEFAULT_USER_SETTINGS.morning_start,
      morning_end: settings?.morning_end || DEFAULT_USER_SETTINGS.morning_end,
      afternoon_start:
        settings?.afternoon_start || DEFAULT_USER_SETTINGS.afternoon_start,
      afternoon_end:
        settings?.afternoon_end || DEFAULT_USER_SETTINGS.afternoon_end,
      night_start: settings?.night_start || DEFAULT_USER_SETTINGS.night_start,
      night_end: settings?.night_end || DEFAULT_USER_SETTINGS.night_end,
      settle_follow_period_end:
        typeof settings?.settle_follow_period_end === "boolean"
          ? settings.settle_follow_period_end
          : true,
      morning_settle_time:
        settings?.morning_settle_time ||
        settings?.morning_end ||
        DEFAULT_USER_SETTINGS.morning_end,
      afternoon_settle_time:
        settings?.afternoon_settle_time ||
        settings?.afternoon_end ||
        DEFAULT_USER_SETTINGS.afternoon_end,
      night_settle_time:
        settings?.night_settle_time ||
        settings?.night_end ||
        DEFAULT_USER_SETTINGS.night_end,
      enable_rating:
        typeof settings?.enable_rating === "boolean"
          ? settings.enable_rating
          : DEFAULT_USER_SETTINGS.enable_rating,
      created_at: settings?.created_at || now,
      updated_at: now,
    };

    const cleanAttributes: AttributeItem[] = attributes.map((a, index) => ({
      id: String(a.id || generateId()),
      user_id: userId,
      name: String(a.name || "未命名属性").trim(),
      color_key: isValidColorKey(a.color_key) ? a.color_key : "chart-1",
      sort_order: Number.isFinite(a.sort_order) ? a.sort_order : index + 1,
      created_at: a.created_at || now,
      updated_at: a.updated_at || now,
    }));

    const cleanTimeBlocks: TimeBlockItem[] = timeBlocks.map((b) => ({
      id: String(b.id || generateId()),
      user_id: userId,
      attribute_id: b.attribute_id ? String(b.attribute_id) : null,
      date: String(b.date || ""),
      period:
        b.period === "morning" || b.period === "afternoon" || b.period === "night"
          ? b.period
          : "morning",
      main_task: String(b.main_task || ""),
      sub_task: b.sub_task ? String(b.sub_task) : null,
      sub_task_completed: Boolean(b.sub_task_completed),
      status: b.status || "pending",
      reason_tag: b.reason_tag ?? null,
      efficiency_score: b.efficiency_score ?? null,
      mental_score: b.mental_score ?? null,
      settled_at: b.settled_at ?? null,
      created_at: b.created_at || now,
      updated_at: b.updated_at || now,
    }));

    writeStore({
      settings: cleanSettings,
      attributes: cleanAttributes,
      timeBlocks: cleanTimeBlocks,
      initialized: true,
    });

    return {
      attributesCount: cleanAttributes.length,
      timeBlocksCount: cleanTimeBlocks.length,
    };
  }
}

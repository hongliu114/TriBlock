import type {
  AttributeItem,
  ChartColorKey,
  TimeBlockItem,
  UserSettings,
} from "@/types/database";
import { LocalTriBlockRepository } from "@/lib/storage/local-repository";
import {
  LOCAL_USER_ID,
  type TriBlockBackupPayload,
  type TriBlockRepository,
  type UpsertTimeBlockInput,
} from "@/lib/storage/types";
import { buildRealisticDemoBackup } from "@/lib/demo-seed";

let activeRepository: TriBlockRepository = new LocalTriBlockRepository();

/** 预留接口：未来接入云端多端同步时，可在此替换数据仓库实现 */
export function setDataRepository(repo: TriBlockRepository) {
  activeRepository = repo;
}

export function getDataRepository(): TriBlockRepository {
  return activeRepository;
}

export { LOCAL_USER_ID };
export type { TriBlockBackupPayload, UpsertTimeBlockInput };

export function ensureUserBootstrap(userId = LOCAL_USER_ID): Promise<void> {
  return activeRepository.ensureBootstrap(userId);
}

export function fetchUserSettings(userId = LOCAL_USER_ID): Promise<UserSettings> {
  return activeRepository.getSettings(userId);
}

export function updateUserSettings(
  userId: string,
  patch: Partial<Omit<UserSettings, "user_id" | "created_at" | "updated_at">>
): Promise<UserSettings> {
  return activeRepository.updateSettings(userId, patch);
}

export function fetchAttributes(
  userId = LOCAL_USER_ID
): Promise<AttributeItem[]> {
  return activeRepository.getAttributes(userId);
}

export function createAttribute(
  userId: string,
  payload: { name: string; color_key: ChartColorKey; sort_order: number }
): Promise<AttributeItem> {
  return activeRepository.createAttribute(userId, payload);
}

export function updateAttribute(
  id: string,
  payload: { name?: string; color_key?: ChartColorKey; sort_order?: number }
): Promise<AttributeItem> {
  return activeRepository.updateAttribute(id, payload);
}

export function deleteAttribute(id: string): Promise<void> {
  return activeRepository.deleteAttribute(id);
}

export function fetchTimeBlocks(
  userId = LOCAL_USER_ID,
  range?: { startDate?: string; endDate?: string }
): Promise<TimeBlockItem[]> {
  return activeRepository.getTimeBlocks(userId, range);
}

export function upsertTimeBlock(
  userId: string,
  input: UpsertTimeBlockInput
): Promise<TimeBlockItem> {
  return activeRepository.upsertTimeBlock(userId, input);
}

export function deleteTimeBlock(id: string): Promise<void> {
  return activeRepository.deleteTimeBlock(id);
}

export function exportBackupData(
  userId = LOCAL_USER_ID
): Promise<TriBlockBackupPayload> {
  return activeRepository.exportBackup(userId);
}

export function importBackupData(
  payload: unknown,
  userId = LOCAL_USER_ID
): Promise<{
  attributesCount: number;
  timeBlocksCount: number;
}> {
  return activeRepository.importBackup(userId, payload);
}

/** 一键载入近 3 个月拟真演示数据 */
export function loadRealisticDemoData(userId = LOCAL_USER_ID) {
  const demo = buildRealisticDemoBackup(new Date());
  return activeRepository.importBackup(userId, demo);
}

/** 清空本机数据并恢复初始默认属性与时段 */
export async function clearAllLocalData(userId = LOCAL_USER_ID): Promise<void> {
  window.localStorage.removeItem("triblock_local_store_v1");
  await activeRepository.ensureBootstrap(userId);
}

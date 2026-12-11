export type PresetChartColorKey =
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "chart-6";

/** 支持内置 6 大主题变量（chart-1 ~ chart-6）或经典色系自定义 HEX 色值（如 #8E9B90） */
export type ChartColorKey = PresetChartColorKey | `#${string}`;

export type PeriodKey = "morning" | "afternoon" | "night";

export type TimeBlockStatus =
  | "pending"
  | "completed"
  | "progressed"
  | "postponed"
  | "abandoned";

export interface UserSettings {
  user_id: string;
  morning_start: string;
  morning_end: string;
  afternoon_start: string;
  afternoon_end: string;
  night_start: string;
  night_end: string;
  /** 是否跟随时段结束时间触发结算（默认 true；关闭后使用下方各自独立的结算时间） */
  settle_follow_period_end?: boolean;
  /** 三个时段各自独立的结算提醒时间（默认跟随对应时段结束时间） */
  morning_settle_time?: string;
  afternoon_settle_time?: string;
  night_settle_time?: string;
  enable_rating: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AttributeItem {
  id: string;
  user_id: string;
  name: string;
  color_key: ChartColorKey;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface TimeBlockItem {
  id: string;
  user_id: string;
  attribute_id: string | null;
  date: string; // YYYY-MM-DD
  period: PeriodKey;
  main_task: string;
  sub_task: string | null;
  sub_task_completed: boolean;
  status: TimeBlockStatus;
  reason_tag: string | null;
  efficiency_score: number | null;
  mental_score: number | null;
  settled_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export const CHART_COLOR_OPTIONS: {
  key: PresetChartColorKey;
  label: string;
  cssVar: string;
}[] = [
  { key: "chart-1", label: "主题色 1", cssVar: "var(--chart-1)" },
  { key: "chart-2", label: "主题色 2", cssVar: "var(--chart-2)" },
  { key: "chart-3", label: "主题色 3", cssVar: "var(--chart-3)" },
  { key: "chart-4", label: "主题色 4", cssVar: "var(--chart-4)" },
  { key: "chart-5", label: "主题色 5", cssVar: "var(--chart-5)" },
  { key: "chart-6", label: "主题色 6", cssVar: "var(--chart-6)" },
];

export interface CuratedColorPalette {
  id: string;
  name: string;
  colors: { hex: `#${string}`; label: string }[];
}

/** 8 组经典美学扩展色系（每组 6 色，涵盖柔雾至高饱和鲜明色系） */
export const CURATED_COLOR_PALETTES: CuratedColorPalette[] = [
  {
    id: "bauhaus",
    name: "包豪斯原色",
    colors: [
      { hex: "#E63946", label: "朱砂红" },
      { hex: "#F77F00", label: "炽烈橙" },
      { hex: "#F4B400", label: "包豪斯黄" },
      { hex: "#06A77D", label: "翡翠绿" },
      { hex: "#1D4ED8", label: "克莱因蓝" },
      { hex: "#7C3AED", label: "电光紫" },
    ],
  },
  {
    id: "tropical",
    name: "热带果昔",
    colors: [
      { hex: "#FF3366", label: "火龙果红" },
      { hex: "#FF7B00", label: "芒果橘" },
      { hex: "#FFC300", label: "柠檬黄" },
      { hex: "#00C896", label: "青柠薄荷" },
      { hex: "#0099FF", label: "晴空蔚蓝" },
      { hex: "#A855F7", label: "浆果紫" },
    ],
  },
  {
    id: "retropop",
    name: "复古波普",
    colors: [
      { hex: "#FF477E", label: "树莓粉" },
      { hex: "#FF8500", label: "落日橘" },
      { hex: "#2EC4B6", label: "泳池蓝绿" },
      { hex: "#00A6FB", label: "天青蓝" },
      { hex: "#6C5CE7", label: "霓虹靛" },
      { hex: "#D946EF", label: "洋红紫" },
    ],
  },
  {
    id: "jewel",
    name: "宝石矿物",
    colors: [
      { hex: "#D90429", label: "红宝石" },
      { hex: "#E07A00", label: "黄水晶" },
      { hex: "#009E60", label: "祖母绿" },
      { hex: "#0077B6", label: "蓝宝石" },
      { hex: "#5A189A", label: "紫水晶" },
      { hex: "#C9184A", label: "碧玺红" },
    ],
  },
  {
    id: "morandi",
    name: "莫兰迪柔雾",
    colors: [
      { hex: "#7F9483", label: "灰豆绿" },
      { hex: "#738899", label: "雾霾蓝" },
      { hex: "#B59490", label: "烟灰粉" },
      { hex: "#C2A67E", label: "燕麦驼" },
      { hex: "#96859B", label: "丁香灰" },
      { hex: "#8B8A7E", label: "暖岩灰" },
    ],
  },
  {
    id: "nippon",
    name: "日本传统色",
    colors: [
      { hex: "#3F6B54", label: "常盘绿" },
      { hex: "#2C5C7F", label: "绀青蓝" },
      { hex: "#C85C48", label: "洗朱红" },
      { hex: "#D19F42", label: "山吹黄" },
      { hex: "#7B6888", label: "藤紫" },
      { hex: "#547E8A", label: "浅葱青" },
    ],
  },
  {
    id: "nordic",
    name: "北欧静谧",
    colors: [
      { hex: "#4C7A67", label: "冷杉绿" },
      { hex: "#4A6FA5", label: "峡湾蓝" },
      { hex: "#C97B63", label: "赤陶橘" },
      { hex: "#B89F5D", label: "麦穗金" },
      { hex: "#6A7A8C", label: "板岩蓝" },
      { hex: "#8D7B6E", label: "桦木褐" },
    ],
  },
  {
    id: "terracotta",
    name: "地中海陶土",
    colors: [
      { hex: "#B85A3A", label: "陶土红" },
      { hex: "#D68C45", label: "日落琥珀" },
      { hex: "#3C7A72", label: "爱琴海青" },
      { hex: "#6D8B58", label: "橄榄叶" },
      { hex: "#4E6482", label: "深海靛" },
      { hex: "#9B6B78", label: "无花果紫" },
    ],
  },
];

export const DEFAULT_USER_SETTINGS: Omit<UserSettings, "user_id"> = {
  morning_start: "08:00",
  morning_end: "12:00",
  afternoon_start: "14:00",
  afternoon_end: "18:00",
  night_start: "20:00",
  night_end: "23:00",
  settle_follow_period_end: true,
  morning_settle_time: "12:00",
  afternoon_settle_time: "18:00",
  night_settle_time: "23:00",
  enable_rating: true,
};

export const DEFAULT_ATTRIBUTES: {
  name: string;
  color_key: PresetChartColorKey;
  sort_order: number;
}[] = [
  { name: "工作", color_key: "chart-1", sort_order: 1 },
  { name: "学习", color_key: "chart-2", sort_order: 2 },
  { name: "生活", color_key: "chart-4", sort_order: 3 },
];

export function isValidColorKey(value: unknown): value is ChartColorKey {
  if (typeof value !== "string") return false;
  if (
    value === "chart-1" ||
    value === "chart-2" ||
    value === "chart-3" ||
    value === "chart-4" ||
    value === "chart-5" ||
    value === "chart-6"
  ) {
    return true;
  }
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function getChartColorVar(key?: ChartColorKey | null): string {
  if (!key) return "var(--chart-1)";
  if (key.startsWith("#")) return key;
  switch (key) {
    case "chart-1":
      return "var(--chart-1)";
    case "chart-2":
      return "var(--chart-2)";
    case "chart-3":
      return "var(--chart-3)";
    case "chart-4":
      return "var(--chart-4)";
    case "chart-5":
      return "var(--chart-5)";
    case "chart-6":
      return "var(--chart-6)";
    default:
      return "var(--chart-1)";
  }
}

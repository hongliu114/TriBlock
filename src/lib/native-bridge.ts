import { Capacitor, registerPlugin } from "@capacitor/core";

interface TriBlockNativePluginInterface {
  setSystemBarStyle(options: {
    color: string;
    darkIcons: boolean;
  }): Promise<void>;
  saveFile(options: {
    fileName: string;
    mimeType: string;
    data: string;
    isBase64?: boolean;
  }): Promise<{ saved: boolean; uri?: string }>;
}

const TriBlockNative =
  registerPlugin<TriBlockNativePluginInterface>("TriBlockNative");

/** 同步安卓状态栏与底部手势条颜色，使其与当前浅/深色底色严格一致 */
export async function syncNativeSystemBars(
  resolvedTheme: "light" | "dark"
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await TriBlockNative.setSystemBarStyle({
      color: resolvedTheme === "dark" ? "#111211" : "#ebebeb",
      darkIcons: resolvedTheme !== "dark",
    });
  } catch {
    // ignore on unsupported platforms
  }
}

/** 调用安卓系统原生文件保存选择器（让用户自由选择本机目录保存） */
export async function saveFileToAndroidDevice(options: {
  fileName: string;
  mimeType: string;
  data: string;
  isBase64?: boolean;
}): Promise<boolean> {
  const res = await TriBlockNative.saveFile(options);
  return Boolean(res?.saved);
}

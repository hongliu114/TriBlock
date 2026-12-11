import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { AppShell } from "@/components/app-shell";
import { SchedulePage } from "@/pages/schedule-page";
import { AnalyticsPage } from "@/pages/analytics-page";
import { SettingsPage } from "@/pages/settings-page";
import { loadRealisticDemoData } from "@/lib/data-service";
import { syncHandoverNotifications } from "@/lib/notifications";

/** 安卓系统返回手势/返回键路由接管：子页面逐级返回，而非直接退出 App */
function NativeBackHandler() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener("backButton", () => {
      if (location.pathname.startsWith("/settings/")) {
        navigate("/settings", { replace: true });
      } else if (location.pathname !== "/") {
        navigate("/", { replace: true });
      } else {
        void CapacitorApp.exitApp();
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [location.pathname, navigate]);

  return null;
}

export default function App() {
  const [ready, setReady] = useState(
    () => !new URLSearchParams(window.location.search).has("demo")
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") === "1") {
      void loadRealisticDemoData().finally(() => {
        params.delete("demo");
        const nextUrl =
          window.location.pathname +
          (params.toString() ? `?${params.toString()}` : "");
        window.history.replaceState(null, "", nextUrl);
        setReady(true);
      });
    } else if (!ready) {
      setReady(true);
    }
  }, [ready]);

  // 原生端启动时初始化高优先级通知渠道并同步今明两天提醒
  useEffect(() => {
    if (!ready) return;
    void syncHandoverNotifications();

    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = LocalNotifications.addListener(
      "localNotificationActionPerformed",
      () => {
        if (window.location.pathname !== "/") {
          window.location.assign("/");
        }
      }
    );

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [ready]);

  if (!ready) return null;

  return (
    <BrowserRouter>
      <NativeBackHandler />
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<SchedulePage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/:section" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

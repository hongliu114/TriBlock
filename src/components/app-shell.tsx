import { NavLink, Outlet, useLocation } from "react-router-dom";
import { BarChart3, CalendarDays, Moon, Settings, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "日程", icon: CalendarDays, end: true },
  { to: "/analytics", label: "洞察", icon: BarChart3, end: false },
  { to: "/settings", label: "设置", icon: Settings, end: false },
];

export function AppShell() {
  const { resolvedTheme, setTheme } = useTheme();
  const location = useLocation();
  const isScheduleRoute = location.pathname === "/";

  return (
    <div
      className={cn(
        "bg-background text-foreground lg:flex",
        isScheduleRoute ? "h-dvh overflow-hidden" : "min-h-dvh"
      )}
    >
      {/* 电脑端极简左侧边栏 */}
      <aside className="hidden lg:flex lg:w-56 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-sidebar-border lg:bg-sidebar lg:px-4 lg:py-7">
        <div>
          <div className="px-3 text-xl font-bold tracking-tight text-sidebar-foreground">
            TriBlock
          </div>

          <nav className="mt-8 flex flex-col gap-1.5" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    )
                  }
                >
                  <Icon className="size-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-sidebar-border pt-4">
          <button
            type="button"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground cursor-pointer"
          >
            <span>{resolvedTheme === "dark" ? "深色" : "浅色"}</span>
            {resolvedTheme === "dark" ? (
              <Moon className="size-4" />
            ) : (
              <Sun className="size-4" />
            )}
          </button>
        </div>
      </aside>

      {/* 主内容画布 */}
      <div
        className={cn(
          "flex flex-1 flex-col min-w-0",
          isScheduleRoute
            ? "h-full overflow-hidden pb-[calc(4.4rem+env(safe-area-inset-bottom))] lg:pb-0"
            : "min-h-dvh pb-20 lg:pb-0"
        )}
      >
        <main
          className={cn(
            "mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-3.5 lg:max-w-6xl lg:px-10 lg:py-6",
            isScheduleRoute && "min-h-0 overflow-hidden"
          )}
        >
          <Outlet />
        </main>
      </div>

      {/* 手机端极简底部导航栏 */}
      <nav
        aria-label="底部导航"
        className="fixed inset-x-0 bottom-0 z-40 bg-card/95 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto grid max-w-md grid-cols-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center justify-center gap-1 py-2 text-xs font-medium transition-colors",
                    isActive
                      ? "text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  )
                }
              >
                <Icon className="size-5" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

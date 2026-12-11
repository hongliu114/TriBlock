import { cn } from "@/lib/utils";

interface LiquidWaveFillProps {
  /** CSS color string, e.g. "var(--chart-1)" */
  color: string;
  /** Remaining liquid level from 100 (full at start) down to 0 (empty at end) */
  level: number;
  /** 紧凑卡片模式下适当收小波浪振幅，避免遮挡标题 */
  compact?: boolean;
  className?: string;
}

const SPARKLE_DOTS = [
  { left: "14%", bottom: "10%", size: "size-1.5", anim: "animate-sparkle-1" },
  { left: "30%", bottom: "18%", size: "size-1", anim: "animate-sparkle-2" },
  { left: "48%", bottom: "8%", size: "size-2", anim: "animate-sparkle-3" },
  { left: "64%", bottom: "22%", size: "size-1", anim: "animate-sparkle-4" },
  { left: "78%", bottom: "12%", size: "size-1.5", anim: "animate-sparkle-5" },
  { left: "24%", bottom: "32%", size: "size-1", anim: "animate-sparkle-6" },
];

/**
 * 扁平化液体曲线水位组件：
 * - 三条波浪曲线均满足严格周期 f(x + 600) === f(x) 且首尾切线连续（C1），循环 0% -> -50% 零跳变；
 * - 每层均为单一完整矢量 SVG 贯通至卡片底部，消除横线接缝；
 * - 下部 2/5（40%）叠加柔和深一阶扁平色带，与上部保持 3:2 比例。
 */
export function LiquidWaveFill({
  color,
  level,
  compact = false,
  className,
}: LiquidWaveFillProps) {
  const clamped = Math.max(0, Math.min(100, level));

  if (clamped <= 0) return null;

  const layer3Fill = `color-mix(in srgb, ${color} 10%, transparent)`;
  const layer2Fill = `color-mix(in srgb, ${color} 12%, transparent)`;
  const layer1Fill = `color-mix(in srgb, ${color} 16%, transparent)`;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className
      )}
    >
      {/* 液体容器：按剩余比例从满液位缓缓下降 */}
      <div
        className="absolute inset-x-0 bottom-0 transition-[height] duration-1000 ease-out"
        style={{ height: `${clamped}%` }}
      >
        {/* 第 3 层（远景）：严格周期 300（两倍整除 600）的无缝循环波 */}
        <div
          className={cn(
            "absolute left-0 bottom-0 w-[200%] animate-wave-drift",
            compact ? "-top-6 lg:-top-9" : "-top-9"
          )}
        >
          <svg
            viewBox="0 0 1200 600"
            preserveAspectRatio="none"
            className="block h-full w-full"
          >
            <path
              d="M0,40 C50,18 100,18 150,40 C200,62 250,62 300,40 C350,18 400,18 450,40 C500,62 550,62 600,40 C650,18 700,18 750,40 C800,62 850,62 900,40 C950,18 1000,18 1050,40 C1100,62 1150,62 1200,40 L1200,600 L0,600 Z"
              style={{ fill: layer3Fill }}
            />
          </svg>
        </div>

        {/* 第 2 层（中景）：严格周期 600 反向对称无缝循环波 */}
        <div
          className={cn(
            "absolute left-0 bottom-0 w-[200%] animate-wave-slower",
            compact ? "-top-5 lg:-top-7" : "-top-7"
          )}
        >
          <svg
            viewBox="0 0 1200 600"
            preserveAspectRatio="none"
            className="block h-full w-full"
          >
            <path
              d="M0,36 C100,64 200,64 300,36 C400,8 500,8 600,36 C700,64 800,64 900,36 C1000,8 1100,8 1200,36 L1200,600 L0,600 Z"
              style={{ fill: layer2Fill }}
            />
          </svg>
        </div>

        {/* 第 1 层（前景主液面）：严格周期 600 对称无缝循环波 + 细微扁平亮边 */}
        <div
          className={cn(
            "absolute left-0 bottom-0 w-[200%] animate-wave-slow",
            compact ? "-top-4 lg:-top-6" : "-top-6"
          )}
        >
          <svg
            viewBox="0 0 1200 600"
            preserveAspectRatio="none"
            className="block h-full w-full"
          >
            <path
              d="M0,34 C100,8 200,8 300,34 C400,60 500,60 600,34 C700,8 800,8 900,34 C1000,60 1100,60 1200,34 L1200,600 L0,600 Z"
              style={{ fill: layer1Fill }}
            />
            <path
              d="M0,34 C100,8 200,8 300,34 C400,60 500,60 600,34 C700,8 800,8 900,34 C1000,60 1100,60 1200,34"
              fill="none"
              strokeWidth="2.8"
              vectorEffect="non-scaling-stroke"
              style={{
                stroke: `color-mix(in srgb, ${color} 46%, transparent)`,
              }}
            />
          </svg>
        </div>

        {/* 下部 2/5 柔和加深扁平分层带（与上部浅色呈 3:2 比例）+ 点状飘动闪光粒子 */}
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="absolute inset-x-0 bottom-0 h-[40%]"
            style={{
              backgroundColor: `color-mix(in srgb, ${color} 9%, transparent)`,
            }}
          />

          {clamped > 10 &&
            SPARKLE_DOTS.map((dot, idx) => (
              <span
                key={idx}
                className={cn("absolute rounded-full", dot.size, dot.anim)}
                style={{
                  left: dot.left,
                  bottom: dot.bottom,
                  backgroundColor:
                    idx % 2 === 0
                      ? "rgba(255, 255, 255, 0.88)"
                      : `color-mix(in srgb, ${color} 22%, #ffffff)`,
                }}
              />
            ))}
        </div>
      </div>
    </div>
  );
}

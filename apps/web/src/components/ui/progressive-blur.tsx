import { cn } from "@/lib/utils";

export interface ProgressiveBlurProps {
  className?: string;
  height?: string;
  position?: "top" | "bottom" | "both";
  fixed?: boolean;
  blurLevels?: number[];
}

const DEFAULT_BLUR_LEVELS = [0.5, 1, 2, 4, 8, 16, 32, 64];

function buildMaskGradient(
  position: "top" | "bottom" | "both",
  index: number,
  total: number
): string {
  if (position === "both") {
    return "linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)";
  }

  const direction = position === "bottom" ? "to bottom" : "to top";
  const step = 100 / total;

  if (index === total - 1) {
    const start = index * step;
    return `linear-gradient(${direction}, rgba(0,0,0,0) ${start}%, rgba(0,0,0,1) 100%)`;
  }

  const start = index * step;
  const mid = (index + 1) * step;
  const end = (index + 2) * step;
  const fade = (index + 3) * step;

  return `linear-gradient(${direction}, rgba(0,0,0,0) ${start}%, rgba(0,0,0,1) ${mid}%, rgba(0,0,0,1) ${end}%, rgba(0,0,0,0) ${fade}%)`;
}

export function ProgressiveBlur({
  className,
  height = "30%",
  position = "bottom",
  fixed = false,
  blurLevels = DEFAULT_BLUR_LEVELS,
}: ProgressiveBlurProps) {
  if (blurLevels.length === 0) return null;

  const positionClass =
    position === "top"
      ? "top-0"
      : position === "bottom"
        ? "bottom-0"
        : "inset-y-0";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "gradient-blur pointer-events-none inset-x-0 z-20",
        fixed ? "fixed" : "absolute",
        positionClass,
        className
      )}
      style={{
        height: position === "both" ? "100%" : height,
      }}
    >
      {blurLevels.map((blur, index) => {
        const maskGradient = buildMaskGradient(
          position,
          index,
          blurLevels.length
        );

        return (
          <div
            key={`blur-${index}-${blur}`}
            className="absolute inset-0"
            style={{
              zIndex: index + 1,
              backdropFilter: `blur(${blur}px)`,
              WebkitBackdropFilter: `blur(${blur}px)`,
              maskImage: maskGradient,
              WebkitMaskImage: maskGradient,
            }}
          />
        );
      })}
    </div>
  );
}

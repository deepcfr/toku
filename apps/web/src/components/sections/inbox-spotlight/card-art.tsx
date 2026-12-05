export type PixelStampKind = "frog" | "cat" | "octopus";

export type SpritePalette = {
  primary: string;
  accent: string;
  highlight: string;
};

export const STAMP_CONFIG: Record<
  PixelStampKind,
  { label: string; grid: readonly string[]; palette: SpritePalette }
> = {
  frog: {
    label: "Frog",
    palette: {
      primary: "#18181b",
      accent: "#10b981",
      highlight: "#ffffff",
    },
    grid: [
      "..++..++..",
      ".+o++++o+.",
      ".++++++++.",
      "++++++++++",
      "+#+####+#+",
      "++++++++++",
      ".++....++.",
      ".#......#.",
    ],
  },
  cat: {
    label: "Cat",
    palette: {
      primary: "#18181b",
      accent: "#f59e0b",
      highlight: "#ffffff",
    },
    grid: [
      ".#......#.",
      ".#+....+#.",
      ".########.",
      ".#o####o#.",
      ".###++###.",
      ".########.",
      "..######..",
      "..#....#..",
    ],
  },
  octopus: {
    label: "Octopus",
    palette: {
      primary: "#18181b",
      accent: "#2563eb",
      highlight: "#ffffff",
    },
    grid: [
      "..++++++..",
      ".++++++++.",
      "++#o++o#++",
      "++++++++++",
      ".++++++++.",
      ".+.+..+.+.",
      "+..+..+..+",
      "..........",
    ],
  },
};

const BAYER_4X4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export type DitherCell = {
  col: number;
  row: number;
  color: string;
  opacity: number;
};

export const DITHER_COLS = 22;
export const DITHER_ROWS = 14;

/** Generates crisp square Bayer-dithered corner cells (22 cols x 14 rows). */
export const DITHER_CORNER_CELLS: readonly DitherCell[] = (() => {
  const cells: DitherCell[] = [];

  for (let row = 0; row < DITHER_ROWS; row++) {
    for (let col = 0; col < DITHER_COLS; col++) {
      const dist = (col / DITHER_COLS) * 0.9 + (row / DITHER_ROWS) * 1.05;
      const density = Math.max(0, 0.92 - dist * 1.05);
      const bayerRow = BAYER_4X4[row % 4];
      const threshold = (bayerRow?.[col % 4] ?? 0) / 16;

      if (density > threshold) {
        const pick = (row * 5 + col * 3) % 9;
        const color =
          pick === 0 || pick === 4
            ? "#2563eb"
            : pick === 2
              ? "#10b981"
              : pick === 7
                ? "#f59e0b"
                : "#d4d4d8";
        const opacity = color === "#d4d4d8" ? 0.55 : 0.38;
        cells.push({ col, row, color, opacity });
      }
    }
  }

  return cells;
})();

export function PixelStamp({
  kind,
  className = "h-5 w-6",
}: {
  kind: PixelStampKind;
  className?: string;
}) {
  const { grid, palette } = STAMP_CONFIG[kind];

  return (
    <svg
      viewBox="0 0 10 8"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className={className}
    >
      {grid.map((row, y) =>
        Array.from(row).map((cell, x) => {
          if (cell === ".") return null;
          const fill =
            cell === "+"
              ? palette.accent
              : cell === "o"
                ? palette.highlight
                : palette.primary;
          return (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width="1"
              height="1"
              fill={fill}
            />
          );
        })
      )}
    </svg>
  );
}

/** Crisp square-pixel Bayer ordered dither corner weave on plain white. */
export function DitherCorner({
  corner = "top-right",
}: {
  corner?: "top-right" | "bottom-left";
}) {
  const transform = corner === "top-right" ? "scale(-1, 1)" : "scale(1, -1)";

  return (
    <svg
      viewBox={`0 0 ${DITHER_COLS * 3} ${DITHER_ROWS * 3}`}
      width={DITHER_COLS * 3}
      height={DITHER_ROWS * 3}
      aria-hidden="true"
      shapeRendering="crispEdges"
      style={{ transform }}
      className={`pointer-events-none absolute ${
        corner === "top-right" ? "top-0 right-0" : "bottom-0 left-0"
      }`}
    >
      {DITHER_CORNER_CELLS.map((cell, idx) => (
        <rect
          key={idx}
          x={cell.col * 3}
          y={cell.row * 3}
          width="2"
          height="2"
          fill={cell.color}
          fillOpacity={cell.opacity}
        />
      ))}
    </svg>
  );
}

/** Serrated sawtooth thermal paper edge for the Receipt card preview. */
export function ReceiptSawtoothEdge({
  position,
}: {
  position: "top" | "bottom";
}) {
  const teeth = 24;
  const w = 240;
  const h = 7;
  const step = w / teeth;

  const points: string[] = [];
  if (position === "top") {
    for (let i = 0; i <= teeth; i++) {
      const x = i * step;
      const y = i % 2 === 0 ? h : 1;
      points.push(`${x},${y}`);
    }
  } else {
    for (let i = 0; i <= teeth; i++) {
      const x = i * step;
      const y = i % 2 === 0 ? 0 : h - 1;
      points.push(`${x},${y}`);
    }
  }

  const linePath = `M${points.join(" L")}`;
  const fillPath =
    position === "top"
      ? `${linePath} L${w},${h} L0,${h} Z`
      : `${linePath} L${w},0 L0,0 Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 block h-[7px] w-full ${
        position === "top" ? "-top-[6px]" : "-bottom-[6px]"
      }`}
    >
      <path d={fillPath} fill="#ffffff" />
      <path
        d={linePath}
        fill="none"
        stroke="#d4d4d8"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Tiny 2D geometric accents in Blue, Amber, and Emerald. */
export function CardGeoAccents() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none flex items-center gap-1.5"
    >
      <svg viewBox="0 0 10 10" width="8" height="8" fill="none">
        <path
          d="M5 1L9 5L5 9L1 5Z"
          stroke="#2563eb"
          strokeWidth="1.2"
          strokeOpacity="0.85"
        />
      </svg>
      <svg viewBox="0 0 10 10" width="8" height="8" fill="none">
        <circle
          cx="5"
          cy="5"
          r="3.2"
          stroke="#f59e0b"
          strokeWidth="1.2"
          strokeOpacity="0.85"
        />
      </svg>
      <svg viewBox="0 0 10 10" width="8" height="8" fill="none">
        <path
          d="M5 1V9M1 5H9"
          stroke="#10b981"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
      </svg>
    </div>
  );
}

/** Micro animated SVG pipeline indicator for the Spam Shield (PoW) bar. */
export function PowMicroGlyph({
  step,
}: {
  step: "idle" | "solving" | "sealed" | "delivered";
}) {
  if (step === "solving") {
    return (
      <svg
        viewBox="0 0 14 14"
        width="14"
        height="14"
        aria-hidden="true"
        className="shrink-0"
      >
        {[0, 1, 2].map(row =>
          [0, 1, 2].map(col => {
            const idx = row * 3 + col;
            const color =
              idx % 3 === 0 ? "#f59e0b" : idx % 3 === 1 ? "#2563eb" : "#10b981";
            return (
              <rect
                key={`${row}-${col}`}
                x={1 + col * 4.5}
                y={1 + row * 4.5}
                width="3"
                height="3"
                rx="0.6"
                fill={color}
                style={{ animationDelay: `${idx * 60}ms` }}
                className="pow-cell"
              />
            );
          })
        )}
      </svg>
    );
  }

  if (step === "sealed") {
    return (
      <svg
        viewBox="0 0 18 12"
        width="18"
        height="12"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M1 6H17"
          stroke="#d4d4d8"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <path
          d="M1 6H17"
          stroke="#2563eb"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeDasharray="5 16"
          className="pow-wire"
        />
      </svg>
    );
  }

  if (step === "delivered") {
    return (
      <svg
        viewBox="0 0 14 14"
        width="14"
        height="14"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="7"
          cy="7"
          r="5"
          stroke="#10b981"
          strokeWidth="1.2"
          fill="none"
          className="pow-spark"
        />
        <circle cx="7" cy="7" r="3" fill="#10b981" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 14 14"
      width="14"
      height="14"
      aria-hidden="true"
      className="shrink-0 text-zinc-400"
    >
      {[0, 1, 2].map(row =>
        [0, 1, 2].map(col => (
          <rect
            key={`${row}-${col}`}
            x={1.5 + col * 4}
            y={1.5 + row * 4}
            width="2.5"
            height="2.5"
            rx="0.5"
            fill="currentColor"
            fillOpacity={row === 1 && col === 1 ? 0.9 : 0.45}
          />
        ))
      )}
    </svg>
  );
}

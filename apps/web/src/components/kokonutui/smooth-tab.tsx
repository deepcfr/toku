import { cn } from "@/lib/utils";
import {
  animate,
  useMotionValue,
  type AnimationPlaybackControls,
} from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

export interface SwipeTabItem {
  id: string;
  title: string;
  icon?: ReactNode;
  content: ReactNode;
}

export interface SmoothTabProps {
  items: readonly SwipeTabItem[];
  defaultTabId?: string;
  value?: string;
  onChange?: (tabId: string) => void;
  className?: string;
  panelClassName?: string;
  activeColor?: string;
  activeTextColor?: string;
  label?: string;
}

const RUBBER_BAND = 0.35;
const SWIPE_VELOCITY = 0.11;
const AXIS_LOCK = 6;
const VELOCITY_WINDOW = 100;
const NEIGHBOUR_OPACITY = 0.35;
const SPRING = { type: "spring", stiffness: 420, damping: 38 } as const;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface TabRect {
  left: number;
  width: number;
  top: number;
  height: number;
}

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  startProgress: number;
  axis: "x" | "y" | null;
  width: number;
  samples: { x: number; t: number }[];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), max);

function indicatorRect(rects: TabRect[], progress: number): TabRect | null {
  const last = rects.length - 1;
  if (last < 0) return null;

  const p = clamp(progress, 0, last);
  const i = Math.min(Math.floor(p), Math.max(last - 1, 0));
  const a = rects[i];
  const b = rects[Math.min(i + 1, last)];
  if (!a || !b) return null;

  const t = p - i;
  let left = lerp(a.left, b.left, t);
  let width = lerp(a.width, b.width, t);

  const over = progress < 0 ? -progress : progress - last;
  if (over > 0) {
    const squash = width * Math.min(over, 0.5) * 0.4;
    width -= squash;
    if (progress > last) {
      left += squash;
    }
  }
  return { left, width, top: a.top, height: a.height };
}

function rubberBand(raw: number, last: number): number {
  if (raw < 0) return raw * RUBBER_BAND;
  if (raw > last) return last + (raw - last) * RUBBER_BAND;
  return raw;
}

/**
 * Kokonut UI SmoothTab adapted for Light CAD styling, sound cues,
 * React 19 strict hooks, and noUncheckedIndexedAccess.
 */
export function SmoothTab({
  items,
  defaultTabId,
  value,
  onChange,
  className,
  panelClassName,
  activeColor = "bg-white",
  activeTextColor = "text-zinc-950 [&_svg]:text-blue-600",
  label = "Inspector tabs",
}: SmoothTabProps) {
  const count = items.length;
  const indexOf = (id: string | undefined) =>
    Math.max(
      items.findIndex(item => item.id === id),
      0
    );

  const [uncontrolled, setUncontrolled] = useState(() => indexOf(defaultTabId));
  const selected =
    value === undefined
      ? clamp(uncontrolled, 0, Math.max(count - 1, 0))
      : indexOf(value);
  const [initial] = useState(selected);

  const progress = useMotionValue(selected);

  const baseId = useId();
  const tablistRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rects = useRef<TabRect[]>([]);
  const size = useRef({ width: 0, height: 0, borderX: 0, borderY: 0 });
  const anim = useRef<AnimationPlaybackControls | null>(null);
  const target = useRef(selected);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const reducedMotion = useRef(false);
  const latest = useRef({ count, items, selected, onChange });

  useEffect(() => {
    latest.current = { count, items, selected, onChange };
  }, [count, items, selected, onChange]);

  const paint = useCallback(
    (p: number) => {
      const track = trackRef.current;
      if (track && count > 0) {
        track.style.transform = `translate3d(${(-p * 100) / count}%, 0, 0)`;
      }
      panelRefs.current.forEach((panel, i) => {
        if (panel) {
          const d = Math.min(Math.abs(p - i), 1);
          panel.style.opacity = String(1 - d * (1 - NEIGHBOUR_OPACITY));
        }
      });
      const pill = pillRef.current;
      const overlay = overlayRef.current;
      const r = indicatorRect(rects.current, p);
      if (pill && r) {
        pill.style.width = `${r.width}px`;
        pill.style.height = `${r.height}px`;
        pill.style.transform = `translate3d(${r.left - size.current.borderX}px, ${r.top - size.current.borderY}px, 0)`;
      }
      if (overlay && r) {
        const right = Math.max(0, size.current.width - r.left - r.width);
        const bottom = Math.max(0, size.current.height - r.top - r.height);
        overlay.style.clipPath = `inset(${r.top + 1}px ${right + 1}px ${bottom + 1}px ${r.left + 1}px round 4px)`;
      }
    },
    [count]
  );

  useLayoutEffect(() => {
    const tablist = tablistRef.current;
    if (!tablist) return;

    let alive = true;
    const measure = () => {
      if (!alive) return;
      const box = tablist.getBoundingClientRect();
      const ratio = box.width / (tablist.offsetWidth || 1);
      const scale = Math.abs(ratio - 1) < 0.01 ? 1 : ratio;
      size.current = {
        width: box.width / scale,
        height: box.height / scale,
        borderX: tablist.clientLeft,
        borderY: tablist.clientTop,
      };
      rects.current = tabRefs.current.slice(0, count).map(tab => {
        const r = tab?.getBoundingClientRect();
        return r
          ? {
              left: (r.left - box.left) / scale,
              width: r.width / scale,
              top: (r.top - box.top) / scale,
              height: r.height / scale,
            }
          : { left: 0, width: 0, top: 0, height: 0 };
      });
      paint(progress.get());
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tablist);
    void document.fonts.ready.then(measure).catch(() => undefined);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [count, paint, progress]);

  useEffect(() => {
    const unsubscribe = progress.on("change", paint);
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      reducedMotion.current = query.matches;
    };
    sync();
    query.addEventListener("change", sync);
    return () => {
      unsubscribe();
      query.removeEventListener("change", sync);
      anim.current?.stop();
    };
  }, [paint, progress]);

  const settle = useCallback(
    (index: number, opts: { instant?: boolean; velocity?: number } = {}) => {
      target.current = index;
      anim.current?.stop();
      anim.current = null;
      if (opts.instant) {
        progress.jump(index);
        return;
      }
      anim.current = reducedMotion.current
        ? animate(progress, index, { duration: 0.15, ease: EASE_OUT })
        : animate(progress, index, { ...SPRING, velocity: opts.velocity ?? 0 });
    },
    [progress]
  );

  const select = useCallback(
    (index: number, opts?: { instant?: boolean; velocity?: number }) => {
      const { count: n, items: list, selected: current } = latest.current;
      const next = clamp(index, 0, Math.max(0, n - 1));
      settle(next, opts);
      const nextItem = list[next];
      if (next !== current && nextItem) {
        setUncontrolled(next);
        latest.current.onChange?.(nextItem.id);
      }
    },
    [settle]
  );

  useEffect(() => {
    if (selected !== target.current && !drag.current) {
      settle(selected);
    }
  }, [selected, settle]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const keys: Record<string, number> = {
      ArrowRight: (i + 1) % count,
      ArrowLeft: (i - 1 + count) % count,
      Home: 0,
      End: count - 1,
    };
    const next = keys[e.key];
    if (next === undefined) return;
    e.preventDefault();
    tabRefs.current[next]?.focus();
    select(next, { instant: e.repeat });
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (count < 2 || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startProgress: progress.get(),
      axis: null,
      width: e.currentTarget.clientWidth || 1,
      samples: [{ x: e.clientX, t: e.timeStamp }],
    };
  };

  const lockAxis = (current: Drag, e: PointerEvent<HTMLDivElement>) => {
    const dx = e.clientX - current.startX;
    const dy = e.clientY - current.startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK) return;
    current.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (current.axis === "x") {
      anim.current?.stop();
      current.startProgress = progress.get();
      current.startX = e.clientX;
      current.samples = [{ x: e.clientX, t: e.timeStamp }];
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.dragging = "";
    }
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== e.pointerId) return;
    if (current.axis === null) lockAxis(current, e);
    if (current.axis !== "x") return;

    current.samples.push({ x: e.clientX, t: e.timeStamp });
    while (
      current.samples.length > 2 &&
      current.samples[0] &&
      e.timeStamp - current.samples[0].t > VELOCITY_WINDOW
    ) {
      current.samples.shift();
    }
    const raw =
      current.startProgress - (e.clientX - current.startX) / current.width;
    progress.set(rubberBand(raw, count - 1));
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const current = drag.current;
    if (!current || current.pointerId !== e.pointerId) return;
    drag.current = null;
    delete e.currentTarget.dataset.dragging;
    if (current.axis !== "x") return;

    if (!cancelled) {
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
    const first = current.samples[0];
    const vx = first
      ? (e.clientX - first.x) / Math.max(e.timeStamp - first.t, 1)
      : 0;
    const p = progress.get();
    let next = Math.round(p);
    if (!cancelled && Math.abs(vx) > SWIPE_VELOCITY) {
      next = vx < 0 ? Math.floor(p) + 1 : Math.ceil(p) - 1;
    }
    select(next, { velocity: (-vx * 1000) / current.width });
  };

  const tabId = (i: number) => `${baseId}-tab-${i}`;
  const panelId = (i: number) => `${baseId}-panel-${i}`;

  return (
    <div className={cn("flex w-full flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <div
          aria-label={label}
          className="relative inline-flex w-full rounded-md border border-zinc-200/90 bg-zinc-100/80 p-0.5"
          ref={tablistRef}
          role="tablist"
        >
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-0 left-0 z-0 rounded-[5px] border border-zinc-200/90 shadow-[0_1px_2px_rgb(0_0_0/0.05)]",
              activeColor
            )}
            ref={pillRef}
          />
          {items.map((item, i) => {
            const isSelected = i === selected;
            return (
              <button
                aria-controls={panelId(i)}
                aria-selected={isSelected}
                data-sound="select"
                className={cn(
                  "relative z-[1] flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[5px] px-3 py-1.5 text-[11.5px] font-medium tracking-tight",
                  "text-zinc-500 transition-colors duration-150 ease-out hover:text-zinc-900",
                  "outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                )}
                id={tabId(i)}
                key={item.id}
                onClick={() => select(i)}
                onKeyDown={e => handleKeyDown(e, i)}
                ref={el => {
                  tabRefs.current[i] = el;
                }}
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                type="button"
              >
                {item.icon}
                <span className="whitespace-nowrap">{item.title}</span>
              </button>
            );
          })}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 z-[2] flex p-0.5",
              activeColor
            )}
            ref={overlayRef}
            style={{ clipPath: "inset(0 100% 0 0)" }}
          >
            {items.map(item => (
              <span
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium tracking-tight",
                  activeTextColor
                )}
                key={item.id}
              >
                {item.icon}
                <span className="whitespace-nowrap">{item.title}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div
        className={cn(
          "relative touch-pan-y overflow-hidden rounded-md border border-zinc-200 bg-white select-none data-dragging:cursor-grabbing",
          panelClassName
        )}
        onClickCapture={e => {
          if (suppressClick.current) {
            suppressClick.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onLostPointerCapture={e => endDrag(e, false)}
        onPointerCancel={e => endDrag(e, true)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={e => endDrag(e, false)}
      >
        <div
          className="flex will-change-transform"
          ref={trackRef}
          style={{
            width: `${count * 100}%`,
            transform: `translate3d(${(-initial * 100) / count}%, 0, 0)`,
          }}
        >
          {items.map((item, i) => (
            <div
              aria-labelledby={tabId(i)}
              className="p-4 outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-inset"
              id={panelId(i)}
              inert={i !== selected}
              key={item.id}
              ref={el => {
                panelRefs.current[i] = el;
              }}
              role="tabpanel"
              style={{
                width: `${100 / count}%`,
                opacity: i === initial ? 1 : NEIGHBOUR_OPACITY,
              }}
              tabIndex={i === selected ? 0 : -1}
            >
              {item.content}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { cn } from "@/lib/utils";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

type EncryptedTextProps = {
  text: string;
  className?: string;
  revealDelayMs?: number;
  charset?: string;
  flipDelayMs?: number;
  encryptedClassName?: string;
  revealedClassName?: string;
};

const DEFAULT_CHARSET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%*+-";

function splitGraphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    return Array.from(segmenter.segment(value), part => part.segment);
  }
  return Array.from(value);
}

function deterministicGlyph(
  charset: string,
  index: number,
  tick: number
): string {
  const pos = (index * 11 + tick * 7) % charset.length;
  return charset.charAt(pos) || "*";
}

/** Aceternity EncryptedText adapted for React 19 strictness, grapheme safety, and reduced motion. */
export function EncryptedText({
  text,
  className,
  revealDelayMs = 42,
  charset = DEFAULT_CHARSET,
  flipDelayMs = 42,
  encryptedClassName,
  revealedClassName,
}: EncryptedTextProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true });
  const reducedMotion = useReducedMotion() ?? false;
  const graphemes = useMemo(() => splitGraphemes(text), [text]);
  const total = graphemes.length;

  const [state, setState] = useState(() => ({
    revealCount: reducedMotion ? total : 0,
    tick: 0,
  }));

  useEffect(() => {
    if (!isInView || total === 0) return;

    let startTime = 0;
    let lastFlipTime = 0;
    let tick = 0;
    let rafId = 0;
    let cancelled = false;

    const update = (now: number) => {
      if (cancelled) return;
      if (reducedMotion) {
        setState({ revealCount: total, tick: 0 });
        return;
      }

      if (!startTime) {
        startTime = now;
        lastFlipTime = now;
        setState({ revealCount: 0, tick: 0 });
      }

      const elapsedMs = now - startTime;
      const nextCount = Math.min(
        total,
        Math.floor(elapsedMs / Math.max(1, revealDelayMs))
      );

      const flipped = now - lastFlipTime >= Math.max(16, flipDelayMs);
      if (flipped) {
        lastFlipTime = now;
        tick += 1;
      }

      if (flipped || nextCount >= total) {
        setState({ revealCount: nextCount, tick });
      }

      if (nextCount < total) {
        rafId = requestAnimationFrame(update);
      }
    };

    rafId = requestAnimationFrame(update);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [isInView, total, revealDelayMs, flipDelayMs, reducedMotion]);

  if (!text) return null;

  return (
    <motion.span
      ref={ref}
      className={cn(className)}
      aria-label={text}
      role="text"
    >
      {graphemes.map((char, index) => {
        const isRevealed = reducedMotion || index < state.revealCount;
        const displayChar = isRevealed
          ? char
          : char === " "
            ? " "
            : /^[A-Za-z0-9]$/.test(char)
              ? deterministicGlyph(charset, index, state.tick)
              : char;

        return (
          <span
            key={index}
            className={cn(isRevealed ? revealedClassName : encryptedClassName)}
          >
            {displayChar}
          </span>
        );
      })}
    </motion.span>
  );
}

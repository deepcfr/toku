import { useEffect, useMemo, useRef, useState } from "react";

const CIPHER_GLYPHS = "abcdefghijklmnopqrstuvwxyz0123456789#$%*";
const SCRAMBLE_INTERVAL_MS = 36;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function splitGraphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    return Array.from(segmenter.segment(value), part => part.segment);
  }
  return Array.from(value);
}

function isScrambleable(grapheme: string): boolean {
  return /^[A-Za-z0-9]$/.test(grapheme);
}

function pickGlyph(index: number, tick: number): string {
  const glyphIndex = (index * 7 + tick * 5) % CIPHER_GLYPHS.length;
  return CIPHER_GLYPHS.charAt(glyphIndex) || "*";
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Smoothly decodes text left-to-right from cipher glyphs into plaintext.
 * Preserves whitespace, punctuation, and multi-codepoint emoji graphemes safely.
 */
export function CipherRevealText({
  text,
  active = true,
  durationMs = 540,
  className,
}: {
  text: string;
  active?: boolean;
  durationMs?: number;
  className?: string;
}) {
  const graphemes = useMemo(() => splitGraphemes(text), [text]);
  const total = graphemes.length;

  const [state, setState] = useState<{
    resolvedCount: number;
    tick: number;
  }>(() => {
    const motionReduced =
      typeof window !== "undefined" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches;
    return {
      resolvedCount: !active || motionReduced ? total : 0,
      tick: 0,
    };
  });

  const rafRef = useRef(0);

  useEffect(() => {
    if (!active || total === 0) {
      return;
    }

    const motionReduced =
      typeof window !== "undefined" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches;

    let startTime = 0;
    let lastScrambleTime = 0;
    let tick = 0;

    const step = (now: number) => {
      if (motionReduced) {
        setState({ resolvedCount: total, tick: 0 });
        return;
      }

      if (!startTime) {
        startTime = now;
        lastScrambleTime = now;
        setState({ resolvedCount: 0, tick: 0 });
      }

      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const nextResolved = Math.min(
        total,
        Math.floor(easeOutCubic(progress) * (total + 0.5))
      );

      const shouldTick = now - lastScrambleTime >= SCRAMBLE_INTERVAL_MS;
      if (shouldTick) {
        lastScrambleTime = now;
        tick += 1;
      }

      if (shouldTick || progress >= 1) {
        setState({
          resolvedCount: progress >= 1 ? total : nextResolved,
          tick,
        });
      }

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [active, durationMs, total]);

  if (!active) {
    return null;
  }

  return (
    <span className={className}>
      {graphemes.map((grapheme, index) => {
        if (index < state.resolvedCount) {
          return <span key={index}>{grapheme}</span>;
        }

        if (grapheme === " " || grapheme === "." || grapheme === "?") {
          return <span key={index}>{grapheme}</span>;
        }

        if (!isScrambleable(grapheme)) {
          return (
            <span key={index} className="opacity-0">
              {grapheme}
            </span>
          );
        }

        return (
          <span
            key={index}
            className="font-mono text-[0.92em] text-blue-600/80"
          >
            {pickGlyph(index, state.tick)}
          </span>
        );
      })}
    </span>
  );
}

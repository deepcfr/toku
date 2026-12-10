import { Button } from "@/components/ui/button";
import { EyeIcon } from "@/components/ui/morphing-icons";
import { PastelClockIcon, PastelPlaneIcon } from "@/components/ui/pastel-icons";
import { cn } from "@/lib/utils";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";

const BURN_PRESETS: readonly { label: string; seconds: number | null }[] = [
  { label: "Off", seconds: null },
  { label: "15s", seconds: 15 },
  { label: "30s", seconds: 30 },
  { label: "60s", seconds: 60 },
  { label: "5m", seconds: 300 },
];

interface ChannelComposerProps {
  disabled: boolean;
  suiteBadge: string;
  onSendMessage: (input: {
    text: string;
    ttlSeconds: number | null;
    hidden: boolean;
  }) => Promise<boolean>;
}

export function ChannelComposer({
  disabled,
  suiteBadge,
  onSendMessage,
}: ChannelComposerProps) {
  const [draft, setDraft] = useState("");
  const [ttlSeconds, setTtlSeconds] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const submitMessage = async () => {
    const trimmed = draft.trim();
    if (!trimmed || disabled || sending) return;
    setSending(true);
    try {
      const ok = await onSendMessage({
        text: trimmed,
        ttlSeconds,
        hidden,
      });
      if (ok) {
        setDraft("");
        inputRef.current?.focus();
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitMessage();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t-[0.5px] border-zinc-300/50 bg-white px-4 py-3 md:px-8"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-departure text-[9.5px] tracking-tight text-zinc-500 uppercase">
            <PastelClockIcon size={12} />
            <span>Burn:</span>
          </span>
          {BURN_PRESETS.map(preset => {
            const active = ttlSeconds === preset.seconds;
            return (
              <button
                key={preset.label}
                type="button"
                disabled={disabled}
                onClick={() => setTtlSeconds(preset.seconds)}
                className={cn(
                  "cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-medium tracking-tight transition-colors",
                  active
                    ? preset.seconds !== null
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-zinc-50/70 text-zinc-600 hover:border-zinc-300 hover:text-zinc-950"
                )}
              >
                {preset.label}
              </button>
            );
          })}

          <button
            type="button"
            disabled={disabled}
            aria-pressed={hidden}
            onClick={() => setHidden(h => !h)}
            className={cn(
              "ml-1 inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors",
              hidden
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-950"
            )}
          >
            <EyeIcon closed={hidden} size={12} strokeWidth={1.9} />
            <span>Whisper</span>
          </button>
        </div>

        <span className="font-mono text-[10px] font-medium tracking-tight text-zinc-400">
          {suiteBadge}
        </span>
      </div>

      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          rows={1}
          maxLength={4000}
          disabled={disabled}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            disabled
              ? "Waiting for encrypted relay..."
              : "Write an encrypted message... (Enter to send)"
          }
          className="max-h-32 min-h-[40px] flex-1 resize-none rounded-md border border-zinc-200 bg-zinc-50/40 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />
        <Button
          type="submit"
          size="sm"
          disabled={disabled || sending || !draft.trim()}
          data-sound="open"
          className="h-10 gap-1.5 px-4 [--raise-bg:var(--color-blue-600)]"
        >
          <PastelPlaneIcon size={14} />
          <span>{sending ? "Sending" : "Send"}</span>
        </Button>
      </div>
    </form>
  );
}

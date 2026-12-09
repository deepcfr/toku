import { Button } from "@/components/ui/button";
import { CopyIcon } from "@/components/ui/morphing-icons";
import {
  PastelClockIcon,
  PastelKeyIcon,
  PastelLockIcon,
  PastelPlaneIcon,
} from "@/components/ui/pastel-icons";
import { SchematicWell } from "@/components/ui/schematic-well";
import { createDirectDmSession, createTimedRoom } from "@/lib/sessions";
import { createCrossDevicePairing, shareInviteLink } from "@/lib/share";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { IdentityKeypair } from "@toku/crypto";

const ROOM_TTL_OPTIONS: readonly { label: string; seconds: number }[] = [
  { label: "60s", seconds: 60 },
  { label: "15m", seconds: 15 * 60 },
  { label: "1h", seconds: 60 * 60 },
  { label: "24h", seconds: 24 * 60 * 60 },
  { label: "7d", seconds: 7 * 24 * 60 * 60 },
];

interface SessionLauncherModalProps {
  open: boolean;
  onClose: () => void;
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  onCreated: () => Promise<void>;
}

export function SessionLauncherModal({
  open,
  onClose,
  identity,
  selfPubKeyHash,
  onCreated,
}: SessionLauncherModalProps) {
  const navigate = useNavigate();

  const [mode, setMode] = useState<"dm" | "room">("dm");
  const [peerTarget, setPeerTarget] = useState("");
  const [roomTitle, setRoomTitle] = useState("");
  const [ttlSeconds, setTtlSeconds] = useState(3600);
  const [customPassphrase, setCustomPassphrase] = useState("");
  const [publishLobby, setPublishLobby] = useState(false);
  const [roomTopic, setRoomTopic] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSession, setCreatedSession] = useState<{
    token: string;
    isDm: boolean;
    secret: string;
    shareUrl: string;
  } | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const resetAndClose = () => {
    setCreatedSession(null);
    setPairingCode(null);
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (mode === "dm") {
        const dm = await createDirectDmSession({
          identity,
          selfPubKeyHash,
          peerHandleOrHash: peerTarget,
        });
        await onCreated();
        setCreatedSession({
          token: dm.roomToken,
          isDm: true,
          secret: dm.secret,
          shareUrl: dm.shareUrl,
        });
      } else {
        const rm = await createTimedRoom({
          identity,
          selfPubKeyHash,
          title: roomTitle,
          durationSeconds: ttlSeconds,
          passphrase: customPassphrase,
          publishToLobby: publishLobby,
          topic: roomTopic,
        });
        await onCreated();
        setCreatedSession({
          token: rm.roomToken,
          isDm: false,
          secret: rm.secret,
          shareUrl: rm.shareUrl,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to initialize session"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGeneratePairing = async () => {
    if (!createdSession) return;
    try {
      const drop = await createCrossDevicePairing({
        token: createdSession.token,
        isDm: createdSession.isDm,
        secret: createdSession.secret,
      });
      setPairingCode(drop.code);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate pairing code"
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New encrypted session"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-[2px]"
      onClick={e => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-zinc-300 bg-white p-5 shadow-lg">
        <div className="mb-4 flex items-center justify-between border-b border-zinc-200 pb-3">
          <div>
            <p className="font-departure text-[10px] tracking-tight text-zinc-500 uppercase">
              Session Initializer
            </p>
            <h2 className="text-base font-semibold tracking-tight text-zinc-950">
              {createdSession
                ? "Encrypted Channel Ready"
                : "New Room or 1:1 DM"}
            </h2>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resetAndClose}
            className="font-mono text-xs font-medium tracking-tight"
          >
            Esc
          </Button>
        </div>

        {createdSession ? (
          <SchematicWell className="space-y-4 p-4">
            <div className="flex items-center gap-2">
              <PastelLockIcon size={15} />
              <span className="text-sm font-medium text-zinc-950">
                {createdSession.isDm
                  ? "Long-lived 1:1 DM created"
                  : "Timed group room created"}
              </span>
            </div>

            <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 font-mono text-[11px] font-medium tracking-tighter break-all text-zinc-600">
              {createdSession.shareUrl}
            </div>

            {pairingCode ? (
              <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50/50 px-3 py-2">
                <span className="font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
                  5-Min Pairing Drop
                </span>
                <span className="font-departure text-base tracking-tight text-zinc-950 tabular-nums">
                  {pairingCode}
                </span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void shareInviteLink({
                      title: "Join encrypted session on toku",
                      url: createdSession.shareUrl,
                    }).then(outcome => {
                      if (outcome !== "unsupported") {
                        setCopiedLink(true);
                        window.setTimeout(() => setCopiedLink(false), 1600);
                      }
                    });
                  }}
                  className="gap-1.5"
                >
                  <CopyIcon size={13} />
                  <span>{copiedLink ? "Copied link" : "Copy invite"}</span>
                </Button>

                {!pairingCode ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleGeneratePairing()}
                    className="gap-1.5"
                  >
                    <PastelKeyIcon size={14} />
                    <span>6-Char Pairing Code</span>
                  </Button>
                ) : null}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const target = `${createdSession.isDm ? "/dm" : "/room"}/${createdSession.token}#${encodeURIComponent(createdSession.secret)}`;
                  resetAndClose();
                  navigate(target);
                }}
                className="gap-1 [--raise-bg:var(--color-blue-600)]"
              >
                <span>Open channel</span>
                <HugeiconsIcon
                  icon={ArrowRight02Icon}
                  size={13}
                  strokeWidth={2}
                />
              </Button>
            </div>
          </SchematicWell>
        ) : (
          <form onSubmit={e => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-2 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
              <button
                type="button"
                onClick={() => setMode("dm")}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === "dm"
                    ? "bg-white text-zinc-950 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-950"
                }`}
              >
                <PastelPlaneIcon size={13} />
                <span>1:1 Direct Message</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("room")}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === "room"
                    ? "bg-white text-zinc-950 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-950"
                }`}
              >
                <PastelClockIcon size={13} />
                <span>Timed Group Room</span>
              </button>
            </div>

            {mode === "dm" ? (
              <div className="space-y-2">
                <label
                  htmlFor="new-dm-peer"
                  className="text-xs font-medium text-zinc-700"
                >
                  Invite peer directly (optional)
                </label>
                <input
                  id="new-dm-peer"
                  type="text"
                  value={peerTarget}
                  onChange={e => setPeerTarget(e.target.value)}
                  placeholder="Optional: @deep or 64-char pubKeyHash (leave blank for invite link)"
                  className="w-full rounded-md border border-zinc-200 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                />
                <p className="text-[11px] leading-relaxed text-zinc-500">
                  1:1 DMs persist with no fixed timer until cleared via mutual
                  instant Purge.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  type="text"
                  maxLength={40}
                  value={roomTitle}
                  onChange={e => setRoomTitle(e.target.value)}
                  placeholder="Room title (e.g. Design Crit)"
                  className="w-full rounded-md border border-zinc-200 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                />

                <div className="space-y-1.5">
                  <span className="font-departure text-[10px] tracking-tight text-zinc-500 uppercase">
                    Fixed Lifetime (never extends)
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {ROOM_TTL_OPTIONS.map(opt => (
                      <button
                        key={opt.seconds}
                        type="button"
                        onClick={() => setTtlSeconds(opt.seconds)}
                        className={`cursor-pointer rounded-md border py-1.5 font-mono text-xs font-medium tracking-tight transition-colors ${
                          ttlSeconds === opt.seconds
                            ? "border-blue-600 bg-blue-50 font-semibold text-blue-700"
                            : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  maxLength={64}
                  value={customPassphrase}
                  onChange={e => setCustomPassphrase(e.target.value)}
                  placeholder="Optional passphrase (leave blank for auto URL fragment key)"
                  className="w-full rounded-md border border-zinc-200 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                />

                <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={publishLobby}
                    onChange={e => setPublishLobby(e.target.checked)}
                    className="size-3.5 accent-blue-600"
                  />
                  <span>List publicly inside Open Lobby</span>
                </label>

                {publishLobby ? (
                  <input
                    type="text"
                    maxLength={60}
                    value={roomTopic}
                    onChange={e => setRoomTopic(e.target.value)}
                    placeholder="Public room topic"
                    className="w-full border border-zinc-200 px-3 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                  />
                ) : null}
              </div>
            )}

            {error ? <p className="text-xs text-red-600">{error}</p> : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={resetAndClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="[--raise-bg:var(--color-blue-600)]"
              >
                {submitting
                  ? "Creating..."
                  : mode === "dm"
                    ? "Create 1:1 DM"
                    : "Create Room"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

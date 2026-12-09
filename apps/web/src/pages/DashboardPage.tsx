import { ChatsRoomsTab } from "@/components/dashboard/ChatsRoomsTab";
import { DashboardIdentityHeader } from "@/components/dashboard/DashboardIdentityHeader";
import { InboxManagerTab } from "@/components/dashboard/InboxManagerTab";
import { LobbyMatchTab } from "@/components/dashboard/LobbyMatchTab";
import { SessionLauncherModal } from "@/components/dashboard/SessionLauncherModal";
import GridCrosses from "@/components/layout/GridCrosses";
import { Button } from "@/components/ui/button";
import {
  PastelBoltIcon,
  PastelMailboxIcon,
  PastelPlaneIcon,
  PastelWarningTriangleIcon,
} from "@/components/ui/pastel-icons";
import { loadDashboardHistory, type DashboardHistory } from "@/lib/dashboard";
import {
  loadOrCreateIdentity,
  rerollLocalIdentity,
  syncIdentityDirectory,
  type BrowserIdentityState,
} from "@/lib/identity";
import { lookupHandleByIdentity, type PublicHandleProfile } from "@/lib/inbox";
import {
  clearPresence,
  getGhostMode,
  queryDashboardPresence,
  sendPresenceHeartbeat,
  setGhostMode,
  type DashboardPresenceSnapshot,
} from "@/lib/presence";
import { detectPushCapabilities, subscribeToWebPush } from "@/lib/push";
import { fetchDirectInvites, type DecryptedDirectInvite } from "@/lib/share";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

export type DashboardTab = "chats" | "lobby" | "inbox";

export default function DashboardPage({
  defaultTab = "chats",
}: {
  defaultTab?: DashboardTab;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const explicitInbox = searchParams.get("inbox");
  const tabParam = searchParams.get("tab");
  const activeTab: DashboardTab = explicitInbox
    ? "inbox"
    : tabParam === "lobby" || tabParam === "inbox" || tabParam === "chats"
      ? tabParam
      : defaultTab;

  const [identity, setIdentity] = useState<BrowserIdentityState | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [activeHandle, setActiveHandle] = useState<PublicHandleProfile | null>(
    null
  );
  const [history, setHistory] = useState<DashboardHistory>({
    peers: [],
    rooms: [],
  });
  const [invites, setInvites] = useState<DecryptedDirectInvite[]>([]);
  const [presence, setPresence] = useState<DashboardPresenceSnapshot>({
    onlinePeers: {},
    rooms: {},
  });
  const [ghost, setGhost] = useState(false);

  const [pushArmed, setPushArmed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);

  const [launcherOpen, setLauncherOpen] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState(() => {
    try {
      return (
        window.localStorage.getItem("toku:onboarding:dismissed:v1") === "1"
      );
    } catch {
      return false;
    }
  });

  const dismissGuide = () => {
    setGuideDismissed(true);
    try {
      window.localStorage.setItem("toku:onboarding:dismissed:v1", "1");
    } catch {
      // Ignore storage errors
    }
  };

  const pushCaps = detectPushCapabilities();

  const refreshState = useCallback(async (idState: BrowserIdentityState) => {
    const nextHistory = loadDashboardHistory(idState.pubKeyHash);
    setHistory(nextHistory);

    const peerHashes = nextHistory.peers.map(p => p.peerHash);
    const roomTokens = nextHistory.rooms.map(r => r.roomToken);

    const [handleRes, invitesRes, presenceRes] = await Promise.all([
      lookupHandleByIdentity(idState.pubKeyHash).catch(() => null),
      fetchDirectInvites(idState.keypair).catch(
        () => [] as DecryptedDirectInvite[]
      ),
      peerHashes.length > 0 || roomTokens.length > 0
        ? queryDashboardPresence({ peerHashes, roomTokens }).catch(() => ({
            onlinePeers: {},
            rooms: {},
          }))
        : Promise.resolve({ onlinePeers: {}, rooms: {} }),
    ]);

    setActiveHandle(handleRes);
    setInvites(invitesRes);
    setPresence(presenceRes);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const idState = await loadOrCreateIdentity();
        if (cancelled) return;
        setIdentityError(null);
        setIdentity(idState);
        setGhost(getGhostMode(idState.pubKeyHash));
        void syncIdentityDirectory(idState.keypair);
        await refreshState(idState);
      } catch (err) {
        if (cancelled) return;
        const insecureContext =
          typeof window !== "undefined" &&
          (!window.isSecureContext || !globalThis.crypto?.subtle);
        setIdentityError(
          insecureContext
            ? "Browser encryption (WebCrypto) requires HTTPS or localhost. On mobile, open toku via an https:// URL (such as a Cloudflare tunnel) instead of a plain http:// LAN IP."
            : err instanceof Error
              ? err.message
              : "Failed to initialize browser keys."
        );
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [refreshState]);

  useEffect(() => {
    if (!identity) return;

    const sendPulse = () => {
      void sendPresenceHeartbeat(identity.keypair, ghost).catch(
        () => undefined
      );
    };

    sendPulse();
    const hbId = window.setInterval(sendPulse, 7_000);
    const syncId = window.setInterval(
      () => void refreshState(identity),
      10_000
    );

    return () => {
      window.clearInterval(hbId);
      window.clearInterval(syncId);
      void clearPresence(identity.keypair).catch(() => undefined);
    };
  }, [identity, ghost, refreshState]);

  const handleToggleGhost = () => {
    if (!identity) return;
    const next = !ghost;
    setGhost(next);
    setGhostMode(identity.pubKeyHash, next);
    void sendPresenceHeartbeat(identity.keypair, next).catch(() => undefined);
  };

  const handleEnablePush = async () => {
    if (!identity) return;
    setPushBusy(true);
    setPushNote(null);
    try {
      const res = await subscribeToWebPush(identity.keypair);
      if (res.subscribed) {
        setPushArmed(true);
        setPushNote("Encrypted push wakeups enabled for messages and invites.");
      } else if (res.reason === "ios_home_screen_required") {
        setPushNote(
          "On iPhone/iPad Safari, tap Share -> Add to Home Screen, then reopen toku to enable alerts."
        );
      } else if (res.reason === "vapid_not_configured") {
        setPushNote(
          "Push keys are not configured on this server yet. Live WebSocket sync works normally."
        );
      } else {
        setPushNote(
          "Notification permission was denied or unsupported in this browser."
        );
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleReroll = async () => {
    if (identity) {
      await clearPresence(identity.keypair).catch(() => undefined);
      try {
        window.localStorage.removeItem(
          `toku:dashboard:v1:${identity.pubKeyHash}`
        );
        window.localStorage.removeItem(
          `toku:inbox:questions:v1:${identity.pubKeyHash}`
        );
        window.localStorage.removeItem(
          `toku:owner-questions:v1:${identity.pubKeyHash}`
        );
      } catch {
        // Ignore storage errors
      }
    }
    const fresh = await rerollLocalIdentity();
    setIdentity(fresh);
    setActiveHandle(null);
    setInvites([]);
    setHistory({ peers: [], rooms: [] });
    setGhost(false);
    setPushArmed(false);
    void syncIdentityDirectory(fresh.keypair);
  };

  const setTab = (next: DashboardTab) => {
    if (next === "chats") {
      setSearchParams({});
    } else {
      setSearchParams({ tab: next });
    }
  };

  if (identityError) {
    return (
      <div className="px-6 py-12 md:px-10">
        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-5">
          <div className="flex items-center gap-2">
            <PastelWarningTriangleIcon size={16} />
            <h1 className="text-sm font-semibold text-zinc-950">
              Secure HTTPS context required
            </h1>
          </div>
          <p className="text-xs leading-relaxed text-zinc-700">
            {identityError}
          </p>
        </div>
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="px-6 py-12 md:px-10">
        <div className="h-44 animate-pulse rounded-lg border border-zinc-200 bg-zinc-50/50" />
      </div>
    );
  }

  const hasSessions =
    history.peers.length > 0 || history.rooms.length > 0 || invites.length > 0;
  const totalChatsCount =
    history.peers.length + history.rooms.length + invites.length;

  return (
    <div className="divide-y-[0.5px] divide-zinc-300/50">
      <section className="relative px-6 py-7 md:px-10">
        <DashboardIdentityHeader
          identity={identity}
          activeHandle={activeHandle}
          ghost={ghost}
          onToggleGhost={handleToggleGhost}
          pushCaps={pushCaps}
          pushArmed={pushArmed}
          pushBusy={pushBusy}
          pushStatusMessage={pushNote}
          onEnablePush={() => void handleEnablePush()}
          onRerollIdentity={handleReroll}
          onOpenLauncher={() => setLauncherOpen(true)}
          onClaimHandleClick={() => setTab("inbox")}
        />
        <GridCrosses />
      </section>

      {!guideDismissed && !hasSessions && !activeHandle ? (
        <section className="relative bg-zinc-50/50 px-6 py-3.5 md:px-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-600">
              Start by claiming an{" "}
              <button
                type="button"
                onClick={() => setTab("inbox")}
                className="cursor-pointer font-medium text-blue-700 hover:underline"
              >
                @handle
              </button>{" "}
              or creating a{" "}
              <button
                type="button"
                onClick={() => setLauncherOpen(true)}
                className="cursor-pointer font-medium text-zinc-950 hover:underline"
              >
                1:1 DM or room
              </button>
              .
            </p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={dismissGuide}
            >
              Hide
            </Button>
          </div>
          <GridCrosses />
        </section>
      ) : null}

      <section className="relative px-6 py-6 md:px-10">
        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="mb-6 grid grid-cols-3 rounded-lg border border-zinc-200 bg-zinc-50/80 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chats"}
            onClick={() => setTab("chats")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors duration-150 ${
              activeTab === "chats"
                ? "bg-white text-zinc-950 shadow-xs"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <PastelPlaneIcon size={14} />
            <span>Chats &amp; Rooms</span>
            {totalChatsCount > 0 ? (
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 tabular-nums">
                {totalChatsCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "lobby"}
            onClick={() => setTab("lobby")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors duration-150 ${
              activeTab === "lobby"
                ? "bg-white text-zinc-950 shadow-xs"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <PastelBoltIcon size={14} />
            <span>Open Lobby</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "inbox"}
            onClick={() => setTab("inbox")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors duration-150 ${
              activeTab === "inbox"
                ? "bg-white text-zinc-950 shadow-xs"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <PastelMailboxIcon size={14} />
            <span>Inbox &amp; Handle</span>
          </button>
        </div>

        <div className="min-h-[380px]">
          {activeTab === "chats" ? (
            <ChatsRoomsTab
              identity={identity.keypair}
              selfPubKeyHash={identity.pubKeyHash}
              history={history}
              presence={presence}
              invites={invites}
              onRefresh={() => refreshState(identity)}
            />
          ) : null}

          {activeTab === "lobby" ? (
            <LobbyMatchTab
              identity={identity.keypair}
              selfPubKeyHash={identity.pubKeyHash}
              ghost={ghost}
              onRefreshDashboard={() => refreshState(identity)}
            />
          ) : null}

          {activeTab === "inbox" ? (
            <InboxManagerTab
              key={`${identity.pubKeyHash}:${activeHandle?.handle ?? "none"}`}
              identity={identity.keypair}
              selfPubKeyHash={identity.pubKeyHash}
              activeHandle={activeHandle}
              onHandleChanged={setActiveHandle}
            />
          ) : null}
        </div>
      </section>

      <SessionLauncherModal
        open={launcherOpen}
        onClose={() => setLauncherOpen(false)}
        identity={identity.keypair}
        selfPubKeyHash={identity.pubKeyHash}
        onCreated={() => refreshState(identity)}
      />
    </div>
  );
}

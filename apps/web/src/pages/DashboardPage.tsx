import { ChatsRoomsTab } from "@/components/dashboard/ChatsRoomsTab";
import { DashboardIdentityHeader } from "@/components/dashboard/DashboardIdentityHeader";
import { InboxManagerTab } from "@/components/dashboard/InboxManagerTab";
import { LobbyMatchTab } from "@/components/dashboard/LobbyMatchTab";
import { SessionLauncherModal } from "@/components/dashboard/SessionLauncherModal";
import GridCrosses from "@/components/layout/GridCrosses";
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
import {
  InboxIcon,
  Link01Icon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

export type DashboardTabId = "chats" | "lobby" | "inbox";

function parseTab(
  raw: string | null,
  defaultTab: DashboardTabId
): DashboardTabId {
  if (raw === "lobby" || raw === "inbox" || raw === "chats") return raw;
  return defaultTab;
}

export default function DashboardPage({
  defaultTab = "chats",
}: {
  defaultTab?: DashboardTabId;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const explicitInbox = searchParams.get("inbox");
  const activeTab = explicitInbox
    ? "inbox"
    : parseTab(searchParams.get("tab"), defaultTab);

  const [identity, setIdentity] = useState<BrowserIdentityState | null>(null);
  const [activeHandle, setActiveHandle] = useState<PublicHandleProfile | null>(
    null
  );
  const [ghost, setGhost] = useState(false);

  const [history, setHistory] = useState<DashboardHistory>({
    peers: [],
    rooms: [],
  });
  const [presence, setPresence] = useState<DashboardPresenceSnapshot>({
    onlinePeers: {},
    rooms: {},
  });
  const [invites, setInvites] = useState<DecryptedDirectInvite[]>([]);
  const [launcherOpen, setLauncherOpen] = useState(false);

  const [pushArmed, setPushArmed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);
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
      const idState = await loadOrCreateIdentity();
      if (cancelled) return;
      setIdentity(idState);
      setGhost(getGhostMode(idState.pubKeyHash));
      void syncIdentityDirectory(idState.keypair);
      await refreshState(idState);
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
    }
    const fresh = await rerollLocalIdentity();
    setIdentity(fresh);
    setActiveHandle(null);
    setPushArmed(false);
    setPushNote(null);
    setGhost(false);
    void syncIdentityDirectory(fresh.keypair);
    await refreshState(fresh);
  };

  const setTab = (tab: DashboardTabId) => {
    setSearchParams(tab === "chats" ? {} : { tab }, { replace: true });
  };

  if (!identity) {
    return (
      <div className="px-6 py-12 md:px-10">
        <div className="h-44 animate-pulse border border-zinc-200 bg-zinc-50/50" />
      </div>
    );
  }

  return (
    <div className="divide-y-[0.5px] divide-zinc-300/50">
      <section className="relative px-6 py-8 md:px-10">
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
        />
        <GridCrosses />
      </section>

      <section className="relative px-6 py-6 md:px-10">
        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="mb-5 grid grid-cols-3 border border-zinc-200 bg-zinc-50/70 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chats"}
            onClick={() => setTab("chats")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors duration-150 ${
              activeTab === "chats"
                ? "bg-white text-zinc-950 shadow-xs [&_svg]:text-blue-600"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <HugeiconsIcon icon={Link01Icon} size={13} strokeWidth={1.8} />
            <span>Chats &amp; Rooms</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "lobby"}
            onClick={() => setTab("lobby")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors duration-150 ${
              activeTab === "lobby"
                ? "bg-white text-zinc-950 shadow-xs [&_svg]:text-blue-600"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <HugeiconsIcon icon={SparklesIcon} size={13} strokeWidth={1.8} />
            <span>Open Lobby</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "inbox"}
            onClick={() => setTab("inbox")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors duration-150 ${
              activeTab === "inbox"
                ? "bg-white text-zinc-950 shadow-xs [&_svg]:text-blue-600"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <HugeiconsIcon icon={InboxIcon} size={13} strokeWidth={1.8} />
            <span>Inbox &amp; Handle</span>
          </button>
        </div>

        <div className="min-h-[420px]">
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

import {
  bytesToHex,
  computePubKeyHash,
  sign,
  SignedAuthMessages,
  type IdentityKeypair,
} from "@toku/crypto";
import { api } from "./api";

const utf8 = new TextEncoder();

export interface PushCapabilityState {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  isIos: boolean;
  isStandalonePwa: boolean;
  needsIosHomeScreen: boolean;
}

function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** Detects Web Push support and whether iOS Safari requires Add-to-Home-Screen first. */
export function detectPushCapabilities(): PushCapabilityState {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      supported: false,
      permission: "unsupported",
      isIos: false,
      isStandalonePwa: false,
      needsIosHomeScreen: false,
    };
  }

  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalonePwa =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const hasPushApi =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  return {
    supported: hasPushApi,
    permission: hasPushApi ? Notification.permission : "unsupported",
    isIos,
    isStandalonePwa,
    needsIosHomeScreen: isIos && !isStandalonePwa,
  };
}

/** Registers /sw.js, subscribes to browser PushManager, and binds the endpoint to a signed pubKeyHash. */
export async function subscribeToWebPush(
  identity: IdentityKeypair
): Promise<{ subscribed: boolean; endpoint?: string; reason?: string }> {
  const caps = detectPushCapabilities();
  if (caps.needsIosHomeScreen) {
    return { subscribed: false, reason: "ios_home_screen_required" };
  }
  if (!caps.supported) {
    return { subscribed: false, reason: "unsupported" };
  }

  const keyRes = await api.v1.api.push["vapid-public-key"].$get();
  if (!keyRes.ok) {
    return { subscribed: false, reason: "server_unavailable" };
  }
  const keyJson = await keyRes.json();
  if (!keyJson.data.enabled || !keyJson.data.publicKey) {
    return { subscribed: false, reason: "vapid_not_configured" };
  }

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (permission !== "granted") {
    return { subscribed: false, reason: "permission_denied" };
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyJson.data.publicKey),
    }));

  const p256dh = arrayBufferToBase64(subscription.getKey("p256dh"));
  const auth = arrayBufferToBase64(subscription.getKey("auth"));
  const pubKeyHash = await computePubKeyHash(identity.publicKey);
  const timestamp = Date.now();
  const signature = sign({
    identityPriv: identity.privateKey,
    message: Uint8Array.from(
      utf8.encode(
        SignedAuthMessages.subscribePush(
          pubKeyHash,
          subscription.endpoint,
          timestamp
        )
      )
    ),
  });

  const saveRes = await api.v1.api.push.subscribe.$post({
    json: {
      identityPubHex: bytesToHex(identity.publicKey),
      endpoint: subscription.endpoint,
      keys: { p256dh, auth },
      timestamp,
      signatureHex: bytesToHex(signature),
    },
  });

  if (!saveRes.ok) {
    return { subscribed: false, reason: "server_rejected" };
  }

  return { subscribed: true, endpoint: subscription.endpoint };
}

/** Removes the active Web Push subscription both locally and on the server. */
export async function unsubscribeFromWebPush(
  identity: IdentityKeypair
): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }

  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return false;

  const pubKeyHash = await computePubKeyHash(identity.publicKey);
  const timestamp = Date.now();
  const signature = sign({
    identityPriv: identity.privateKey,
    message: Uint8Array.from(
      utf8.encode(
        SignedAuthMessages.unsubscribePush(
          pubKeyHash,
          subscription.endpoint,
          timestamp
        )
      )
    ),
  });

  await api.v1.api.push.subscribe.$delete({
    json: {
      identityPubHex: bytesToHex(identity.publicKey),
      endpoint: subscription.endpoint,
      timestamp,
      signatureHex: bytesToHex(signature),
    },
  });

  await subscription.unsubscribe();
  return true;
}

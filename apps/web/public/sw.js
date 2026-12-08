const EVENT_LABELS = {
  CHAT_MESSAGE: {
    title: "New encrypted message",
    body: "Open toku to decrypt and read.",
  },
  DIRECT_INVITE: {
    title: "New private invite",
    body: "Someone invited you directly inside toku.",
  },
  INBOX_MESSAGE: {
    title: "New anonymous question",
    body: "Open your inbox to read and reply.",
  },
  INBOX_REPLY: {
    title: "New anonymous reply",
    body: "Someone replied to your message.",
  },
};

self.addEventListener("push", event => {
  let payload = { type: "CHAT_MESSAGE", channelToken: null };
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { type: "CHAT_MESSAGE", channelToken: null };
    }
  }

  const copy = EVENT_LABELS[payload.type] || EVENT_LABELS.CHAT_MESSAGE;
  let targetUrl = "/dashboard";

  if (typeof payload.channelToken === "string" && payload.channelToken) {
    if (payload.type === "INBOX_MESSAGE") {
      targetUrl = `/dashboard?inbox=${encodeURIComponent(payload.channelToken)}`;
    } else if (payload.type === "INBOX_REPLY") {
      targetUrl = `/ask/${encodeURIComponent(payload.channelToken)}`;
    } else {
      targetUrl = payload.channelToken.startsWith("dm_")
        ? `/dm/${payload.channelToken}`
        : `/room/${payload.channelToken}`;
    }
  }

  event.waitUntil(
    self.registration.showNotification(copy.title, {
      body: copy.body,
      icon: "/favicon.svg",
      badge: "/favicon.svg",
      tag: payload.channelToken || payload.type || "toku-wake",
      data: { url: targetUrl },
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(windowClients => {
        for (const client of windowClients) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

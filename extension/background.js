// Continuum — background service worker (MV3)
// Multi-tab parallel session state. Heartbeat resets dwell timer.
// Distraction detection uses per-tab captured page context for the return
// micro-recap. Positions relayed to backend continuously for resume.

// Backend API base. Point at your deployed backend before shipping the
// extension zip (users keep hitting whatever URL is baked in here).
const API_BASE = "http://localhost:8001/api";

const BLOCKLIST = [
  "tiktok.com", "instagram.com", "twitter.com", "x.com", "netflix.com",
  "reddit.com", "facebook.com", "twitch.tv", "9gag.com", "pinterest.com",
  "youtube.com/shorts",
];

// Per-tab session state (multi-tab parallel tracking)
const state = {
  token: null,
  code: null,
  sessions: {}, // tabId -> { session_id, subject, url, title, lastActive, dwellStart, rewindCount, lastContext }
  lastBlocklistSnapshot: null,
};

async function saveToken(t) { state.token = t; await chrome.storage.local.set({ ct_token: t }); }
async function loadToken() { const r = await chrome.storage.local.get(["ct_token"]); state.token = r.ct_token || null; return state.token; }

async function persistSessions() {
  try { await chrome.storage.session.set({ ct_sessions: state.sessions }); } catch {}
}
async function restoreSessions() {
  try {
    const r = await chrome.storage.session.get(["ct_sessions"]);
    if (r.ct_sessions) Object.assign(state.sessions, r.ct_sessions);
  } catch {}
}

async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const r = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  if (!r.ok) throw new Error(`API ${path} ${r.status}`);
  return r.json();
}

// ---------- pairing ----------
async function requestPairCode() {
  const { code } = await api("/pair/request", { method: "POST", body: "{}" });
  state.code = code;
  await chrome.storage.local.set({ ct_code: code });
  pollForPair(code);
  return code;
}
let pollTimer = null;
function pollForPair(code) {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const r = await fetch(`${API_BASE}/pair/status?code=${code}`);
      if (!r.ok) return;
      const data = await r.json();
      if (data.status === "paired" && data.token) {
        await saveToken(data.token);
        await chrome.storage.local.remove(["ct_code"]);
        state.code = null;
        clearInterval(pollTimer);
      }
    } catch {}
  }, 3000);
}

// ---------- capture ----------
async function captureTab(tabId, kind, extra = {}) {
  if (!state.token) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  const sess = state.sessions[tabId];
  if (!sess) return;
  let image_b64 = null;
  try {
    image_b64 = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  } catch (e) { console.warn("capture failed", e); }
  try {
    console.info(`[continuum] capture ${kind} tab=${tabId} sess=${sess.session_id} url=${tab.url}`);
    await api("/captures", {
      method: "POST",
      body: JSON.stringify({
        session_id: sess.session_id,
        kind, subject: sess.subject, url: tab.url, title: tab.title,
        image_b64, tab_id: String(tabId), ...extra,
      }),
    });
  } catch (e) { console.warn("capture post failed", e); }
}

async function startSessionForTab(tabId, subject = "General") {
  if (!state.token) return null;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return null;
  try {
    const { session_id } = await api("/sessions/start", {
      method: "POST",
      body: JSON.stringify({ subject, tab_id: String(tabId), url: tab.url, title: tab.title }),
    });
    state.sessions[tabId] = {
      session_id, subject, url: tab.url, title: tab.title,
      lastActive: Date.now(), dwellStart: Date.now(),
      lastContext: null,
    };
    await persistSessions();
    return session_id;
  } catch (e) { console.warn("start session failed", e); return null; }
}

async function endSessionForTab(tabId) {
  const s = state.sessions[tabId]; if (!s) return;
  try { await api(`/sessions/${s.session_id}/end`, { method: "POST", body: "{}" }); }
  catch (e) { console.warn("end session failed", e); }
  delete state.sessions[tabId];
  await persistSessions();
}

// ---------- distraction ----------
function isBlocked(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, "");
    const pathkey = h + u.pathname;
    return BLOCKLIST.some((d) => h === d || h.endsWith("." + d) || pathkey.includes(d));
  } catch { return false; }
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || !tab.url) return;
  if (isBlocked(tab.url)) {
    const activeSessions = Object.entries(state.sessions);
    if (activeSessions.length) {
      const [prevTabId, s] = activeSessions.sort((a, b) => b[1].lastActive - a[1].lastActive)[0];
      await captureTab(parseInt(prevTabId), "distraction_snapshot");
      state.lastBlocklistSnapshot = {
        tabId: parseInt(prevTabId),
        title: s.title, url: s.url,
        context: s.lastContext,
      };
    }
  } else if (state.sessions[tabId]) {
    state.sessions[tabId].lastActive = Date.now();
    if (state.lastBlocklistSnapshot && state.lastBlocklistSnapshot.tabId === tabId) {
      const ctx = state.lastBlocklistSnapshot.context;
      let detail = state.sessions[tabId].title || "your page";
      if (ctx && ctx.snippet) detail = `“${ctx.snippet}”`;
      chrome.tabs.sendMessage(tabId, { type: "micro-recap", detail }).catch(() => {});
      state.lastBlocklistSnapshot = null;
    }
  }
  await persistSessions();
});

chrome.tabs.onRemoved.addListener((tabId) => { endSessionForTab(tabId); });

// ---------- dwell alarm — resets on activity heartbeat ----------
chrome.alarms.create("continuum-dwell", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "continuum-dwell") {
    const now = Date.now();
    for (const [tabId, s] of Object.entries(state.sessions)) {
      if (now - s.dwellStart >= 4 * 60 * 1000) {
        console.info(`[continuum] dwell trigger tab=${tabId} after ${(now-s.dwellStart)/1000}s`);
        await captureTab(parseInt(tabId), "dwell", { note: "4+ min of focused activity" });
        s.dwellStart = now;
      }
    }
    await persistSessions();
  }
});

// ---------- messages ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const tabId = sender.tab?.id;
    if (msg.type === "get-pair-code") {
      if (!state.token && !state.code) await requestPairCode();
      const r = await chrome.storage.local.get(["ct_code", "ct_token"]);
      sendResponse({ code: r.ct_code || null, token: r.ct_token || null });
    } else if (msg.type === "start-session") {
      const sid = await startSessionForTab(tabId, msg.subject);
      sendResponse({ session_id: sid });
    } else if (msg.type === "end-session") {
      await endSessionForTab(tabId);
      sendResponse({ ok: true });
    } else if (msg.type === "capture") {
      // Unified capture entrypoint from content script
      try {
        const tab = await chrome.tabs.get(tabId).catch(() => null);
        const sess = state.sessions[tabId];
        if (!sess || !tab) { sendResponse({ error: "no-session" }); return; }
        let image_b64 = null;
        try { image_b64 = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }); }
        catch (e) {
          console.warn("captureVisibleTab failed:", e);
          chrome.tabs.sendMessage(tabId, { type: "capture-error" }).catch(() => {});
          sendResponse({ error: "capture-denied" }); return;
        }
        await api("/captures", {
          method: "POST",
          body: JSON.stringify({
            session_id: sess.session_id, kind: msg.kind, subject: msg.subject || sess.subject,
            url: tab.url, title: tab.title, image_b64, tab_id: String(tabId),
            note: msg.note || null, video_timestamp: msg.video_timestamp || null,
            page_text: msg.page_text || null,
          }),
        });
        console.info(`[continuum] capture ${msg.kind} tab=${tabId}`);
        sendResponse({ ok: true });
      } catch (e) { sendResponse({ error: String(e) }); }
    } else if (msg.type === "manual-capture") {
      await captureTab(tabId, "manual", { note: msg.note });
      sendResponse({ ok: true });
    } else if (msg.type === "open-permissions") {
      chrome.tabs.create({ url: "chrome://extensions/" });
      sendResponse({ ok: true });
    } else if (msg.type === "open-mic-settings") {
      chrome.tabs.create({ url: "chrome://settings/content/microphone" });
      sendResponse({ ok: true });
    } else if (msg.type === "heartbeat") {
      // reset dwell timer + record last-active + context snippet
      const s = state.sessions[tabId];
      if (s) {
        s.dwellStart = Date.now();
        s.lastActive = Date.now();
        if (msg.context) s.lastContext = msg.context;
        await persistSessions();
        try { await api("/heartbeat", { method: "POST", body: JSON.stringify({ session_id: s.session_id, tab_id: String(tabId) }) }); } catch {}
      }
      sendResponse({ ok: true });
    } else if (msg.type === "position") {
      // relay to backend
      try {
        await api("/positions", {
          method: "POST",
          body: JSON.stringify({
            session_id: msg.session_id, url: msg.url, tab_id: String(tabId),
            scroll_pct: msg.scroll_pct, video_time: msg.video_time,
            video_duration: msg.video_duration, title: msg.title,
          }),
        });
      } catch (e) {}
      sendResponse({ ok: true });
    } else if (msg.type === "get-position") {
      try {
        const r = await api(`/positions?url=${encodeURIComponent(msg.url)}`);
        sendResponse({ position: r.position });
      } catch { sendResponse({ position: null }); }
    } else if (msg.type === "safety-flush") {
      // final write on beforeunload
      try {
        await api("/positions", { method: "POST", body: JSON.stringify(msg) });
      } catch {}
      sendResponse({ ok: true });
    } else if (msg.type === "video-signal") {
      const s = state.sessions[tabId];
      if (s) {
        if ((msg.rewindCount && msg.rewindCount >= 2) || msg.event === "slowdown") {
          await captureTab(tabId, "video_signal", {
            video_timestamp: msg.currentTime,
            note: msg.event === "slowdown" ? "playback slowdown" : `${msg.rewindCount} rewinds in 30s window`,
          });
        }
      }
      sendResponse({ ok: true });
    } else if (msg.type === "set-subject") {
      if (state.sessions[tabId]) state.sessions[tabId].subject = msg.subject;
      await persistSessions();
      sendResponse({ ok: true });
    } else if (msg.type === "braindump-audio") {
      try {
        await api("/braindump/audio", {
          method: "POST",
          body: JSON.stringify({ session_id: msg.session_id, audio_b64: msg.audio_b64 }),
        });
      } catch (e) { console.warn("braindump-audio post failed", e); }
      sendResponse({ ok: true });
    } else if (msg.type === "braindump-text") {
      try {
        await api("/braindump", {
          method: "POST",
          body: JSON.stringify({ session_id: msg.session_id, transcript: msg.transcript }),
        });
      } catch {}
      sendResponse({ ok: true });
    } else if (msg.type === "logout") {
      await chrome.storage.local.remove(["ct_token"]);
      state.token = null;
      sendResponse({ ok: true });
    } else if (msg.type === "status") {
      sendResponse({ paired: !!state.token, code: state.code, activeSessions: Object.keys(state.sessions).length });
    }
  })();
  return true;
});

chrome.runtime.onStartup.addListener(async () => { await loadToken(); await restoreSessions(); });
chrome.runtime.onInstalled.addListener(async () => { await loadToken(); await restoreSessions(); });
(async () => { await loadToken(); await restoreSessions(); })();

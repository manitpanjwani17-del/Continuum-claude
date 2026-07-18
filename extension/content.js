// Continuum content script — Hovering Board.
// New: auto-capture every 20s, capture at 5s after start + at end,
// double-click orb also captures, page_text extraction sent with each capture.
(function () {
  if (window.__continuum_injected) return;
  window.__continuum_injected = true;

  const state = { session: null, subject: "General", recording: false, autoTimer: null, startAt: 0, rewinds: [], lastContext: null };

  chrome.runtime.sendMessage({ type: "get-position", url: location.href }).then((res) => {
    if (!res || !res.position) return;
    const p = res.position;
    if (typeof p.scroll_pct === "number") {
      setTimeout(() => {
        const h = document.documentElement.scrollHeight - window.innerHeight;
        if (h > 0) window.scrollTo({ top: h * p.scroll_pct, behavior: "smooth" });
      }, 800);
    }
    if (typeof p.video_time === "number") {
      const tryV = () => {
        const v = document.querySelector("video");
        if (v && v.duration) { v.currentTime = p.video_time; return; }
        setTimeout(tryV, 500);
      };
      tryV();
    }
  }).catch(() => {});

  const board = document.createElement("div");
  board.id = "continuum-board";
  board.innerHTML = `
    <div id="ct-orb" data-state="idle" title="Continuum · drag me · double-tap to capture">
      <div id="ct-orb-mark">
        <svg viewBox="0 0 100 100" width="26" height="26" aria-hidden="true">
          <rect x="0" y="0" width="100" height="100" rx="15" fill="#0A0A0A"/>
          <path d="M 60 30 A 22 22 0 1 0 60 70" stroke="#E50914" stroke-width="12" stroke-linecap="round" fill="none"/>
          <path d="M 40 30 A 22 22 0 1 1 40 70" stroke="#FF3B4F" stroke-width="12" stroke-linecap="round" fill="none"/>
        </svg>
      </div>
      <div id="ct-status">
        <div id="ct-status-label">Continuum</div>
        <div id="ct-status-hint"></div>
      </div>
    </div>
    <div id="ct-panel">
      <div class="ct-row">
        <button id="ct-timer" data-testid="ct-timer">Start session</button>
        <button id="ct-bookmark" data-testid="ct-bookmark" title="Bookmark this moment">
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M3 2h8v11l-4-2.5L3 13V2z" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>
        </button>
      </div>
      <div class="ct-row">
        <select id="ct-subject" data-testid="ct-subject">
          <option>General</option><option>Math</option><option>Science</option>
          <option>Reading</option><option>Coding</option><option>Custom</option>
        </select>
      </div>
      <div id="ct-microtext"></div>
    </div>
    <div id="ct-rec-overlay" style="display:none">
      <div class="ct-rec-inner">
        <div class="ct-rec-ring"></div>
        <div class="ct-rec-label">Brain dump — <span id="ct-rec-count">10</span>s</div>
      </div>
    </div>
    <div id="ct-perm-banner" style="display:none">
      <div class="ct-perm-inner">
        <strong>Continuum couldn't take a screenshot.</strong>
        <span>Chrome needs permission for tab captures. Open chrome://extensions, find Continuum, and enable Site access → On all sites.</span>
        <button id="ct-perm-open">Open extensions page</button>
        <button id="ct-perm-close">Dismiss</button>
      </div>
    </div>
    <div id="ct-mic-banner" style="display:none">
      <div class="ct-perm-inner">
        <strong>Microphone access blocked.</strong>
        <span>Continuum records a 10-second brain dump at the end of each session. Click the padlock icon in your address bar → Site settings → allow Microphone, then end another session.</span>
        <button id="ct-mic-open">Open site settings</button>
        <button id="ct-mic-close">Dismiss</button>
      </div>
    </div>
  `;
  document.documentElement.appendChild(board);

  const orb = board.querySelector("#ct-orb");
  const timerBtn = board.querySelector("#ct-timer");
  const bookBtn = board.querySelector("#ct-bookmark");
  const subjSel = board.querySelector("#ct-subject");
  const statusLabel = board.querySelector("#ct-status-label");
  const statusHint = board.querySelector("#ct-status-hint");
  const microEl = board.querySelector("#ct-microtext");
  const recEl = board.querySelector("#ct-rec-overlay");
  const recCount = board.querySelector("#ct-rec-count");
  const permBanner = board.querySelector("#ct-perm-banner");
  const micBanner = board.querySelector("#ct-mic-banner");
  board.querySelector("#ct-perm-open").addEventListener("click", () => {
    // Open a helper tab that guides them; the extension itself opens chrome://extensions
    chrome.runtime.sendMessage({ type: "open-permissions" });
    permBanner.style.display = "none";
  });
  board.querySelector("#ct-perm-close").addEventListener("click", () => { permBanner.style.display = "none"; });
  board.querySelector("#ct-mic-open").addEventListener("click", () => {
    // chrome://settings/content/microphone lets the user flip mic permission globally
    chrome.runtime.sendMessage({ type: "open-mic-settings" });
    micBanner.style.display = "none";
  });
  board.querySelector("#ct-mic-close").addEventListener("click", () => { micBanner.style.display = "none"; });

  // draggable + dblclick capture
  let drag = null, downAt = 0, moved = false;
  orb.addEventListener("mousedown", (e) => {
    if (e.target.closest("button, select")) return;
    downAt = Date.now(); moved = false;
    drag = { x: e.clientX, y: e.clientY, sx: board.offsetLeft, sy: board.offsetTop };
    e.preventDefault();
  });
  document.addEventListener("mousemove", (e) => {
    if (!drag) return;
    moved = true;
    board.style.left = (drag.sx + e.clientX - drag.x) + "px";
    board.style.top = (drag.sy + e.clientY - drag.y) + "px";
    board.style.right = "auto"; board.style.bottom = "auto";
  });
  document.addEventListener("mouseup", () => drag = null);

  orb.addEventListener("dblclick", async (e) => {
    if (e.target.closest("button, select")) return;
    if (!state.session) { microText("Start a session first."); return; }
    flash();
    const ok = await sendCapture("manual", { note: "double-tap" });
    microText(ok ? "Captured." : "Capture blocked — check permission");
  });

  const setState = (s) => orb.dataset.state = s;
  const flash = () => { orb.classList.add("ct-flash"); setTimeout(() => orb.classList.remove("ct-flash"), 500); };
  const microText = (t, ms = 5000) => {
    microEl.textContent = t; microEl.style.opacity = "1";
    clearTimeout(microEl._t);
    microEl._t = setTimeout(() => microEl.style.opacity = "0", ms);
  };

  function extractPageText() {
    // Prioritize main content, skip nav/footer/aside
    const scope = document.querySelector("main, article, [role=main], .content, #content") || document.body;
    let text = (scope.innerText || "").replace(/\s+/g, " ").trim();
    // Collapse multi-space; cap at 4000 chars so backend prompt stays small
    return text.slice(0, 4000);
  }

  async function sendCapture(kind, extra = {}) {
    const payload = {
      kind, subject: state.subject,
      note: extra.note || null,
      video_timestamp: extra.video_timestamp || null,
      page_text: extractPageText(),
    };
    const r = await chrome.runtime.sendMessage({ type: "capture", ...payload });
    if (r && r.error) {
      permBanner.style.display = "flex";
      return false;
    }
    return true;
  }

  // ---------- session start/end ----------
  timerBtn.addEventListener("click", async () => {
    if (!state.session) {
      const r = await chrome.runtime.sendMessage({ type: "start-session", subject: subjSel.value });
      if (!r?.session_id) { microText("Sign in + pair extension first."); return; }
      state.session = r.session_id;
      state.startAt = Date.now();
      state.subject = subjSel.value;
      timerBtn.textContent = "End session";
      setState("recording");
      statusLabel.textContent = "Recording";
      statusHint.textContent = "double-tap for screenshot";
      microText("Session started — capturing every 20s");

      // 5s-after-start capture
      setTimeout(() => { if (state.session) sendCapture("session_start"); }, 5000);
      // recurring 20s auto captures
      clearInterval(state.autoTimer);
      state.autoTimer = setInterval(() => {
        if (!state.session) return;
        sendCapture("auto");
      }, 20000);
    } else {
      clearInterval(state.autoTimer); state.autoTimer = null;
      await sendCapture("session_end", { note: "final frame" });
      await recordBrainDump(state.session);
      await chrome.runtime.sendMessage({ type: "end-session" });
      state.session = null;
      timerBtn.textContent = "Start session";
      setState("idle");
      statusLabel.textContent = "Continuum";
      statusHint.textContent = "";
      microText("Session ended. Recap will render.");
    }
  });

  bookBtn.addEventListener("click", async () => {
    if (!state.session) { microText("Start a session first."); return; }
    flash();
    const ok = await sendCapture("manual");
    microText(ok ? "Bookmarked." : "Capture blocked — check permission");
  });

  subjSel.addEventListener("change", () => {
    state.subject = subjSel.value;
    chrome.runtime.sendMessage({ type: "set-subject", subject: subjSel.value });
  });

  // ---------- video signal + position tracking + brain dump (unchanged) ----------
  document.addEventListener("play", (e) => {
    if (!(e.target instanceof HTMLVideoElement)) return;
    const v = e.target;
    let last = v.currentTime;
    v.addEventListener("seeked", () => {
      if (v.currentTime < last - 5) {
        const now = Date.now();
        state.rewinds = state.rewinds.filter((t) => now - t <= 30000);
        state.rewinds.push(now);
        if (state.session) sendCapture("video_signal", { video_timestamp: v.currentTime });
      }
      last = v.currentTime;
    });
  }, true);

  setInterval(() => {
    if (!state.session) return;
    const h = document.documentElement.scrollHeight - window.innerHeight;
    const scroll_pct = h > 0 ? window.scrollY / h : 0;
    const v = document.querySelector("video");
    chrome.runtime.sendMessage({
      type: "position", session_id: state.session, url: location.href,
      title: document.title, scroll_pct,
      video_time: v ? v.currentTime : null, video_duration: v ? v.duration : null,
    });
  }, 8000);

  async function recordBrainDump(sessionId) {
    if (state.recording) return;
    state.recording = true;
    let stream = null;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (err) {
      state.recording = false;
      // NotAllowedError = user denied. NotFoundError = no mic. Both -> banner.
      if (err && (err.name === "NotAllowedError" || err.name === "NotFoundError" || err.name === "SecurityError")) {
        micBanner.style.display = "flex";
      }
      return;
    }
    recEl.style.display = "flex";
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm" });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.start();
    for (let s = 10; s > 0; s--) { recCount.textContent = String(s); await new Promise((r) => setTimeout(r, 1000)); }
    rec.stop(); await new Promise((r) => (rec.onstop = r));
    recEl.style.display = "none";
    stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: "audio/webm" });
    const b64 = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
    chrome.runtime.sendMessage({ type: "braindump-audio", session_id: sessionId, audio_b64: b64 });
    state.recording = false;
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "micro-recap" && msg.detail) microText("Welcome back — " + msg.detail);
    if (msg.type === "state") setState(msg.state);
    if (msg.type === "capture-error") permBanner.style.display = "flex";
  });

  window.addEventListener("beforeunload", () => {
    if (state.session) {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const scroll_pct = h > 0 ? window.scrollY / h : 0;
      const v = document.querySelector("video");
      chrome.runtime.sendMessage({
        type: "safety-flush", session_id: state.session, url: location.href,
        scroll_pct, video_time: v ? v.currentTime : null, title: document.title,
      });
    }
  });
})();

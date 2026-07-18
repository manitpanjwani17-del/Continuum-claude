const $ = (s) => document.querySelector(s);

async function refresh() {
  const status = await chrome.runtime.sendMessage({ type: "status" });
  const content = $("#content");
  if (status.paired) {
    content.innerHTML = `
      <p class="status paired">· Paired ·</p>
      <p>The Hovering Board is now active on every tab. Start a session with the orb bottom-right.</p>
      <button class="ghost" id="logout">Unpair this device</button>
    `;
    $("#logout").onclick = async () => { await chrome.runtime.sendMessage({ type: "logout" }); refresh(); };
    return;
  }
  const r = await chrome.runtime.sendMessage({ type: "get-pair-code" });
  content.innerHTML = `
    <p class="status">Pair with your account</p>
    <div class="code">${r.code || "······"}</div>
    <p>Sign in on <a href="https://session-replay-1.preview.emergentagent.com/connect" target="_blank">continuum.app/connect</a> and enter this code.</p>
    <button id="refresh">Refresh status</button>
  `;
  $("#refresh").onclick = refresh;
}
refresh();
setInterval(refresh, 4000);

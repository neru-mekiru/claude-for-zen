// background.js — bridge: native messaging ⇄ Zen tabs. Requests come from claude-for-zen-host.py (started by Zen itself),
// which receives them from the claude-for-zen-mcp.py MCP server over a unix socket. Reply: {id, result} or {id, error}, images as base64.
"use strict";

const HOST = "claude_for_zen";
let port = null;
let retry = 1000;
let current = null;                       // the tab Claude is working in right now
const mine = new Set();                   // tabs Claude opened
const shot = new Map();                   // tabId → {k: css px per screenshot pixel, w, h}
let style = "hand";
let thoughtT = 0;

browser.storage.local.get("style").then((s) => { if (s.style) style = s.style; });

function connect() {
  try {
    port = browser.runtime.connectNative(HOST);
  } catch (e) {
    console.warn("claude-for-zen: connectNative", e);
    return setTimeout(connect, (retry = Math.min(retry * 2, 30000)));
  }
  port.onMessage.addListener(onRequest);
  port.onDisconnect.addListener((p) => {
    console.warn("claude-for-zen: host disconnected", p.error || browser.runtime.lastError);
    port = null;
    badge(false);
    setTimeout(connect, (retry = Math.min(retry * 2, 30000)));
  });
  port.postMessage({ hello: 1, version: browser.runtime.getManifest().version });
  retry = 1000;
  badge(true);
}

function badge(on) {
  browser.browserAction.setTitle({ title: on ? "Claude for Zen: connected" : "Claude for Zen: no connection to the host" });
  browser.browserAction.setBadgeText({ text: on ? "" : "!" });
  browser.browserAction.setBadgeBackgroundColor({ color: "#c4633f" });
}

async function onRequest(msg) {
  if (!msg || msg.id == null) return;
  let out;
  try {
    out = { id: msg.id, result: await run(msg.tool, msg.args || {}) };
  } catch (e) {
    out = { id: msg.id, error: String(e?.message || e) };
  }
  try { port?.postMessage(out); } catch (e) { console.warn("claude-for-zen: failed to send reply", e); }
}

// ---------------- tabs ----------------
async function tabOf(args) {
  let id = args.tabId != null ? Number(args.tabId) : current;
  let tab = null;
  if (id != null) tab = await browser.tabs.get(id).catch(() => null);
  if (!tab) {
    if (args.tabId != null) throw new Error(`no tab ${args.tabId} — see tabs_context`);
    [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab) throw new Error("no open tabs");
  }
  current = tab.id;
  return tab;
}

const restricted = (url) => !/^(https?|file):/.test(url || "") || /^https:\/\/(addons\.mozilla\.org|accounts-static\.cdn\.mozilla\.net)\//.test(url);

async function toPage(tab, action, args = {}) {
  if (restricted(tab.url)) throw new Error(`${tab.url} is off-limits to extensions (about:, addons.mozilla.org…) — open a regular site`);
  const msg = { cfz: 1, action, args, style };
  let r;
  try {
    r = await browser.tabs.sendMessage(tab.id, msg, { frameId: 0 });
  } catch (e) {
    // the tab was opened before the extension was installed — inject the scripts
    await browser.tabs.executeScript(tab.id, { file: "overlay.js", runAt: "document_idle" });
    await browser.tabs.executeScript(tab.id, { file: "content.js", runAt: "document_idle" });
    r = await browser.tabs.sendMessage(tab.id, msg, { frameId: 0 });
  }
  if (!r) throw new Error("the page did not respond");
  if (r.error) throw new Error(r.error);
  return r.result;
}

function waitLoad(tabId, ms = 20000) {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; browser.tabs.onUpdated.removeListener(on); clearTimeout(t); setTimeout(resolve, 150); };
    const on = (id, info) => { if (id === tabId && info.status === "complete") fin(); };
    const t = setTimeout(fin, ms);
    browser.tabs.onUpdated.addListener(on);
    browser.tabs.get(tabId).then((t2) => { if (t2.status === "complete" && !t2.url.startsWith("about:blank")) setTimeout(() => browser.tabs.get(tabId).then((t3) => t3.status === "complete" && fin()), 400); });
  });
}

const fixUrl = (u) => /^[a-z][\w+.-]*:/i.test(u) ? u : "https://" + u;

// External tooling parses this exact text ("window N (focused)", "  [id] <title> — <url>  (<marks>)"):
// change the parser before changing the format.
async function tabsContext() {
  const wins = await browser.windows.getAll({ populate: true, windowTypes: ["normal"] });
  const lines = [];
  for (const w of wins) {
    lines.push(`window ${w.id}${w.focused ? " (focused)" : ""}${w.incognito ? " private" : ""}`);
    for (const t of w.tabs) {
      const marks = [t.active && "active", mine.has(t.id) && "opened by Claude", t.id === current && "← Claude's current", t.pinned && "pinned"].filter(Boolean);
      lines.push(`  [${t.id}] ${t.title?.slice(0, 80) || "(untitled)"} — ${t.url}${marks.length ? "  (" + marks.join(", ") + ")" : ""}`);
    }
  }
  return lines.join("\n") + `\n\nClicks/typing/screenshots without tabId go to tab ${current ?? "active"}. Prefer tabs_create for a new tab: it opens in the background and won't disturb the user.`;
}

// ---------------- screenshot ----------------
async function capture(tab, region) {
  let vp = null;
  const can = !restricted(tab.url);
  if (can) vp = await toPage(tab, "capture", { on: true }).catch(() => null);
  try {
    const dpr = vp?.dpr || 1;
    const W = vp?.w || tab.width, H = vp?.h || tab.height;
    if (region) {
      const s = shot.get(tab.id) || { k: 1 };
      const [x0, y0, x1, y1] = region.map((v) => v * s.k);
      const rect = { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
      const scale = Math.min(dpr * 2, 1568 / Math.max(rect.width, rect.height));
      const data = await browser.tabs.captureTab(tab.id, { format: "png", rect, scale });
      return { data, w: Math.round(rect.width * scale), h: Math.round(rect.height * scale), k: 1 / scale };
    }
    // frame in viewport css pixels; large screens are scaled down to 1568 on the long side
    const fit = Math.min(1, 1568 / Math.max(W, H));
    const data = await browser.tabs.captureTab(tab.id, { format: "png", scale: fit });
    const s = { k: 1 / fit, w: Math.round(W * fit), h: Math.round(H * fit) };
    shot.set(tab.id, s);
    return { data, ...s };
  } finally {
    if (vp) await toPage(tab, "capture", { on: false }).catch(() => {});
  }
}

const img = (dataUrl) => ({ mime: dataUrl.slice(5, dataUrl.indexOf(";")), data: dataUrl.slice(dataUrl.indexOf(",") + 1) });

function toCss(tab, p) {
  if (!p) return p;
  const k = shot.get(tab.id)?.k || 1;
  return [Number(p[0]) * k, Number(p[1]) * k];
}

async function think(tab, text) {
  if (!text || restricted(tab.url)) return;
  clearTimeout(thoughtT);
  await toPage(tab, "thinking", { text }).catch(() => {});
  thoughtT = setTimeout(() => toPage(tab, "thinking", { text: null }).catch(() => {}), 9000);
}

// ---------------- tools ----------------
async function run(tool, a) {
  switch (tool) {
    case "ping": return { text: "pong" };
    case "tabs_context": return { text: await tabsContext() };
    case "tabs_create": {
      const t = await browser.tabs.create({ url: a.url ? fixUrl(a.url) : "about:blank", active: !!a.foreground });
      mine.add(t.id); current = t.id;
      if (a.url) await waitLoad(t.id);
      const t2 = await browser.tabs.get(t.id);
      return { text: `opened tab [${t.id}] ${t2.title || ""} — ${t2.url}${a.foreground ? "" : " (in background)"}` };
    }
    case "tabs_close": {
      const tab = await tabOf(a);
      await browser.tabs.remove(tab.id);
      mine.delete(tab.id); if (current === tab.id) current = null;
      return { text: `closed [${tab.id}]` };
    }
    case "tabs_select": {
      const tab = await tabOf(a);
      await browser.tabs.update(tab.id, { active: true });
      return { text: `tab [${tab.id}] is now in the foreground` };
    }
    case "navigate": {
      const tab = await tabOf(a);
      await think(tab, a.thought);
      if (a.url === "back") await browser.tabs.goBack(tab.id);
      else if (a.url === "forward") await browser.tabs.goForward(tab.id);
      else if (a.url === "reload") await browser.tabs.reload(tab.id);
      else await browser.tabs.update(tab.id, { url: fixUrl(a.url) });
      await waitLoad(tab.id);
      const t2 = await browser.tabs.get(tab.id);
      return { text: `[${tab.id}] ${t2.title} — ${t2.url}` };
    }
    case "read_page": case "find": case "get_page_text": case "form_input": case "javascript_exec": {
      const tab = await tabOf(a);
      await think(tab, a.thought);
      const r = await toPage(tab, tool, a);
      return { text: typeof r === "string" ? r : JSON.stringify(r) };
    }
    case "thinking": {
      const tab = await tabOf(a);
      await toPage(tab, "thinking", { text: a.text || null, ms: a.ms || 0 });
      return { text: "ok" };
    }
    case "set_style": {
      style = a.name; await browser.storage.local.set({ style });
      return { text: `overlay style: ${style}` };
    }
    case "computer": {
      const tab = await tabOf(a);
      await think(tab, a.thought);
      const act = a.action;
      if (act === "screenshot") {
        const s = await capture(tab);
        return { text: `screenshot ${s.w}×${s.h} — tab [${tab.id}] ${tab.title}. Click coordinates are in pixels of this screenshot.`, images: [img(s.data)] };
      }
      if (act === "zoom") {
        if (!a.region) throw new Error("zoom: region [x0, y0, x1, y1] in screenshot pixels is required");
        const s = await capture(tab, a.region);
        return { text: `zoomed ${a.region.join(",")} → ${s.w}×${s.h} (view only; clicks use regular screenshot coordinates)`, images: [img(s.data)] };
      }
      if (act === "wait") { await new Promise((r) => setTimeout(r, Math.min(10, a.duration || 1) * 1000)); return { text: "waited" }; }
      const pa = { ...a, coordinate: toCss(tab, a.coordinate), start_coordinate: toCss(tab, a.start_coordinate) };
      const r = await toPage(tab, act, pa);
      // the click may have navigated away — wait for the load
      if (["left_click", "double_click", "key"].includes(act)) {
        await new Promise((res) => setTimeout(res, 120));
        const t2 = await browser.tabs.get(tab.id);
        if (t2.status === "loading") { await waitLoad(tab.id, 15000); const t3 = await browser.tabs.get(tab.id); return { text: `${r}\n→ opened ${t3.title} — ${t3.url}` }; }
      }
      return { text: String(r) };
    }
    default: throw new Error("unknown tool " + tool);
  }
}

browser.tabs.onRemoved.addListener((id) => { mine.delete(id); shot.delete(id); if (current === id) current = null; });
connect();

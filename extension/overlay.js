// overlay.js — Claude's visible layer over the page: its own arrow (the same one as the "hand" MCP / AgentCursors.qml),
// a "Claude · action" label, click ripple, element highlight, a "thinking…" pill with the thought, typing.
// The user's real cursor and focus are untouched: the layer is pointer-events: none, in a closed shadow root.
// All motion is transform/opacity via Web Animations (compositor), no on/off jumps.
// Three styles: hand | expressive | glow (window.__cfzStyle or setStyle()).
(() => {
  if (window.__cfzOverlay) return;

  const TINT = "#c4633f";
  const EMPH = "cubic-bezier(0.2, 0, 0, 1)";          // M3 emphasized
  const STD = "cubic-bezier(0.4, 0, 0.2, 1)";         // M3 standard
  const INOUT = "cubic-bezier(0.65, 0, 0.35, 1)";     // InOutCubic, as in AgentCursors.qml
  const SPRING = "cubic-bezier(0.34, 1.45, 0.64, 1)"; // spring with overshoot (expressive spatial)
  const CURSOR = (typeof browser !== "undefined" && browser.runtime?.getURL)
    ? browser.runtime.getURL("icons/cursor-claude.png")
    : (window.__cfzCursorUrl || "icons/cursor-claude.png");

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const live = () => !document.hidden && !reduced();     // animations don't run in a background tab — jump to the end state
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- M3 shapes (polar: circle, "cookie", "sunny") ----------
  function shapePath(n, a, rot = 0, R = 50, cx = 50, cy = 50, pts = 144) {
    let d = "";
    for (let i = 0; i <= pts; i++) {
      const t = (i / pts) * Math.PI * 2;
      // soft petals: a cosine pulled towards a plateau — closer to Cookie/SoftBurst than a pure sine
      const c = Math.cos(n * (t + rot));
      const r = R * (1 - a + a * Math.sign(c) * Math.pow(Math.abs(c), 0.7));
      d += (i ? "L" : "M") + (cx + r * Math.cos(t)).toFixed(2) + " " + (cy + r * Math.sin(t)).toFixed(2);
    }
    return d + "Z";
  }

  const CSS = `
  :host { all: initial; }
  .root { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; overflow: hidden;
          font-family: "Instrument Sans", "Rubik", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  .root.capture { visibility: hidden; }
  .ghost { position: absolute; left: 0; top: 0; width: 1px; height: 1px; opacity: 0; will-change: transform, opacity; }
  .ghost img { position: absolute; left: -2px; top: -2px; width: 32px; height: 32px; image-rendering: pixelated;
               filter: drop-shadow(0 1px 2px rgba(0,0,0,.25)); }
  .tag { position: absolute; left: 12px; top: 16px; height: 22px; border-radius: 11px; background: ${TINT};
         color: #fff; font-size: 12px; font-weight: 600; line-height: 22px; padding: 0 8px; white-space: nowrap;
         box-shadow: 0 2px 6px rgba(60,20,5,.25); transform-origin: 0 50%; }
  .tag .verb { display: inline-block; overflow: hidden; vertical-align: top; max-width: 0; opacity: 0;
               transition: max-width .32s ${EMPH}, opacity .2s linear; }
  .tag.on .verb { max-width: 140px; opacity: 1; }
  .fx { position: absolute; left: 0; top: 0; pointer-events: none; }
  .ring { width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; border: 2px solid ${TINT}; box-sizing: border-box; }
  .disc { width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%;
          background: radial-gradient(circle, rgba(196,99,63,.45) 0%, rgba(196,99,63,.22) 45%, rgba(196,99,63,0) 70%); }
  .burst { width: 44px; height: 44px; margin: -22px 0 0 -22px; }
  .hl { position: absolute; left: 0; top: 0; border-radius: 12px; opacity: 0; transform-origin: center; }
  .hl.hand { background: rgba(196,99,63,.14); }
  .hl.expressive { background: rgba(196,99,63,.18); }
  .hl.glow { background: rgba(196,99,63,.08); box-shadow: 0 0 0 6px rgba(196,99,63,.10), 0 0 28px 6px rgba(196,99,63,.30); }
  .think { position: absolute; left: 50%; bottom: 20px; width: max-content; max-width: min(560px, calc(100vw - 48px)); min-height: 44px;
           display: flex; align-items: center; gap: 10px; padding: 0 18px 0 12px; border-radius: 22px; box-sizing: border-box;
           background: #2d2421; color: #f6e2da; font-size: 14px; line-height: 18px; opacity: 0;
           box-shadow: 0 6px 24px rgba(30,10,4,.28), 0 1px 3px rgba(30,10,4,.2); transform-origin: 50% 100%; }
  .think .txt { padding: 12px 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .think .who { color: #ffb59c; font-weight: 600; margin-right: 6px; }
  .think svg { flex: none; width: 24px; height: 24px; }
  .think.hand .dot { display: block; width: 10px; height: 10px; margin: 0 4px 0 6px; border-radius: 50%; background: #ffb59c; flex: none; }
  .think.near { left: 0; bottom: auto; top: 0; min-height: 34px; border-radius: 17px; padding: 0 14px 0 8px; font-size: 13px;
                max-width: 320px; transform-origin: 0 0; }
  .think.near .txt { padding: 8px 0; }
  .think.near svg { width: 20px; height: 20px; }
  .ht { position: absolute; left: 0; top: 0; pointer-events: none; }
  .code { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); width: max-content;
          max-width: min(640px, calc(100vw - 48px)); padding: 10px 16px 10px 14px; border-radius: 20px; box-sizing: border-box;
          background: #1b1517; color: #f2e9e4; opacity: 0; box-shadow: 0 6px 24px rgba(30,10,4,.28), 0 1px 3px rgba(30,10,4,.2); }
  .code .hd { font-size: 12px; font-weight: 600; color: #ffb59c; margin-bottom: 4px; }
  .code .src { font: 13px/18px "JetBrains Mono", "Noto Sans Mono", ui-monospace, monospace; white-space: pre-wrap; word-break: break-all;
               max-height: 36px; overflow: hidden; }
  .code .car { display: inline-block; width: 3px; height: 15px; margin-left: 1px; vertical-align: -2px; border-radius: 1.5px; background: ${TINT}; }
  .code .car.blink { animation: wblink .84s steps(1) infinite; }
  @keyframes wblink { 50% { opacity: .15; } }
  .code .res { font: 13px/18px "JetBrains Mono", "Noto Sans Mono", ui-monospace, monospace; margin-top: 4px; color: #cfe8c8;
               white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .code .res.err { color: #ffb4a8; }
  .field { position: absolute; left: 0; top: 0; display: flex; align-items: center; box-sizing: border-box; padding: 0 8px;
           border-radius: 8px; background: #1b1517; color: #f2e9e4; font: 14px "Noto Sans", system-ui, sans-serif; opacity: 0;
           white-space: nowrap; overflow: hidden; }
  .field .car { display: inline-block; width: 3px; height: 16px; margin-left: 2px; border-radius: 1.5px; background: ${TINT}; flex: none; }
  `;

  class Overlay {
    constructor() {
      this.style = window.__cfzStyle || "hand";
      this.pos = null;                 // arrow position (viewport coordinates)
      this.shown = false;
      this.idleT = 0;
      this.thinkT = 0;
      this.loaderRaf = 0;
    }

    mount() {
      if (this.host?.isConnected) return;
      this.host = document.createElement("cfz-overlay");
      this.host.setAttribute("aria-hidden", "true");
      const sr = this.host.attachShadow({ mode: "closed" });
      sr.innerHTML = `<style>${CSS}</style><div class="root">
        <div class="hl"></div>
        <div class="ghost"><img alt=""><div class="tag"><span class="name">Claude</span><span class="verb"></span></div></div>
        <div class="think"><span class="lead"></span><span class="txt"></span></div></div>`;
      this.root = sr.querySelector(".root");
      this.ghost = sr.querySelector(".ghost");
      this.tag = sr.querySelector(".tag");
      this.verbEl = sr.querySelector(".verb");
      this.hl = sr.querySelector(".hl");
      this.think = sr.querySelector(".think");
      this.lead = sr.querySelector(".lead");
      this.txt = sr.querySelector(".txt");
      sr.querySelector("img").src = CURSOR;
      (document.documentElement || document).appendChild(this.host);
      this.applyStyle();
    }

    setStyle(s) { this.style = s; window.__cfzStyle = s; if (this.host) this.applyStyle(); }

    applyStyle() {
      this.hl.className = "hl " + this.style;
      this.think.className = "think " + this.style + (this.style === "glow" ? " near" : "");
      this.lead.innerHTML = this.style === "hand" ? '<span class="dot"></span>'
        : `<svg viewBox="0 0 100 100"><path fill="#ffb59c" d="${shapePath(7, 0, 0)}"/></svg>`;
    }

    // ---------- arrow ----------
    async moveTo(x, y, opts = {}) {
      this.mount();
      clearTimeout(this.idleT);
      this.idleT = setTimeout(() => this.fade(), 8000);
      const to = `translate(${x}px, ${y}px)`;
      if (!this.shown || !this.pos || !live()) {
        // first appearance — right at the target, with a scale "stamp"
        this.ghost.getAnimations().forEach((a) => a.cancel());
        this.ghost.style.transform = to;
        this.ghost.style.opacity = "1";
        if (live() && !this.shown)
          await this.ghost.animate([{ transform: to + " scale(.4)", opacity: 0 }, { transform: to + " scale(1)", opacity: 1 }],
            { duration: 320, easing: this.style === "expressive" ? SPRING : EMPH }).finished.catch(() => {});
        this.shown = true;
        this.pos = { x, y };
        this.placeNear();
        return;
      }
      const from = this.ghost.style.transform || to;
      const dist = Math.hypot(x - this.pos.x, y - this.pos.y);
      const dur = opts.dur ?? Math.round(Math.min(620, 220 + dist * 0.45));
      this.pos = { x, y };
      this.ghost.style.transform = to;
      this.placeNear(dur);
      if (dist < 1) return;
      const easing = this.style === "hand" ? INOUT : this.style === "glow" ? STD : EMPH;
      await this.ghost.animate([{ transform: from }, { transform: to }], { duration: dur, easing }).finished.catch(() => {});
    }

    verb(v, ms = 1200) {
      this.mount();
      clearTimeout(this.verbT);
      if (!v) { this.tag.classList.remove("on"); return; }
      this.verbEl.textContent = "\u00a0·\u00a0" + v;
      this.tag.classList.add("on");
      if (ms) this.verbT = setTimeout(() => this.tag.classList.remove("on"), ms);
    }

    fade() {
      if (!this.shown) return;
      this.shown = false;
      const t = this.ghost.style.transform;
      this.ghost.style.opacity = "0";
      if (live()) this.ghost.animate([{ opacity: 1, transform: t }, { opacity: 0, transform: t + " scale(.6)" }],
        { duration: 260, easing: STD });
      if (this.style === "glow") this.thinking(null);
    }

    // ---------- click ----------
    click(x, y, kind = "click") {
      this.mount();
      if (!live()) return;
      const n = kind === "double" ? 2 : kind === "triple" ? 3 : 1;
      for (let i = 0; i < n; i++) setTimeout(() => this.wave(x, y, kind), i * 110);
      // the arrow itself "presses": a short squeeze
      const t = this.ghost.style.transform;
      this.ghost.animate([{ transform: t }, { transform: t + " scale(.86)" }, { transform: t }],
        { duration: 220, easing: STD });
    }

    wave(x, y, kind) {
      const el = document.createElement("div");
      const at = `translate(${x}px, ${y}px)`;
      el.style.transform = at;
      this.root.appendChild(el);
      let anim;
      if (this.style === "hand") {
        el.className = "fx ring";
        anim = el.animate([{ transform: at + " scale(.2)", opacity: .9 }, { transform: at + " scale(1.4)", opacity: 0 }],
          { duration: 420, easing: "ease-out" });
      } else if (this.style === "glow") {
        el.className = "fx disc";
        anim = el.animate([{ transform: at + " scale(.15)", opacity: 1 }, { transform: at + " scale(1.5)", opacity: 0 }],
          { duration: 560, easing: EMPH });
      } else {
        // expressive: a filled shape morphs circle → cookie/sunny, rotates and fades
        el.className = "fx burst";
        el.innerHTML = `<svg viewBox="0 0 100 100" width="44" height="44"><path fill="${TINT}"/></svg>`;
        const p = el.querySelector("path");
        const lobes = kind === "right" ? 4 : 8;
        const t0 = performance.now(), D = 520;
        const step = (now) => {
          const k = Math.min(1, (now - t0) / D);
          const e = 1 - Math.pow(1 - k, 3);
          p.setAttribute("d", shapePath(lobes, 0.16 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2), e * 0.5));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        anim = el.animate([{ transform: at + " scale(.2)", opacity: .85 }, { transform: at + " scale(1.05)", opacity: .55, offset: .55 },
          { transform: at + " scale(1.35)", opacity: 0 }], { duration: D, easing: EMPH });
      }
      anim.finished.catch(() => {}).then(() => el.remove());
    }

    // ---------- element highlight ----------
    highlight(rect, ms = 900) {
      this.mount();
      clearTimeout(this.hlT);
      if (!rect) return;
      const pad = 4;
      const w = rect.width + pad * 2, h = rect.height + pad * 2;
      const s = this.hl.style;
      s.width = w + "px"; s.height = h + "px";
      s.borderRadius = Math.min(16, h / 2) + "px";
      const at = `translate(${rect.left - pad}px, ${rect.top - pad}px)`;
      s.transform = at;
      s.opacity = "1";
      if (live()) {
        const from = this.style === "expressive" ? [{ transform: at + " scale(.92)", opacity: 0 }, { transform: at + " scale(1)", opacity: 1 }]
          : [{ opacity: 0 }, { opacity: 1 }];
        this.hl.animate(from, { duration: this.style === "expressive" ? 380 : 240, easing: this.style === "expressive" ? SPRING : STD });
      }
      if (ms) this.hlT = setTimeout(() => this.unhighlight(), ms);
    }

    unhighlight() {
      if (this.hl.style.opacity !== "1") return;
      this.hl.style.opacity = "0";
      if (live()) this.hl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: STD });
    }

    // ---------- "thinking…" ----------
    thinking(text, ms = 0) {
      this.mount();
      clearTimeout(this.thinkT);
      const on = this.think.style.opacity === "1";
      if (!text) {
        if (!on) return;
        this.think.style.opacity = "0";
        cancelAnimationFrame(this.loaderRaf);
        if (live()) this.think.animate([{ opacity: 1, transform: this.thinkBase() }, { opacity: 0, transform: this.thinkBase() + " scale(.9)" }],
          { duration: 240, easing: STD });
        return;
      }
      const html = `<span class="who">Claude</span>${esc(text)}`;
      if (on && live()) {
        // new thought — soft text cross-fade, the pill eases to its new width
        const before = this.think.getBoundingClientRect();
        this.txt.innerHTML = html;
        const after = this.think.getBoundingClientRect();
        this.txt.animate([{ opacity: 0, filter: "blur(3px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 260, easing: STD });
        if (before.width && after.width) {
          const sx = before.width / after.width;
          this.think.animate([{ transform: this.thinkBase() + ` scaleX(${sx})` }, { transform: this.thinkBase() }],
            { duration: 320, easing: EMPH });
        }
      } else {
        this.txt.innerHTML = html;
        this.think.style.opacity = "1";
        this.placeNear();
        if (live()) this.think.animate([{ opacity: 0, transform: this.thinkBase() + " translateY(12px) scale(.92)" },
          { opacity: 1, transform: this.thinkBase() }], { duration: 360, easing: this.style === "expressive" ? SPRING : EMPH });
      }
      this.think.style.transform = this.thinkBase();
      this.spinLoader();
      if (ms) this.thinkT = setTimeout(() => this.thinking(null), ms);
    }

    thinkBase() {
      if (this.style !== "glow") return "translateX(-50%)";
      const p = this.pos || { x: innerWidth / 2, y: innerHeight / 2 };
      const x = Math.min(p.x + 14, innerWidth - 340), y = Math.min(p.y + 44, innerHeight - 60);
      return `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
    }

    placeNear(dur = 0) {           // in the glow style the thought follows the arrow
      if (this.style !== "glow" || this.think.style.opacity !== "1") return;
      const from = this.think.style.transform;
      this.think.style.transform = this.thinkBase();
      if (dur && live()) this.think.animate([{ transform: from }, { transform: this.think.style.transform }], { duration: dur, easing: STD });
    }

    spinLoader() {                 // M3 LoadingIndicator: a filled shape flows 7→9→4→8→5 petals through a circle
      cancelAnimationFrame(this.loaderRaf);
      const p = this.lead.querySelector("path");
      if (!p) return;
      const seq = [7, 9, 4, 8, 5, 10];
      const t0 = performance.now();
      const step = (now) => {
        const t = (now - t0) / 1000;
        const i = Math.floor(t / 0.65) % seq.length;
        const k = (t % 0.65) / 0.65;
        const a = 0.17 * Math.sin(Math.PI * Math.min(1, k * 1.25));
        const sc = 1 - 0.12 * Math.sin(Math.PI * k);
        p.setAttribute("d", shapePath(seq[i], a, t * 0.9, 46 * sc));
        if (this.think.style.opacity === "1" && live()) this.loaderRaf = requestAnimationFrame(step);
      };
      if (live()) this.loaderRaf = requestAnimationFrame(step);
    }


    // ---------- halftone wave (as AgentCursors.qml / halftone.frag): dots at 45°, a ring from origin ----------
    // kind: look (screenshot), read (reading), press (element). rect is in viewport coordinates.
    halftone(rect, kind = "read", origin = null) {
      this.mount();
      if (!live() || !rect || rect.width < 2 || rect.height < 2) return;
      const big = kind === "look" || kind === "read";
      const W = Math.min(rect.width, innerWidth * 1.5), H = Math.min(rect.height, innerHeight * 1.5);
      const dpr = Math.min(2, devicePixelRatio || 1);
      const cv = document.createElement("canvas");
      cv.className = "ht";
      cv.width = Math.ceil(W * dpr); cv.height = Math.ceil(H * dpr);
      cv.style.width = W + "px"; cv.style.height = H + "px";
      cv.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
      this.root.insertBefore(cv, this.ghost);
      const g = cv.getContext("2d");
      g.scale(dpr, dpr);
      const ox = origin ? Math.max(0, Math.min(W, origin.x - rect.left)) : W / 2;
      const oy = origin ? Math.max(0, Math.min(H, origin.y - rect.top)) : H / 2;
      const far = Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, H - oy), Math.hypot(W - ox, H - oy));
      const cell = big ? (kind === "look" ? 18 : 14) : Math.max(4, Math.min(7, H / 3));
      const tail = big ? Math.max(120, far * 0.35) : Math.max(12, far * 0.6);
      const reach = far + tail * 2.5;
      const D = kind === "look" ? 1400 : kind === "read" ? 1200 : 750;
      const corner = big ? 18 : Math.min(14, H / 2);
      const col = TINT;                                  // a lightened halftone gets lost on light pages — use the plain Claude colour
      const alpha = kind === "look" ? 0.75 : kind === "read" ? 0.65 : 0.85;
      // dot centres of the 45° grid
      const s = Math.SQRT1_2, pts = [];
      const R = Math.hypot(W, H);
      for (let u = -R; u < R; u += cell) for (let v = -R; v < R; v += cell) {
        const cu = u + cell / 2, cv2 = v + cell / 2;
        const x = s * cu - s * cv2, y = s * cu + s * cv2;
        if (x > -cell && y > -cell && x < W + cell && y < H + cell) pts.push(x, y, Math.hypot(x - ox, y - oy));
      }
      const ease = (k) => -(Math.cos(Math.PI * k) - 1) / 2;   // InOutSine
      const t0 = performance.now();
      g.globalAlpha = alpha;
      const frame = (now) => {
        const k = Math.min(1, (now - t0) / D);
        const front = reach * ease(k);
        g.clearRect(0, 0, W, H);
        g.save();
        g.beginPath(); g.roundRect(0, 0, W, H, corner); g.clip();
        g.fillStyle = col;
        g.beginPath();
        for (let i = 0; i < pts.length; i += 3) {
          const d = pts[i + 2];
          let lead = 1 - Math.min(1, Math.max(0, (d - front) / (cell * 1.5)));
          lead = lead * lead * (3 - 2 * lead);
          const r = lead * Math.exp(-Math.max(front - d, 0) / tail) * cell * 0.62;
          if (r > 0.35) { g.moveTo(pts[i] + r, pts[i + 1]); g.arc(pts[i], pts[i + 1], r, 0, Math.PI * 2); }
        }
        g.fill();
        g.restore();
        if (k < 1 && cv.isConnected) requestAnimationFrame(frame); else cv.remove();
      };
      requestAnimationFrame(frame);
    }

    // ---------- JS: the code is typed out with a caret, then the result ----------
    async codeStart(code) {
      this.mount();
      if (!this.code) {
        this.code = document.createElement("div");
        this.code.className = "code";
        this.code.innerHTML = '<div class="hd">Claude · JS</div><div class="src"><span class="t"></span><span class="car"></span></div><div class="res" hidden></div>';
        this.root.appendChild(this.code);
      }
      clearTimeout(this.codeT);
      const t = this.code.querySelector(".t"), car = this.code.querySelector(".car"), res = this.code.querySelector(".res");
      const src = String(code).replace(/\s+/g, " ").trim();
      const show = src.length > 160 ? src.slice(0, 159) + "…" : src;
      res.hidden = true; res.className = "res";
      car.classList.remove("blink");
      t.textContent = "";
      const on = this.code.style.opacity === "1";
      this.code.style.opacity = "1";
      if (live() && !on) this.code.animate([{ opacity: 0, transform: "translateX(-50%) translateY(12px) scale(.94)" },
        { opacity: 1, transform: "translateX(-50%)" }], { duration: 320, easing: EMPH });
      if (!live()) { t.textContent = show; return; }
      // the whole code within ~0.7 s: execution waits for the typing so you can see what runs
      const step = Math.max(1, Math.ceil(show.length / 40));
      for (let i = 0; i < show.length; i += step) { t.textContent = show.slice(0, i + step); await sleep(16); }
      car.classList.add("blink");
    }

    codeEnd(result, ok = true, ms = 2600) {
      if (!this.code) return;
      const res = this.code.querySelector(".res");
      const v = String(result ?? "").replace(/\s+/g, " ").trim();
      res.textContent = (ok ? "→ " : "✕ ") + (v.length > 120 ? v.slice(0, 119) + "…" : v || "undefined");
      res.className = "res" + (ok ? "" : " err");
      res.hidden = false;
      if (live()) res.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: STD });
      clearTimeout(this.codeT);
      this.codeT = setTimeout(() => {
        this.code.style.opacity = "0";
        if (live()) this.code.animate([{ opacity: 1, transform: "translateX(-50%)" }, { opacity: 0, transform: "translateX(-50%) scale(.94)" }],
          { duration: 240, easing: STD });
      }, ms);
    }

    // ---------- field value: a Claude-coloured caret slides and leaves the text behind ----------
    async fieldType(rect, text) {
      this.mount();
      if (!live() || !rect || rect.width < 8) return;
      const f = document.createElement("div");
      f.className = "field";
      const h = Math.min(rect.height - 4, 30);
      f.style.cssText += `width:${rect.width - 4}px;height:${h}px;transform:translate(${rect.left + 2}px, ${rect.top + (rect.height - h) / 2}px);opacity:1`;
      f.innerHTML = '<span class="t"></span><span class="car"></span>';
      this.root.insertBefore(f, this.ghost);
      const t = f.querySelector(".t");
      const s = String(text).replace(/\n/g, " ⏎ ");
      const shown = s.length > 64 ? "…" + s.slice(-63) : s;
      const d = Math.max(14, Math.min(45, 1500 / Math.max(1, shown.length)));
      for (let i = 1; i <= shown.length; i++) { t.textContent = shown.slice(0, i); await sleep(d); }
      await sleep(700);
      await f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: STD }).finished.catch(() => {});
      f.remove();
    }

    // ---------- screenshot without the overlay ----------
    async hideForCapture(on) {
      if (!this.root) return;
      this.root.classList.toggle("capture", on);
      if (on) await new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => requestAnimationFrame(r))));
    }
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

  window.__cfzOverlay = new Overlay();
  window.__cfzSleep = sleep;
  window.__cfzLive = live;
})();

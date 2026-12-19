// content.js — Claude's hands inside the page: accessibility tree with refs, search, text, clicks/typing/keys/scrolling,
// form filling and JS. Events are synthetic (isTrusted=false): the user's real cursor and window focus are untouched.
(() => {
  if (window.__cfzContent) return;
  window.__cfzContent = true;
  const ov = window.__cfzOverlay;
  const sleep = window.__cfzSleep;
  const live = window.__cfzLive;

  // ---------------- ref ----------------
  const refOf = new WeakMap();
  const byRef = new Map();
  let nextRef = 1;
  function refFor(el) {
    let r = refOf.get(el);
    if (!r) { r = "ref_" + nextRef++; refOf.set(el, r); }
    byRef.set(r, new WeakRef(el));
    return r;
  }
  function getRef(r) {
    const el = byRef.get(r)?.deref();
    if (!el || !el.isConnected) throw new Error(`${r} is not on the page (did the page change?) — run read_page or find first`);
    return el;
  }

  // ---------------- roles and names ----------------
  const INTERACTIVE_ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "textbox", "searchbox", "combobox",
    "listbox", "option", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "slider", "spinbutton", "treeitem", "gridcell"]);
  const LANDMARK = { nav: "navigation", main: "main", aside: "complementary", form: "form", dialog: "dialog",
    article: "article", ul: "list", ol: "list", li: "listitem", table: "table", tr: "row", td: "cell", th: "columnheader",
    img: "img", svg: "", video: "video", audio: "audio", iframe: "iframe", summary: "button", details: "group",
    fieldset: "group", legend: "legend", label: "label", p: "paragraph", option: "option", progress: "progressbar",
    meter: "meter", hr: "separator", select: "combobox", textarea: "textbox", button: "button", figure: "figure",
    blockquote: "blockquote", code: "code", pre: "code", dl: "list", dt: "term", dd: "definition" };

  function roleOf(el) {
    const ex = el.getAttribute("role");
    if (ex) return ex.split(/\s+/)[0];
    const t = el.localName;
    if (t === "a") return el.hasAttribute("href") ? "link" : "";
    if (/^h[1-6]$/.test(t)) return "heading";
    if (t === "input") {
      const ty = (el.type || "text").toLowerCase();
      return ({ checkbox: "checkbox", radio: "radio", range: "slider", number: "spinbutton", search: "searchbox",
        button: "button", submit: "button", reset: "button", image: "button", file: "button", color: "button",
        hidden: "" })[ty] ?? "textbox";
    }
    if (t === "select") return el.multiple || el.size > 1 ? "listbox" : "combobox";
    if (t === "header") return el.closest("article,section,main,aside,nav") ? "" : "banner";
    if (t === "footer") return el.closest("article,section,main,aside,nav") ? "" : "contentinfo";
    if (t === "section") return el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby") ? "region" : "";
    if (el.isContentEditable && (el.parentElement ? !el.parentElement.isContentEditable : true)) return "textbox";
    return LANDMARK[t] ?? "";
  }

  const clip = (s, n = 120) => { s = (s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

  function nameOf(el, role) {
    const al = el.getAttribute("aria-label");
    if (al) return clip(al);
    const lb = el.getAttribute("aria-labelledby");
    if (lb) {
      const s = lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ");
      if (s.trim()) return clip(s);
    }
    const t = el.localName;
    if (t === "img" || (t === "input" && el.type === "image")) return clip(el.alt || el.title);
    if (["input", "textarea", "select"].includes(t)) {
      if (el.labels?.length) return clip([...el.labels].map((l) => l.textContent).join(" "));
      if (["button", "submit", "reset"].includes(el.type)) return clip(el.value || (el.type === "submit" ? "Submit" : ""));
      return clip(el.placeholder || el.title || el.name || "");
    }
    if (["button", "link", "heading", "option", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "treeitem",
      "checkbox", "radio", "switch", "label", "legend", "cell", "columnheader", "term", "gridcell", "listitem"].includes(role)
      || t === "summary")
      return clip(el.innerText || el.textContent || el.title || "", 100);
    return clip(el.title || "");
  }

  function hidden(el) {
    if (el === ov.host) return true;
    if (el.hidden || el.getAttribute("aria-hidden") === "true") return true;
    if (el.checkVisibility) return !el.checkVisibility({ visibilityProperty: true, opacityProperty: false });
    const cs = getComputedStyle(el);
    return cs.display === "none" || cs.visibility === "hidden";
  }

  function isInteractive(el, role) {
    if (INTERACTIVE_ROLES.has(role)) return true;
    const t = el.localName;
    if (t === "summary" || (t === "a" && el.hasAttribute("href"))) return true;
    if (el.hasAttribute("onclick") || (el.tabIndex >= 0 && el.hasAttribute("tabindex"))) return true;
    if (el.isContentEditable && role === "textbox") return true;
    // div buttons: a pointer cursor the parent doesn't have
    if (!role && t !== "html" && t !== "body") {
      const c = getComputedStyle(el).cursor;
      if (c === "pointer" && el.parentElement && getComputedStyle(el.parentElement).cursor !== "pointer") return true;
    }
    return false;
  }

  function props(el, role) {
    const out = [];
    const t = el.localName;
    if (role === "heading") out.push("level=" + (/^h([1-6])$/.exec(t)?.[1] || el.getAttribute("aria-level") || 2));
    if (t === "a" && el.getAttribute("href")) out.push("href=" + clip(el.getAttribute("href"), 80));
    if (t === "input" || t === "textarea") {
      if (["checkbox", "radio"].includes(el.type)) out.push(el.checked ? "checked" : "unchecked");
      else if (el.type !== "password" && el.value) out.push(`value="${clip(el.value, 60)}"`);
      else if (el.type === "password" && el.value) out.push("value=•••");
      if (el.type && !["text", "checkbox", "radio", "submit", "button"].includes(el.type) && t === "input") out.push("type=" + el.type);
      if (el.placeholder && nameOf(el, role) !== clip(el.placeholder)) out.push(`placeholder="${clip(el.placeholder, 40)}"`);
    }
    if (t === "select") out.push(`value="${clip(el.selectedOptions?.[0]?.textContent || "", 60)}"`);
    if (el.getAttribute("aria-checked")) out.push("checked=" + el.getAttribute("aria-checked"));
    if (el.getAttribute("aria-expanded")) out.push("expanded=" + el.getAttribute("aria-expanded"));
    if (el.getAttribute("aria-selected") === "true") out.push("selected");
    if (el.disabled || el.getAttribute("aria-disabled") === "true") out.push("disabled");
    if (el.isContentEditable && role === "textbox") { const v = clip(el.innerText, 60); if (v) out.push(`value="${v}"`); }
    return out.join(" ");
  }

  function* childrenOf(el) {
    if (el.shadowRoot) yield* el.shadowRoot.children;
    if (el.localName === "slot") { const a = el.assignedElements(); if (a.length) { yield* a; return; } }
    yield* el.children;
  }

  function readPage({ filter = "all", depth = 30, ref_id, max_chars = 50000 } = {}) {
    const lines = [];
    let size = 0, cut = false;
    const push = (d, s) => {
      if (cut) return;
      const line = "  ".repeat(d) + "- " + s;
      size += line.length + 1;
      if (size > max_chars) { cut = true; return; }
      lines.push(line);
    };
    const onlyI = filter === "interactive";
    const walk = (el, d, lvl) => {
      if (cut || lvl > depth + 200) return;
      if (hidden(el)) return;
      const t = el.localName;
      if (["script", "style", "noscript", "template", "head", "meta", "link"].includes(t)) return;
      const role = roleOf(el);
      const inter = isInteractive(el, role);
      let shown = false;
      if (onlyI ? inter : (role && role !== "presentation" && role !== "none") || inter) {
        const nm = nameOf(el, role);
        if (!(role === "img" && !nm && !inter)) {
          const p = props(el, role);
          push(d, `${role || (inter ? "clickable" : t)}${nm ? ` "${nm.replace(/"/g, "'")}"` : ""} [${refFor(el)}]${p ? " " + p : ""}`);
          shown = true;
        }
      }
      if (["input", "textarea", "select", "img", "svg", "iframe", "video", "audio"].includes(t)) return;
      // text directly inside this element (filter=all)
      if (!onlyI && !(shown && ["button", "link", "heading", "option", "tab", "menuitem", "checkbox", "radio", "label", "cell",
        "columnheader", "listitem", "term", "legend", "treeitem", "switch", "summary"].includes(role))) {
        for (const n of el.childNodes) {
          if (n.nodeType === 3) {
            const s = clip(n.textContent, 200);
            if (s.length > 1) push(d + (shown ? 1 : 0), `text "${s.replace(/"/g, "'")}"`);
          }
        }
      }
      for (const c of childrenOf(el)) walk(c, onlyI ? d : d + (shown ? 1 : 0), lvl + 1);
    };
    const start = ref_id ? getRef(ref_id) : (document.body || document.documentElement);
    walk(start, 0, 0);
    let out = lines.join("\n");
    if (cut) out += `\n… truncated at ${max_chars} chars: narrow it with ref_id or filter=interactive`;
    return `${document.title} — ${location.href}\nviewport ${innerWidth}×${innerHeight}, scroll ${Math.round(scrollY)}/${Math.max(0, document.documentElement.scrollHeight - innerHeight)}\n${out || "(empty)"}`;
  }

  function find({ query }) {
    const q = String(query || "").toLowerCase();
    const all = readPage({ filter: "all", max_chars: 2e6 }).split("\n").slice(2);
    const hits = all.filter((l) => l.toLowerCase().includes(q) && /\[ref_\d+\]/.test(l)).map((l) => l.trim()).slice(0, 20);
    return hits.length ? hits.join("\n") : `nothing found for "${query}"`;
  }

  function pageText({ max_chars = 50000 } = {}) {
    const main = document.querySelector("article, main, [role=main]");
    const el = main && main.innerText.trim().length > 200 ? main : document.body;
    const s = (el?.innerText || "").replace(/\n{3,}/g, "\n\n").trim();
    return `${document.title} — ${location.href}\n\n` + (s.length > max_chars ? s.slice(0, max_chars) + "\n… truncated" : s);
  }

  // ---------------- point, element ----------------
  function deepAt(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }

  async function target(a) {
    if (a.ref) {
      const el = getRef(a.ref);
      const r0 = el.getBoundingClientRect();
      if (r0.top < 0 || r0.bottom > innerHeight || r0.left < 0 || r0.right > innerWidth) {
        el.scrollIntoView({ block: "center", inline: "center", behavior: live() ? "smooth" : "instant" });
        if (live()) await sleep(380);
      }
      const r = el.getBoundingClientRect();
      return { el, x: r.left + r.width / 2, y: r.top + r.height / 2, rect: r };
    }
    if (!a.coordinate) throw new Error("coordinate [x, y] or ref is required");
    const [x, y] = a.coordinate.map(Number);
    const el = deepAt(x, y);
    if (!el) throw new Error(`nothing at (${x}, ${y}) — outside the viewport?`);
    return { el, x, y, rect: el.getBoundingClientRect() };
  }

  function describe(el) {
    const role = roleOf(el);
    const nm = nameOf(el, role) || clip(el.innerText, 40);
    return `${role || el.localName}${nm ? ` "${nm}"` : ""} [${refFor(el)}]`;
  }

  const mods = (m = "") => {
    const s = m.toLowerCase();
    return { ctrlKey: /ctrl|control/.test(s), shiftKey: /shift/.test(s), altKey: /alt/.test(s), metaKey: /cmd|meta|win|super/.test(s) };
  };

  function mouse(el, type, x, y, extra = {}) {
    const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y,
      screenX: x + (window.mozInnerScreenX || 0), screenY: y + (window.mozInnerScreenY || 0), button: 0, buttons: 0, detail: 1, ...extra };
    const P = type.startsWith("pointer");
    const ev = P ? new PointerEvent(type, { pointerId: 1, pointerType: "mouse", isPrimary: true, ...init }) : new MouseEvent(type, init);
    return el.dispatchEvent(ev);
  }

  function focusable(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement || e.getRootNode()?.host) {
      if (e.matches?.("input,textarea,select,button,a[href],[tabindex],[contenteditable=''],[contenteditable=true],summary")) return e;
    }
    return null;
  }

  async function approach(t, verb) {
    ov.highlight(t.rect.width < innerWidth * 0.9 && t.rect.height < innerHeight * 0.9 ? t.rect : null, 1100);
    await ov.moveTo(t.x, t.y);
    ov.verb(verb);
  }

  async function click(a, kind = "click") {
    const t = await target(a);
    await approach(t, { click: "click", double: "double-click", triple: "select", right: "menu" }[kind]);
    const { el, x, y } = t;
    const m = mods(a.modifiers);
    const n = kind === "double" ? 2 : kind === "triple" ? 3 : 1;
    const btn = kind === "right" ? 2 : 0;
    ov.click(x, y, kind);
    mouse(el, "pointerover", x, y, m); mouse(el, "mouseover", x, y, m); mouse(el, "pointermove", x, y, m); mouse(el, "mousemove", x, y, m);
    for (let i = 1; i <= n; i++) {
      mouse(el, "pointerdown", x, y, { ...m, button: btn, buttons: btn ? 2 : 1, detail: i });
      const okDown = mouse(el, "mousedown", x, y, { ...m, button: btn, buttons: btn ? 2 : 1, detail: i });
      if (okDown && i === 1) { const f = focusable(el); if (f && f !== document.activeElement) f.focus({ preventScroll: true }); }
      mouse(el, "pointerup", x, y, { ...m, button: btn, detail: i });
      mouse(el, "mouseup", x, y, { ...m, button: btn, detail: i });
      if (btn === 2) mouse(el, "contextmenu", x, y, { ...m, button: 2, detail: 1 });
      else {
        // a synthetic click still triggers the default action (link, checkbox, submit)
        mouse(el, "click", x, y, { ...m, detail: i });
      }
      if (i === 2) mouse(el, "dblclick", x, y, { ...m, detail: 2 });
      if (n > 1) await sleep(40);
    }
    if (kind === "triple") {
      const f = focusable(el);
      if (f?.select) f.select();
      else { const s = getSelection(); const r = document.createRange(); r.selectNodeContents(el.closest("p,li,td,div") || el); s.removeAllRanges(); s.addRange(r); }
    }
    return `${kind} on ${describe(el)} at (${Math.round(x)}, ${Math.round(y)})`;
  }

  async function hover(a) {
    const t = await target(a);
    await approach(t, "hover");
    const { el, x, y } = t;
    for (const ty of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(el, ty, x, y, { bubbles: !ty.endsWith("enter") });
    return `hovered ${describe(el)}`;
  }

  // ---------------- typing ----------------
  function editable() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body) return null;
    if (el.localName === "iframe") return null;
    return el;
  }

  function insert(el, s) {
    if (document.execCommand("insertText", false, s)) return true;
    // fallback (React and others listen to input): native setter + input event
    if ("value" in el) {
      const proto = el.localName === "textarea" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, "value").set;
      const st = el.selectionStart ?? el.value.length, en = el.selectionEnd ?? el.value.length;
      set.call(el, el.value.slice(0, st) + s + el.value.slice(en));
      try { el.setSelectionRange(st + s.length, st + s.length); } catch {}
      el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: s }));
      return true;
    }
    return false;
  }

  function key(el, type, k, m) {
    const code = k.length === 1 ? (/[a-z]/i.test(k) ? "Key" + k.toUpperCase() : /\d/.test(k) ? "Digit" + k : "") : k;
    return el.dispatchEvent(new KeyboardEvent(type, { key: k, code, bubbles: true, cancelable: true, composed: true, ...m }));
  }

  async function type(a) {
    const el = editable() || document.body;
    const text = String(a.text ?? "");
    if (ov.pos) ov.verb("typing", 0);
    const r = el.getBoundingClientRect?.();
    if (r && el !== document.body) ov.highlight(r, 0);
    // typing animation: char by char, the whole text within ~1.6 s; long text goes in chunks
    const chunk = live() ? Math.max(1, Math.ceil(text.length / 60)) : text.length || 1;
    const delay = live() ? Math.max(8, Math.min(45, 1600 / Math.max(1, text.length / chunk))) : 0;
    for (let i = 0; i < text.length; i += chunk) {
      const part = text.slice(i, i + chunk);
      const m = {};
      if (part.length === 1 && part !== "\n") key(el, "keydown", part, m);
      if (part === "\n") { await press(el, "Enter", {}); }
      else if (!insert(el, part)) throw new Error(`can't type into ${describe(el)} — click the field first`);
      if (part.length === 1) key(el, "keyup", part, m);
      if (delay) await sleep(delay);
    }
    ov.verb(null);
    ov.unhighlight();
    return `typed ${text.length} chars into ${describe(el)}`;
  }

  const KEYMAP = { return: "Enter", enter: "Enter", esc: "Escape", escape: "Escape", tab: "Tab", backspace: "Backspace",
    delete: "Delete", del: "Delete", space: " ", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
    arrowup: "ArrowUp", arrowdown: "ArrowDown", arrowleft: "ArrowLeft", arrowright: "ArrowRight", home: "Home", end: "End",
    pageup: "PageUp", page_up: "PageUp", pagedown: "PageDown", page_down: "PageDown" };

  async function press(el, k, m) {
    const ok = key(el, "keydown", k, m);
    if (k.length === 1 && !m.ctrlKey && !m.metaKey && !m.altKey) key(el, "keypress", k, m);
    if (ok) {
      const isText = el.matches?.("input,textarea") || el.isContentEditable;
      const ctrl = m.ctrlKey || m.metaKey;
      if (ctrl && k.toLowerCase() === "a") { if (el.select) el.select(); else document.execCommand("selectAll"); }
      else if (ctrl && ["c", "x", "v", "z", "y"].includes(k.toLowerCase()))
        document.execCommand({ c: "copy", x: "cut", v: "paste", z: "undo", y: "redo" }[k.toLowerCase()]);
      else if (k === "Enter") {
        if (el.localName === "input" && el.form) { const b = el.form.querySelector("[type=submit],button:not([type])"); b ? b.click() : el.form.requestSubmit(); }
        else if (el.localName === "textarea" || el.isContentEditable) document.execCommand("insertParagraph") || insert(el, "\n");
        else if (el.matches?.("a[href],button,summary,[role=button],[role=link]")) el.click();
      } else if (k === "Backspace" && isText) document.execCommand("delete");
      else if (k === "Delete" && isText) document.execCommand("forwardDelete");
      else if (k === "Tab") moveFocus(el, m.shiftKey ? -1 : 1);
      else if (k === " " && !isText && el.matches?.("button,[role=button],input[type=checkbox],input[type=radio]")) el.click();
      else if (k.length === 1 && isText && !ctrl && !m.altKey) insert(el, k);
      else if (!isText && ["PageDown", "PageUp", "Home", "End", "ArrowDown", "ArrowUp", " "].includes(k)) {
        const dy = { PageDown: innerHeight * 0.85, " ": innerHeight * 0.85, PageUp: -innerHeight * 0.85, ArrowDown: 60, ArrowUp: -60,
          Home: -1e9, End: 1e9 }[k];
        scroller(el).scrollBy({ top: dy, behavior: live() ? "smooth" : "instant" });
      } else if (isText && el.setSelectionRange && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(k)) {
        const p = el.selectionStart ?? 0, L = el.value.length;
        const np = { ArrowLeft: Math.max(0, p - 1), ArrowRight: Math.min(L, p + 1), Home: 0, End: L }[k];
        try { el.setSelectionRange(np, np); } catch {}
      }
    }
    key(el, "keyup", k, m);
  }

  function moveFocus(from, dir) {
    const all = [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[tabindex],[contenteditable=true]")]
      .filter((e) => e.tabIndex >= 0 && !e.disabled && !hidden(e));
    const i = all.indexOf(from);
    all[(i + dir + all.length) % all.length]?.focus();
  }

  async function keys(a) {
    const el = editable() || document.body;
    ov.verb("keys");
    const seq = String(a.text || "").trim().split(/\s+/);
    for (let r = 0; r < (a.repeat || 1); r++) {
      for (const combo of seq) {
        const parts = combo.split("+");
        let k = parts.pop();
        const m = mods(parts.join("+"));
        k = KEYMAP[k.toLowerCase()] || (k.length === 1 ? k : k[0].toUpperCase() + k.slice(1));
        await press(editable() || el, k, m);
        if (live()) await sleep(30);
      }
    }
    return `pressed ${a.text}${a.repeat > 1 ? " ×" + a.repeat : ""}`;
  }

  // ---------------- scrolling ----------------
  function scroller(el) {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement || e.getRootNode()?.host) {
      if (!(e instanceof Element)) break;
      const cs = getComputedStyle(e);
      if (/(auto|scroll|overlay)/.test(cs.overflowY + cs.overflowX) && (e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2)) return e;
    }
    return document.scrollingElement || document.documentElement;
  }

  async function scroll(a) {
    const [x, y] = a.coordinate ? a.coordinate.map(Number) : [innerWidth / 2, innerHeight / 2];
    const el = deepAt(x, y) || document.body;
    await ov.moveTo(x, y);
    ov.verb("scroll");
    const n = (a.scroll_amount || 3) * 100;
    const d = a.scroll_direction || "down";
    const dx = d === "left" ? -n : d === "right" ? n : 0, dy = d === "up" ? -n : d === "down" ? n : 0;
    el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, deltaMode: 0 }));
    const sc = scroller(el);
    const before = [sc.scrollLeft, sc.scrollTop];
    sc.scrollBy({ left: dx, top: dy, behavior: live() ? "smooth" : "instant" });
    if (live()) await sleep(360);
    const moved = sc.scrollTop !== before[1] || sc.scrollLeft !== before[0];
    return moved ? `scrolled ${d} by ${n}px (${sc === document.scrollingElement ? "page" : describe(sc)})` : `scroll ${d}: already at the end`;
  }

  async function scrollTo(a) {
    const el = getRef(a.ref);
    el.scrollIntoView({ block: "center", behavior: live() ? "smooth" : "instant" });
    if (live()) await sleep(400);
    const r = el.getBoundingClientRect();
    await ov.moveTo(r.left + r.width / 2, r.top + r.height / 2);
    ov.highlight(r);
    return `scrolled ${describe(el)} into view`;
  }

  async function drag(a) {
    const [sx, sy] = a.start_coordinate.map(Number), [x, y] = a.coordinate.map(Number);
    const src = deepAt(sx, sy);
    await ov.moveTo(sx, sy);
    ov.verb("drag", 0);
    mouse(src, "pointerdown", sx, sy, { buttons: 1 }); mouse(src, "mousedown", sx, sy, { buttons: 1 });
    const dt = new DataTransfer();
    const dragOk = src.draggable && src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sx, clientY: sy }));
    const steps = 12;
    const anim = ov.moveTo(x, y, { dur: 500 });
    for (let i = 1; i <= steps; i++) {
      const px = sx + (x - sx) * i / steps, py = sy + (y - sy) * i / steps;
      const over = deepAt(px, py) || document.body;
      mouse(over, "pointermove", px, py, { buttons: 1 }); mouse(over, "mousemove", px, py, { buttons: 1 });
      if (dragOk) over.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: px, clientY: py }));
      if (live()) await sleep(30);
    }
    await anim;
    const dst = deepAt(x, y) || document.body;
    if (dragOk) { dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      src.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt, clientX: x, clientY: y })); }
    mouse(dst, "pointerup", x, y); mouse(dst, "mouseup", x, y);
    ov.verb(null);
    return `dragged ${describe(src)} → ${describe(dst)}`;
  }

  // ---------------- forms ----------------
  async function formInput(a) {
    const el = getRef(a.ref);
    const r = el.getBoundingClientRect();
    await ov.moveTo(r.left + Math.min(24, r.width / 2), r.top + r.height / 2);
    ov.highlight(r);
    ov.verb("fill");
    const v = a.value;
    const fire = () => { el.dispatchEvent(new Event("input", { bubbles: true, composed: true })); el.dispatchEvent(new Event("change", { bubbles: true, composed: true })); };
    if (el.localName === "select") {
      const want = String(v);
      const opt = [...el.options].find((o) => o.value === want) || [...el.options].find((o) => o.textContent.trim() === want)
        || [...el.options].find((o) => o.textContent.toLowerCase().includes(want.toLowerCase()));
      if (!opt) throw new Error(`no option "${want}": ${[...el.options].map((o) => o.textContent.trim()).slice(0, 30).join(" | ")}`);
      el.value = opt.value; fire();
      return `selected "${opt.textContent.trim()}" in ${describe(el)}`;
    }
    if (el.type === "checkbox" || el.type === "radio") {
      const want = v === true || v === "true" || v === 1 || v === "on";
      if (el.checked !== want) el.click();
      return `${describe(el)}: ${el.checked ? "checked" : "unchecked"}`;
    }
    if ("value" in el && el.localName !== "button") {
      el.focus({ preventScroll: true });
      const proto = el.localName === "textarea" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, String(v));
      fire();
      ov.fieldType(r, el.type === "password" ? "•".repeat(Math.min(24, String(v).length)) : String(v));
      return `filled ${describe(el)}`;
    }
    if (el.isContentEditable) {
      el.focus(); document.execCommand("selectAll"); document.execCommand("insertText", false, String(v));
      return `filled ${describe(el)}`;
    }
    throw new Error(`${describe(el)} is not a form field`);
  }

  // ---------------- JS ----------------
  // elements the script changed: collect mutations while it runs (excluding our overlay)
  function watchChanges() {
    const set = new Set();
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        let el = m.type === "characterData" ? m.target.parentElement : m.target;
        if (!el || el.nodeType !== 1 || el.localName === "cfz-overlay") continue;
        if (m.type === "childList") for (const n of m.addedNodes) if (n.nodeType === 1 && n.localName !== "cfz-overlay") set.add(n);
        set.add(el);
      }
    });
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    return () => {
      mo.disconnect();
      // smallest visible ones: skip a parent if its child changed too
      const els = [...set].filter((e) => e.isConnected && ![...set].some((o) => o !== e && e.contains(o)));
      return els.map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
          && r.width * r.height < innerWidth * innerHeight * 0.6)
        .slice(0, 10);
    };
  }

  async function execJs(a) {
    await ov.codeStart(a.text || "");
    const stop = watchChanges();
    let out, ok = true;
    try { out = await execJsRaw(a); } catch (e) { ok = false; out = String(e?.message || e); }
    const rects = stop();
    ov.codeEnd(out.replace(/^\(ran in the extension sandbox[^\n]*\n/, ""), ok);
    for (const r of rects) ov.halftone(r, "press");
    // returned an element — move the arrow to it and draw the halftone over it
    const w = window.wrappedJSObject;
    let node = null;
    try { node = w.__cfzLast || window.__cfzLast || null; } catch (e) { node = null; }
    try { delete w.__cfzLast; } catch (e) { /* not set */ }
    window.__cfzLast = undefined;
    if (node) {
      const el = node.nodeType === 1 ? node : node.parentElement;
      const r = el?.getBoundingClientRect?.();
      if (r && r.width > 0 && r.bottom > 0 && r.top < innerHeight) {
        await ov.moveTo(r.left + r.width / 2, r.top + r.height / 2);
        ov.verb("found");
        ov.halftone(r, "press");
      }
    } else if (!rects.length && ok) ov.halftone({ left: 0, top: 0, width: innerWidth, height: innerHeight }, "read", ov.pos);
    if (!ok) throw new Error(out);
    return out;
  }

  async function execJsRaw({ text }) {
    const code = String(text || "");
    const w = window.wrappedJSObject;
    // first in the page world (its variables are visible); if the page CSP blocks eval — in the content-script sandbox
    const runner = `(async () => { const __c = ${JSON.stringify(code)}; let v;
      try { v = (0, eval)(__c); } catch (e) {
        if (e instanceof SyntaxError && /await|return/.test(__c)) v = (0, eval)("(async () => {\\n" + __c + "\\n})()"); else throw e; }
      v = await v;
      if (v instanceof Node) { window.__cfzLast = v; return "<" + (v.nodeName || "").toLowerCase() + ">"; }
      try { const s = JSON.stringify(v === undefined ? null : v, null, 1); return s === undefined ? String(v) : s; } catch (e) { return String(v); } })()`;
    try {
      const p = w.eval(runner);
      return String(await p);
    } catch (e) {
      const msg = String(e?.message || e);
      if (!/eval|Content Security|CSP|call to eval/i.test(msg)) throw new Error(msg);
      const v = await (0, eval)(runner);
      return "(ran in the extension sandbox: the page CSP blocks eval)\n" + v;
    }
  }

  // page reading: a halftone wave across the viewport from the arrow, plus the "reading" label
  function reading(out) {
    if (ov.pos) ov.verb("reading");
    ov.halftone({ left: 0, top: 0, width: innerWidth, height: innerHeight }, "read", ov.pos);
    return out;
  }

  // find results — halftone over the elements themselves (visible ones, up to 6)
  function flashRefs(out) {
    const refs = [...String(out).matchAll(/\[(ref_\d+)\]/g)].map((m) => m[1]).slice(0, 12);
    let n = 0;
    for (const id of refs) {
      let el; try { el = getRef(id); } catch (e) { continue; }
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      setTimeout(() => ov.halftone(r, "press"), 350 + n * 90);
      if (++n >= 6) break;
    }
  }

  // ---------------- router ----------------
  const ACTIONS = {
    read_page: (a) => reading(readPage(a)), get_page_text: (a) => reading(pageText(a)),
    find: (a) => { const out = find(a); reading(out); flashRefs(out); return out; },
    form_input: formInput, javascript_exec: execJs,
    left_click: (a) => click(a, "click"), double_click: (a) => click(a, "double"), triple_click: (a) => click(a, "triple"),
    right_click: (a) => click(a, "right"), hover, type, key: keys, scroll, scroll_to: scrollTo, left_click_drag: drag,
    thinking: ({ text, ms }) => { ov.thinking(text, ms || 0); return "ok"; },
    capture: async ({ on }) => {
      await ov.hideForCapture(on);
      // the screenshot is taken — now the "look" wave (stays out of the frame)
      if (!on) ov.halftone({ left: 0, top: 0, width: innerWidth, height: innerHeight }, "look", ov.pos);
      return { w: innerWidth, h: innerHeight, dpr: devicePixelRatio };
    },
    cursor_at: ({ pos }) => { if (pos && !ov.pos) ov.pos = pos; return ov.pos; },
    style: ({ name }) => { ov.setStyle(name); return "ok"; },
    viewport: () => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, title: document.title, url: location.href }),
  };

  browser.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.cfz !== 1) return;
    const f = ACTIONS[msg.action];
    if (!f) return Promise.resolve({ error: "unknown action " + msg.action });
    if (msg.style && msg.style !== ov.style) ov.setStyle(msg.style);
    return (async () => {
      try { return { result: await f(msg.args || {}), pos: ov.pos }; } catch (e) { return { error: String(e?.message || e), pos: ov.pos }; }
    })();
  });
})();

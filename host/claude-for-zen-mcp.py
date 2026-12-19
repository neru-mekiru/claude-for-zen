#!/usr/bin/env python3
"""MCP server "claude-for-zen" (Claude for Zen): Claude drives the user's Zen browser through its own extension.

The extension draws Claude's own arrow over the page (click ripple, highlight, "thinking…" pill); the user's real cursor
and focus are untouched, and new tabs open in the background. Path: this process → unix socket
$XDG_RUNTIME_DIR/claude-for-zen/zen.sock → claude-for-zen-host.py (started by Zen) → extension. JSON-RPC 2.0 over stdio, no dependencies.
"""
import json
import os
import socket
import sys

SOCK = os.path.join(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"), "claude-for-zen", "zen.sock")
OUT = sys.stdout
sys.stdout = sys.stderr

THOUGHT = {"thought": {"type": "string", "description": "One short sentence: what you are doing now and why. Shown to the user as a \"Claude …\" pill over the page. Write it in plain, human words."}}
TAB = {"tabId": {"type": "integer", "description": "Tab (id from tabs_context). Defaults to the last tab Claude worked in."}}


SERVER_ICONS = [{"src": "data:image/png;base64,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", "mimeType": "image/png", "sizes": ["64x64"]}]

# Stop (Super+Esc → claude-hand-stop, shared with Claude Hand): the current batch is cut short and new actions are refused for 20 s
STOP_FILE = os.path.join(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"), "claude-hand", "stop")
READ_ONLY = {"tabs_context", "read_page", "find", "get_page_text"}
CALL = {"t": 0.0}


def check_stop():
    import time
    try:
        ts = float(open(STOP_FILE).read().strip())
    except (OSError, ValueError):
        return
    if ts > CALL["t"] or time.time() - ts < 20:
        raise RuntimeError("the user pressed stop (Super+Esc): actions halted. Don't continue on your own — ask the user")


# Pause before irreversible actions (like Skydive): a click by ref on a Send/Delete/Pay… button first shows a countdown
# pill over the page; Super+Esc cancels it. Seconds come from ~/.config/hand/review (default 3; 0 disables it).
# The pattern also lists Russian labels on purpose: they match real buttons on Russian-language sites.
import re as _re
IRREVERSIBLE = _re.compile(r"^(send|send message|submit|post|publish|delete|delete forever|empty trash|pay|pay now|buy|"
                           r"buy now|place order|confirm|transfer|отправить|опубликовать|удалить|удалить навсегда|"
                           r"очистить корзину|оплатить|купить|заказать|оформить заказ|подтвердить|перевести)\b", _re.I)


def review(name, args):
    import time
    if name != "computer" or args.get("action") not in ("left_click", "double_click", "triple_click") or not args.get("ref"):
        return
    try:
        secs = max(0.0, min(15.0, float(open(os.path.expanduser("~/.config/hand/review")).read().strip())))
    except (OSError, ValueError):
        secs = 3.0
    if secs <= 0:
        return
    q = {"ref_id": args["ref"], "max_chars": 400}
    if args.get("tabId") is not None:
        q["tabId"] = args["tabId"]
    try:
        first = (call("read_page", q, timeout=10).get("text") or "").splitlines()[0]
    except Exception:  # noqa: BLE001
        return
    m = _re.search(r'"([^"]+)"', first)
    label = (m.group(1) if m else "").strip()
    if not label or not IRREVERSIBLE.match(label):
        return
    end, shown = time.time() + secs, None
    while time.time() < end:
        n = int(end - time.time()) + 1
        if n != shown:
            t = {"text": f"\"{label[:24]}\" in {n} s — Super+Esc cancels", "ms": 1500}
            if args.get("tabId") is not None:
                t["tabId"] = args["tabId"]
            try:
                call("thinking", t, timeout=5)
            except Exception:  # noqa: BLE001
                pass
            shown = n
        check_stop()
        time.sleep(0.1)
    check_stop()


def obj(props, req=()):
    return {"type": "object", "properties": props, "required": list(req)}


TOOLS = [
    {"name": "tabs_context", "description": "Zen windows and tabs with ids: which is active, which Claude opened, which is current. Call this first.",
     "inputSchema": obj({})},
    {"name": "tabs_create", "description": "Open a new tab (in the background by default, so it doesn't disturb the user) and make it current. Screenshots and clicks work in background tabs too.",
     "inputSchema": obj({"url": {"type": "string"}, "foreground": {"type": "boolean", "description": "Show the tab to the user (switches their active tab)."}})},
    {"name": "tabs_close", "description": "Close a tab.", "inputSchema": obj({**TAB})},
    {"name": "tabs_select", "description": "Bring a tab to the foreground (only if the user asked to see it).", "inputSchema": obj({**TAB})},
    {"name": "navigate", "description": "Go to a URL (https:// is assumed without a scheme) or \"back\" / \"forward\" / \"reload\". Waits for the page to load.",
     "inputSchema": obj({"url": {"type": "string"}, **TAB, **THOUGHT}, ["url"])},
    {"name": "read_page", "description": "The page's accessibility tree: roles, names, values, with a [ref_N] on each element for computer/form_input. filter=interactive — only things you can click or type into.",
     "inputSchema": obj({"filter": {"type": "string", "enum": ["all", "interactive"]}, "ref_id": {"type": "string", "description": "Only the subtree of this ref."},
                         "depth": {"type": "integer"}, "max_chars": {"type": "integer"}, **TAB, **THOUGHT})},
    {"name": "find", "description": "Find elements whose role/name/text contains query (case-insensitive). Up to 20 lines with refs.",
     "inputSchema": obj({"query": {"type": "string"}, **TAB, **THOUGHT}, ["query"])},
    {"name": "get_page_text", "description": "Visible page text (article/main first).",
     "inputSchema": obj({"max_chars": {"type": "integer"}, **TAB, **THOUGHT})},
    {"name": "form_input", "description": "Set a field's value by ref: text, a select option (value or label), checkbox/radio (true/false).",
     "inputSchema": obj({"ref": {"type": "string"}, "value": {}, **TAB, **THOUGHT}, ["ref", "value"])},
    {"name": "computer", "description": (
        "Mouse and keyboard actions in a tab, with Claude's own cursor over the page (the user's cursor doesn't move).\n"
        "screenshot — capture the tab; coordinates for all actions are in pixels of the latest screenshot.\n"
        "left_click / double_click / triple_click / right_click / hover — at coordinate [x, y] or ref.\n"
        "type — type text into the focused field (click the field first). key — space-separated keys: \"Enter\", \"ctrl+a Backspace\", repeat.\n"
        "scroll — coordinate + scroll_direction up/down/left/right + scroll_amount (×100 px). scroll_to — scroll ref into view.\n"
        "left_click_drag — start_coordinate → coordinate. zoom — magnify region [x0, y0, x1, y1]. wait — duration (s).\n"
        "Events are synthetic: sites that need a real user gesture (opening a window, fullscreen, clipboard) may reject them."),
     "inputSchema": obj({
         "action": {"type": "string", "enum": ["screenshot", "left_click", "double_click", "triple_click", "right_click", "hover", "type", "key",
                                               "scroll", "scroll_to", "left_click_drag", "zoom", "wait"]},
         "coordinate": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2},
         "start_coordinate": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2},
         "ref": {"type": "string"}, "text": {"type": "string"}, "modifiers": {"type": "string", "description": "ctrl, shift, alt, cmd joined with +"},
         "repeat": {"type": "integer"}, "scroll_direction": {"type": "string", "enum": ["up", "down", "left", "right"]},
         "scroll_amount": {"type": "integer"}, "region": {"type": "array", "items": {"type": "number"}, "minItems": 4, "maxItems": 4},
         "duration": {"type": "number"}, **TAB, **THOUGHT}, ["action"])},
    {"name": "javascript_exec", "description": "Run JS in the page (its variables are visible). The value of the last expression is returned as JSON; await works (then use return). For debugging and reading, not for bypassing the UI.",
     "inputSchema": obj({"text": {"type": "string"}, **TAB, **THOUGHT}, ["text"])},
    {"name": "thinking", "description": "Show the user what you are thinking about, over the page (a \"Claude …\" pill); empty text hides it. ms — how long to keep it (0 — until the next one).",
     "inputSchema": obj({"text": {"type": "string"}, "ms": {"type": "integer"}, **TAB})},
]
TOOLS.append({"name": "batch", "description": (
    "Several steps in ONE call (like Skydive: no model↔tool round trip per action). steps — [{tool, args}] "
    "of any zen tools, in order (navigate, find, form_input, computer, get_page_text…); stops at the first error "
    "(keep_going — continue). tabId applies to every step. observe=true — after the steps, wait for the page text to settle and "
    "return what appeared/disappeared (instead of a separate check). Refs from a read_page/find in the same batch aren't "
    "available yet — refs and coordinates known beforehand are fine."),
    "inputSchema": obj({"steps": {"type": "array", "items": {"type": "object", "properties": {
        "tool": {"type": "string"}, "args": {"type": "object"}}, "required": ["tool"]}},
        "keep_going": {"type": "boolean"}, "observe": {"type": "boolean"},
        "settle": {"type": "number", "description": "max wait for the page to settle, s (default 3)"}, **TAB, **THOUGHT},
        ["steps"])})
NAMES = {t["name"] for t in TOOLS}


def _page_lines(tab):
    a = {"max_chars": 40000}
    if tab is not None:
        a["tabId"] = tab
    try:
        return [l.strip() for l in call("get_page_text", a, timeout=20).get("text", "").splitlines() if l.strip()]
    except Exception:  # noqa: BLE001
        return None


def batch(args):
    import time
    from collections import Counter
    steps, tab = args.get("steps") or [], args.get("tabId")
    if not steps:
        raise RuntimeError("steps is required: [{tool, args}, …]")
    NAV = ("tabs_create", "navigate", "tabs_select", "tabs_context", "tabs_close")
    base = None                     # text snapshot — right before the first action on the page (after the tab is open)
    texts, images, t0 = [], [], time.time()
    for i, st in enumerate(steps[:50], 1):
        name = st.get("tool") or st.get("name")
        a = dict(st.get("args") or st.get("input") or {})
        if tab is not None and "tabId" not in a and name not in ("tabs_context", "tabs_create"):
            a["tabId"] = tab
        if args.get("thought") and "thought" not in a:
            a["thought"] = args["thought"]
        if name not in NAMES or name == "batch":
            texts.append(f"{i}. {name}: no such tool — stopped")
            break
        if name not in READ_ONLY:
            try:
                check_stop()
            except RuntimeError as e:
                texts.append(f"{i}. {e}")
                break
        if args.get("observe") and base is None and name not in NAV:
            base = _page_lines(a.get("tabId", tab)) or []
        ts = time.time()
        try:
            review(name, a)
            r = call(name, a, timeout=120 if name == "navigate" else 90)
        except Exception as e:  # noqa: BLE001
            texts.append(f"{i}. {name}: ERROR {e}")
            if not args.get("keep_going"):
                texts.append(f"stopped at step {i} of {len(steps)}")
                break
            continue
        if name == "tabs_create" and tab is None:
            import re
            m = re.search(r"\[(\d+)\]", r.get("text", ""))
            tab = int(m.group(1)) if m else None
        texts.append(f"{i}. {name} ({(time.time() - ts) * 1000:.0f} ms): {r.get('text', '')}")
        images += r.get("images") or []
    if args.get("observe"):
        t1, last, changed = time.time(), None, time.time()
        lim = max(0.5, min(10.0, float(args.get("settle", 3))))
        while True:
            cur = _page_lines(tab)
            if cur != last:
                last, changed = cur, time.time()
            if time.time() - changed >= 0.5 or time.time() - t1 >= lim:
                break
            time.sleep(0.15)
        b, c = Counter(base or []), Counter(last or [])
        new, seen = [], set()
        for x in last or []:
            if (c - b)[x] > 0 and x not in seen:
                seen.add(x)
                new.append(x)
        gone = sum((b - c).values())
        body = "\n".join(new[:80])[:3000] or "no new text"
        texts.append(f"--- after ({time.time() - t1:.1f} s): " +
                     ("the page did not change" if not new and not gone else body + (f"\n[lines gone: {gone}]" if gone else "")))
    texts.append(f"total {time.time() - t0:.1f} s")
    return {"text": "\n".join(texts), "images": images}


def call(tool, args, timeout=90):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout + 5)
    try:
        s.connect(SOCK)
    except OSError:
        raise RuntimeError("no connection to Zen: the browser is closed or the Claude for Zen extension is disabled (socket " + SOCK + ")")
    with s:
        s.sendall((json.dumps({"tool": tool, "args": args, "timeout": timeout}, ensure_ascii=False) + "\n").encode())
        buf = b""
        while not buf.endswith(b"\n"):
            chunk = s.recv(1 << 20)
            if not chunk:
                break
            buf += chunk
    res = json.loads(buf) if buf else {"error": "the host closed the connection"}
    if "error" in res:
        raise RuntimeError(res["error"])
    return res["result"]


def reply(i, result=None, error=None):
    m = {"jsonrpc": "2.0", "id": i}
    if error:
        m["error"] = error
    else:
        m["result"] = result
    OUT.write(json.dumps(m, ensure_ascii=False) + "\n")
    OUT.flush()


def handle(msg):
    meth, i, p = msg.get("method"), msg.get("id"), msg.get("params") or {}
    if meth == "initialize":
        return reply(i, {"protocolVersion": p.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}},
                         "serverInfo": {"name": "claude-for-zen", "title": "Claude for Zen", "version": "0.2.1", "icons": SERVER_ICONS},
                         "instructions": "Claude for Zen — the user's Zen browser, through its own extension. Be fast, like Skydive: run a chain of steps as one batch (observe=true returns what changed on the page), no extra round trips. Start with tabs_context; do your work in a tab from tabs_create (it opens in the background). "
                                         "Pass thought with every action — a short sentence about what you are doing: the user sees it over the page. "
                                         "Save tokens: read the page with get_page_text / read_page(filter=interactive) / find and act by ref (computer with ref, form_input) — screenshot only when the look matters. "
                                         "Coordinates are in pixels of the latest screenshot; refs come from read_page/find."})
    if meth == "tools/list":
        return reply(i, {"tools": TOOLS})
    if meth == "tools/call":
        name, args = p.get("name"), p.get("arguments") or {}
        if name not in NAMES:
            return reply(i, error={"code": -32602, "message": f"unknown tool {name}"})
        try:
            import time
            CALL["t"] = time.time()
            if name not in READ_ONLY and not (name == "computer" and args.get("action") in ("screenshot", "zoom", "wait")):
                check_stop()
            if name != "batch":
                review(name, args)
            r = batch(args) if name == "batch" else call(name, args, timeout=120 if name == "navigate" else 90)
            content = [{"type": "text", "text": r.get("text", "")}]
            for im in r.get("images") or []:
                content.append({"type": "image", "data": im["data"], "mimeType": im["mime"]})
            return reply(i, {"content": content})
        except Exception as e:  # noqa: BLE001
            return reply(i, {"content": [{"type": "text", "text": f"error: {e}"}], "isError": True})
    if meth == "ping":
        return reply(i, {})
    if i is not None:
        reply(i, error={"code": -32601, "message": f"unknown method {meth}"})


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            handle(json.loads(line))
        except Exception as e:  # noqa: BLE001
            print("claude-for-zen-mcp:", e, file=sys.stderr)


if __name__ == "__main__":
    main()

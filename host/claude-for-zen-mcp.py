#!/usr/bin/env python3
"""MCP-сервер «claude-for-zen» (Claude for Zen, бывш. Wisp): Claude управляет браузером Zen пользователя через своё расширение.

Расширение рисует свою стрелку Claude поверх страницы (волна клика, подсветка, пилюля «думаю…»), настоящий курсор
и фокус пользователя не трогаются; новые вкладки открываются в фоне. Связь: этот процесс → unix-сокет
$XDG_RUNTIME_DIR/claude-for-zen/zen.sock → claude-for-zen-host.py (его запускает Zen) → расширение. JSON-RPC 2.0 по stdio, без зависимостей.
"""
import json
import os
import socket
import sys

SOCK = os.path.join(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"), "claude-for-zen", "zen.sock")
OUT = sys.stdout
sys.stdout = sys.stderr

THOUGHT = {"thought": {"type": "string", "description": "Одна короткая фраза: что и зачем делаешь сейчас. Показывается пользователю пилюлей «Claude …» поверх страницы. Пиши по-русски, по-человечески."}}
TAB = {"tabId": {"type": "integer", "description": "Вкладка (id из tabs_context). Без него — последняя вкладка, где работал Claude."}}


SERVER_ICONS = [{"src": "data:image/png;base64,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", "mimeType": "image/png", "sizes": ["64x64"]}]

# Стоп (Super+Esc → claude-hand-stop, общий с Claude Hand): текущий batch обрывается, новые действия 20 с — отказ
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
        raise RuntimeError("пользователь нажал стоп (Super+Esc): действия остановлены. Не продолжай сам — спроси пользователя")


# Пауза перед необратимым (как у Skydive): клик по ref кнопки «Отправить/Удалить/Оплатить…» — сначала обратный
# отсчёт пилюлей поверх страницы, Super+Esc за это время отменяет. Секунды — ~/.config/hand/review (3; 0 — выкл.).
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
            t = {"text": f"«{label[:24]}» через {n} с — Super+Esc отменит", "ms": 1500}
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
    {"name": "tabs_context", "description": "Список окон и вкладок Zen с id: какая активна, какие открыл Claude, какая текущая. Звать первым.",
     "inputSchema": obj({})},
    {"name": "tabs_create", "description": "Открыть новую вкладку (по умолчанию в фоне — не мешает пользователю) и сделать её текущей. Снимки и клики работают и в фоновой вкладке.",
     "inputSchema": obj({"url": {"type": "string"}, "foreground": {"type": "boolean", "description": "Показать вкладку пользователю (переключит его вкладку)."}})},
    {"name": "tabs_close", "description": "Закрыть вкладку.", "inputSchema": obj({**TAB})},
    {"name": "tabs_select", "description": "Вывести вкладку на передний план (только если пользователь просил показать).", "inputSchema": obj({**TAB})},
    {"name": "navigate", "description": "Перейти по адресу (без протокола — https://) или \"back\" / \"forward\" / \"reload\". Ждёт загрузки.",
     "inputSchema": obj({"url": {"type": "string"}, **TAB, **THOUGHT}, ["url"])},
    {"name": "read_page", "description": "Дерево доступности страницы: роли, имена, значения, у каждого элемента [ref_N] для computer/form_input. filter=interactive — только то, на что можно нажать/ввести.",
     "inputSchema": obj({"filter": {"type": "string", "enum": ["all", "interactive"]}, "ref_id": {"type": "string", "description": "Только поддерево этого ref."},
                         "depth": {"type": "integer"}, "max_chars": {"type": "integer"}, **TAB, **THOUGHT})},
    {"name": "find", "description": "Найти элементы, у которых роль/имя/текст содержит query (без учёта регистра). До 20 строк с ref.",
     "inputSchema": obj({"query": {"type": "string"}, **TAB, **THOUGHT}, ["query"])},
    {"name": "get_page_text", "description": "Видимый текст страницы (сначала article/main).",
     "inputSchema": obj({"max_chars": {"type": "integer"}, **TAB, **THOUGHT})},
    {"name": "form_input", "description": "Задать значение полю по ref: текст, вариант select (value или текст), чекбокс/радио (true/false).",
     "inputSchema": obj({"ref": {"type": "string"}, "value": {}, **TAB, **THOUGHT}, ["ref", "value"])},
    {"name": "computer", "description": (
        "Действия мышью и клавиатурой во вкладке — своим курсором Claude поверх страницы (курсор пользователя не двигается).\n"
        "screenshot — снимок вкладки; координаты всех действий — в пикселях последнего снимка.\n"
        "left_click / double_click / triple_click / right_click / hover — по coordinate [x, y] или ref.\n"
        "type — ввести text в поле с фокусом (сначала кликнуть в поле). key — клавиши через пробел: \"Enter\", \"ctrl+a Backspace\", repeat.\n"
        "scroll — coordinate + scroll_direction up/down/left/right + scroll_amount (×100 px). scroll_to — показать ref.\n"
        "left_click_drag — start_coordinate → coordinate. zoom — region [x0, y0, x1, y1] крупно. wait — duration (с).\n"
        "События синтетические: сайты, требующие настоящего жеста (открыть окно, полноэкранный режим, буфер обмена), могут их не принять."),
     "inputSchema": obj({
         "action": {"type": "string", "enum": ["screenshot", "left_click", "double_click", "triple_click", "right_click", "hover", "type", "key",
                                               "scroll", "scroll_to", "left_click_drag", "zoom", "wait"]},
         "coordinate": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2},
         "start_coordinate": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2},
         "ref": {"type": "string"}, "text": {"type": "string"}, "modifiers": {"type": "string", "description": "ctrl, shift, alt, cmd через +"},
         "repeat": {"type": "integer"}, "scroll_direction": {"type": "string", "enum": ["up", "down", "left", "right"]},
         "scroll_amount": {"type": "integer"}, "region": {"type": "array", "items": {"type": "number"}, "minItems": 4, "maxItems": 4},
         "duration": {"type": "number"}, **TAB, **THOUGHT}, ["action"])},
    {"name": "javascript_exec", "description": "Выполнить JS в странице (её переменные видны). Значение последнего выражения возвращается как JSON; await работает (тогда нужен return). Для отладки и чтения, не для обхода интерфейса.",
     "inputSchema": obj({"text": {"type": "string"}, **TAB, **THOUGHT}, ["text"])},
    {"name": "thinking", "description": "Показать пользователю поверх страницы, о чём сейчас думаешь (пилюля «Claude …»); text пустой — убрать. ms — сколько держать (0 — до следующей).",
     "inputSchema": obj({"text": {"type": "string"}, "ms": {"type": "integer"}, **TAB})},
]
TOOLS.append({"name": "batch", "description": (
    "Несколько шагов за ОДИН вызов (как Skydive: без круга модель↔инструмент на каждом действии). steps — [{tool, args}] "
    "любых инструментов zen по порядку (navigate, find, form_input, computer, get_page_text…); на первой ошибке стоп "
    "(keep_going — дальше). tabId — на все шаги. observe=true — после шагов дождаться, пока текст страницы затихнет, и "
    "вернуть, что в нём появилось/пропало (вместо отдельной проверки). ref из read_page/find внутри того же batch ещё "
    "нет — заранее известные ref и координаты можно."),
    "inputSchema": obj({"steps": {"type": "array", "items": {"type": "object", "properties": {
        "tool": {"type": "string"}, "args": {"type": "object"}}, "required": ["tool"]}},
        "keep_going": {"type": "boolean"}, "observe": {"type": "boolean"},
        "settle": {"type": "number", "description": "максимум ожидания затихания, с (по умолчанию 3)"}, **TAB, **THOUGHT},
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
        raise RuntimeError("нужен steps: [{tool, args}, …]")
    NAV = ("tabs_create", "navigate", "tabs_select", "tabs_context", "tabs_close")
    base = None                     # снимок текста — прямо перед первым действием на странице (после открытия вкладки)
    texts, images, t0 = [], [], time.time()
    for i, st in enumerate(steps[:50], 1):
        name = st.get("tool") or st.get("name")
        a = dict(st.get("args") or st.get("input") or {})
        if tab is not None and "tabId" not in a and name not in ("tabs_context", "tabs_create"):
            a["tabId"] = tab
        if args.get("thought") and "thought" not in a:
            a["thought"] = args["thought"]
        if name not in NAMES or name == "batch":
            texts.append(f"{i}. {name}: нет такого инструмента — остановлено")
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
            texts.append(f"{i}. {name}: ОШИБКА {e}")
            if not args.get("keep_going"):
                texts.append(f"остановлено на шаге {i} из {len(steps)}")
                break
            continue
        if name == "tabs_create" and tab is None:
            import re
            m = re.search(r"\[(\d+)\]", r.get("text", ""))
            tab = int(m.group(1)) if m else None
        texts.append(f"{i}. {name} ({(time.time() - ts) * 1000:.0f} мс): {r.get('text', '')}")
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
        body = "\n".join(new[:80])[:3000] or "нового текста нет"
        texts.append(f"--- после ({time.time() - t1:.1f} с): " +
                     ("страница не изменилась" if not new and not gone else body + (f"\n[пропало строк: {gone}]" if gone else "")))
    texts.append(f"всего {time.time() - t0:.1f} с")
    return {"text": "\n".join(texts), "images": images}


def call(tool, args, timeout=90):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout + 5)
    try:
        s.connect(SOCK)
    except OSError:
        raise RuntimeError("нет связи с Zen: браузер закрыт или расширение Claude for Zen выключено (сокет " + SOCK + ")")
    with s:
        s.sendall((json.dumps({"tool": tool, "args": args, "timeout": timeout}, ensure_ascii=False) + "\n").encode())
        buf = b""
        while not buf.endswith(b"\n"):
            chunk = s.recv(1 << 20)
            if not chunk:
                break
            buf += chunk
    res = json.loads(buf) if buf else {"error": "хост закрыл соединение"}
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
                         "serverInfo": {"name": "claude-for-zen", "title": "Claude for Zen", "version": "0.2.0", "icons": SERVER_ICONS},
                         "instructions": "Claude for Zen — браузер Zen пользователя через своё расширение. Быстро, как Skydive: цепочку шагов — одним batch (observe=true вернёт, что изменилось на странице), без лишних ходов. Начинай с tabs_context; свою работу веди в вкладке из tabs_create (она в фоне). "
                                         "В каждом действии передавай thought — короткую фразу, что делаешь: пользователь видит её поверх страницы. "
                                         "Экономь токены: читай страницу через get_page_text / read_page(filter=interactive) / find и действуй по ref (computer с ref, form_input) — screenshot только когда важен вид. "
                                         "Координаты — в пикселях последнего screenshot; ref — из read_page/find."})
    if meth == "tools/list":
        return reply(i, {"tools": TOOLS})
    if meth == "tools/call":
        name, args = p.get("name"), p.get("arguments") or {}
        if name not in NAMES:
            return reply(i, error={"code": -32602, "message": f"нет инструмента {name}"})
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
            return reply(i, {"content": [{"type": "text", "text": f"ошибка: {e}"}], "isError": True})
    if meth == "ping":
        return reply(i, {})
    if i is not None:
        reply(i, error={"code": -32601, "message": f"нет метода {meth}"})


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

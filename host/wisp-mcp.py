#!/usr/bin/env python3
"""MCP-сервер «zen» (Wisp): Claude управляет браузером Zen пользователя через расширение Wisp.

Расширение рисует свою стрелку Claude поверх страницы (волна клика, подсветка, пилюля «думаю…»), настоящий курсор
и фокус пользователя не трогаются; новые вкладки открываются в фоне. Связь: этот процесс → unix-сокет
$XDG_RUNTIME_DIR/wisp/zen.sock → wisp-host.py (его запускает Zen) → расширение. JSON-RPC 2.0 по stdio, без зависимостей.
"""
import json
import os
import socket
import sys

SOCK = os.path.join(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"), "wisp", "zen.sock")
OUT = sys.stdout
sys.stdout = sys.stderr

THOUGHT = {"thought": {"type": "string", "description": "Одна короткая фраза: что и зачем делаешь сейчас. Показывается пользователю пилюлей «Claude …» поверх страницы. Пиши по-русски, по-человечески."}}
TAB = {"tabId": {"type": "integer", "description": "Вкладка (id из tabs_context). Без него — последняя вкладка, где работал Claude."}}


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
NAMES = {t["name"] for t in TOOLS}


def call(tool, args, timeout=90):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout + 5)
    try:
        s.connect(SOCK)
    except OSError:
        raise RuntimeError("нет связи с Zen: браузер закрыт или расширение Wisp выключено (сокет " + SOCK + ")")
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
                         "serverInfo": {"name": "zen", "version": "0.1.0"},
                         "instructions": "Браузер Zen пользователя через расширение Wisp. Начинай с tabs_context; свою работу веди в вкладке из tabs_create (она в фоне). "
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
            r = call(name, args, timeout=120 if name == "navigate" else 90)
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
            print("wisp-mcp:", e, file=sys.stderr)


if __name__ == "__main__":
    main()

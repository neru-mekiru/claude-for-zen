# Wisp — Claude в Zen

Расширение Zen + MCP-сервер `zen`: Claude управляет браузером пользователя (вкладки, переход, дерево доступности с ref,
поиск, текст, клики/ввод/клавиши/прокрутка, формы, JS, снимки) со своим курсором поверх страницы (стиль «hand»:
стрелка cursor-claude, плашка «Claude · действие», кольцо клика, тоновая подсветка, пилюля «думаю…»).

- `extension/` — WebExtension MV2 (`wisp@mekiru.xyz`); `overlay.js` — визуальный слой (стили hand | expressive | glow, по умолчанию hand).
- `host/wisp-host.py` — native messaging хост (его запускает Zen; манифест в `~/.mozilla/native-messaging-hosts/wisp.json`),
  слушает `$XDG_RUNTIME_DIR/wisp/zen.sock`.
- `host/wisp-mcp.py` — MCP stdio-сервер, подключён к Claude Code как `zen` (user scope).
- `install.sh` — сборка `dist/wisp.xpi`, манифест хоста, регистрация MCP. Не создавать `~/.zen`: Zen тогда заводит там новый профиль.
- `sign.sh` — подпись на AMO как unlisted (ключи в `~/.config/wisp/amo.env`); перед повторной подписью поднять version в manifest.
  Основной профиль Zen требует подпись — ставить `dist/signed/*.xpi`.
- `demo/` — демо трёх стилей оверлея (`python3 -m http.server` в корне, открыть `/demo/index.html`).

События синтетические (isTrusted=false): сайты, требующие настоящего жеста (новое окно, буфер обмена, полный экран), могут их не принять.

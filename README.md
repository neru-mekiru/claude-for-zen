# Claude for Zen

> Неофициальный личный проект. С Anthropic не связан и ими не поддерживается; «Claude» и логотип Claude — товарные знаки Anthropic. Unofficial personal project, not affiliated with or endorsed by Anthropic.

(бывш. Wisp; переименовано 19.12.2026 вместе со всеми внутренними именами.) Расширение Zen + MCP-сервер `claude-for-zen`: Claude управляет браузером пользователя (вкладки, переход, дерево доступности с ref,
поиск, текст, клики/ввод/клавиши/прокрутка, формы, JS, снимки) со своим курсором поверх страницы (стиль «hand»:
стрелка cursor-claude, плашка «Claude · действие», кольцо клика, тоновая подсветка, пилюля «думаю…»).

- `extension/` — WebExtension MV2 (`claude-for-zen@mekiru.xyz`, с 0.2.0; старое `wisp@mekiru.xyz` удалить из Zen); `overlay.js` — визуальный слой (стили hand | expressive | glow, по умолчанию hand).
- `host/claude-for-zen-host.py` — native messaging хост `claude_for_zen` (его запускает Zen; манифест в `~/.mozilla/native-messaging-hosts/claude_for_zen.json`),
  слушает `$XDG_RUNTIME_DIR/claude-for-zen/zen.sock`.
- `host/claude-for-zen-mcp.py` — MCP stdio-сервер, подключён к Claude Code как `claude-for-zen` (user scope).
- `install.sh` — сборка `dist/claude-for-zen.xpi`, манифест хоста, регистрация MCP. Не создавать `~/.zen`: Zen тогда заводит там новый профиль.
- `sign.sh` — подпись на AMO как unlisted (ключи в `~/.config/claude-for-zen/amo.env`); перед повторной подписью поднять version в manifest.
  Основной профиль Zen требует подпись — ставить `dist/signed/*.xpi`.
- `demo/` — демо трёх стилей оверлея (`python3 -m http.server` в корне, открыть `/demo/index.html`).

События синтетические (isTrusted=false): сайты, требующие настоящего жеста (новое окно, буфер обмена, полный экран), могут их не принять.


Стоп и пауза (19.12): Super+Esc (`claude-hand-stop`) обрывает batch и 20 с отклоняет действия; клик по ref кнопки
«Отправить/Удалить/Оплатить…» сначала показывает обратный отсчёт пилюлей (`~/.config/hand/review`, по умолчанию 3 с).

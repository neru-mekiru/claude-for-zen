<div align="center">

<img src="extension/icons/claude-128.png" width="72" alt="">

# Claude for Zen

**Let Claude drive your [Zen](https://zen-browser.app) (or Firefox) browser, with its own visible cursor on the page.**

An extension plus an MCP server: tabs, page reading, clicks, typing and forms, all from Claude Code or any MCP client.

<sub>Unofficial personal project. Not affiliated with or endorsed by Anthropic. "Claude" and the Claude logo are trademarks of Anthropic.</sub>

<br>

<img src="docs/media/claude-for-zen-demo.webp" width="760" alt="Claude searches a recipe site, reads the results and saves one, with its cursor and a halftone wave showing what it reads">

<sub>Real recording, not a mockup: one `batch` call types and searches, `observe` reports the new results, a second call saves the recipe.</sub>

</div>

---

## Why

Claude in Chrome exists. This brings the same idea to Gecko browsers. It also borrows the speed ideas from OpenAI's Skydive:

- **One call, many steps.** `batch` runs a whole chain (`find → form_input → click`) without a model round trip per action.
- **See the result without asking.** `observe: true` waits until the page goes quiet and returns only what changed.
- **You can always see what it's doing.** It has its own cursor, a label naming the action (`Claude · reading`), a halftone wave over whatever it reads, and a pill with its current thought.
- **It works beside you.** Work happens in a background tab by default, so your own tab, cursor and focus stay yours.

<table>
<tr>
<td width="50%"><img src="docs/media/zen-still.png" alt="Claude's cursor on a page with the label Claude · reading"></td>
<td>

**What the overlay shows**

- the Claude cursor gliding to each target
- `Claude · click / typing / reading / found` labels
- a click ring and a halftone wave over what was read or changed
- a thought pill: one short line about the current step
- a countdown before irreversible buttons (see [Safety](#safety))

</td>
</tr>
</table>

## How it works

```mermaid
flowchart LR
    C["Claude Code<br/>(any MCP client)"] -- stdio --> M["claude-for-zen-mcp.py<br/>MCP server"]
    M -- "Unix socket<br/>$XDG_RUNTIME_DIR/claude-for-zen/zen.sock" --> H["claude-for-zen-host.py<br/>native messaging host"]
    H -- "native messaging" --> B["background.js"]
    B -- "tabs API" --> T["content.js + overlay.js<br/>in the page"]
```

Zen starts the native host when the extension loads. The MCP server connects to the host's socket, which only your user can open (mode `0600` in a `0700` directory). There are no network ports.

## Tools

| Tool | What it does |
|---|---|
| `tabs_context` | windows and tabs with ids: which one is active, which ones Claude opened |
| `tabs_create` / `tabs_select` / `tabs_close` | open a tab (in the background by default), bring it to the front, close it |
| `navigate` | open a URL, or go back, forward or reload; waits for the page to load |
| `read_page` | accessibility-style tree with `ref` ids (`filter: interactive` to keep it short) |
| `find` | elements whose role, name or text matches a query, with refs |
| `get_page_text` | the readable text of the page |
| `form_input` | set an input, select or checkbox by ref |
| `computer` | click, type, press keys, scroll or screenshot, by ref or by coordinates |
| `javascript_exec` | run JS in the page (falls back to the extension sandbox when the page CSP blocks eval) |
| `thinking` | show a thought pill without doing anything |
| `batch` | many steps in one call, with an optional `observe` diff at the end |

Every action accepts `thought`, a short line shown to you on top of the page.

## Install

Requirements: Zen or Firefox 115+, Python 3, and an MCP client (Claude Code, Claude Desktop, …).

```bash
git clone https://github.com/neru-mekiru/claude-for-zen
cd claude-for-zen
./install.sh          # builds dist/claude-for-zen.xpi, registers the native host, adds the MCP server to Claude Code
```

Release builds of Zen and Firefox only accept signed extensions:

- **Sign your own copy.** Put your AMO API keys in `~/.config/claude-for-zen/amo.env` (`WEB_EXT_API_KEY=…`, `WEB_EXT_API_SECRET=…`), run `./sign.sh`, then open `dist/signed/*.xpi` in the browser. Signing is unlisted: AMO signs the file but does not publish it.
- **Development.** Load `extension/manifest.json` from `about:debugging` → *This Firefox* → *Load Temporary Add-on*.

> Don't create `~/.zen` by hand: Zen treats it as a new profile root.

Other MCP clients: run `python3 host/claude-for-zen-mcp.py` as a stdio server.

## Safety

- **Pause before irreversible clicks.** Before it clicks a button named *Send, Submit, Delete, Pay, Buy, Place order, Confirm, Transfer* (or the Russian equivalents), the cursor shows a countdown such as `Delete in 3…`. The length is set in `~/.config/hand/review` (seconds, default 3, `0` turns it off).
- **Stop everything.** `claude-hand-stop` (bound to <kbd>Super</kbd>+<kbd>Esc</kbd> in [Claude Hand](https://github.com/neru-mekiru/claude-hand)) cancels the running batch and refuses new actions for 20 seconds.
- **Passwords** are masked in everything returned to the model (`value=•••`).
- **Pages cannot command it.** The content script only accepts messages from the extension itself.
- **Prompt injection is still possible.** The text Claude reads comes from websites. Treat it like any agent that browses for you.

Input events are synthetic (`isTrusted = false`). A few sites that require a real user gesture (opening a popup, writing to the clipboard, going fullscreen) may ignore them.

## Repository

```
extension/   WebExtension (MV2): background.js, content.js, overlay.js, icons
host/        claude-for-zen-host.py (native messaging) · claude-for-zen-mcp.py (MCP server)
demo/        the three overlay styles side by side (python3 -m http.server, open /demo/)
install.sh   build + register host + add MCP server
sign.sh      sign on AMO (unlisted)
```

## Related

- [Claude Hand](https://github.com/neru-mekiru/claude-hand): the same idea for the whole Linux desktop (Hyprland). A second cursor for any app, driven through the accessibility tree.

## License

[MIT](LICENSE)

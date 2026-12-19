#!/usr/bin/env bash
# install.sh — build claude-for-zen.xpi, register the native messaging host for Zen and add the "claude-for-zen" MCP to Claude Code.
# Safe to re-run. Install the extension itself in Zen: about:addons → ⚙ → "Install Add-on From File…" → dist/claude-for-zen.xpi
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
chmod +x host/claude-for-zen-host.py host/claude-for-zen-mcp.py

mkdir -p dist
rm -f dist/claude-for-zen.xpi
python3 -c "import zipfile,os,sys; z=zipfile.ZipFile('dist/claude-for-zen.xpi','w',zipfile.ZIP_DEFLATED); [z.write(os.path.join(r,f), os.path.relpath(os.path.join(r,f),'extension')) for r,_,fs in os.walk('extension') for f in fs]; z.close()"
echo "xpi: $ROOT/dist/claude-for-zen.xpi"

# Zen keeps profiles in ~/.config/zen but looks for native hosts in ~/.mozilla/native-messaging-hosts, like Firefox.
# Only ~/.mozilla: a ~/.zen folder would make Zen create a new profile there instead of using ~/.config/zen
for d in "$HOME/.mozilla/native-messaging-hosts"; do
  mkdir -p "$d"
  cat > "$d/claude_for_zen.json" <<EOF
{
  "name": "claude_for_zen",
  "description": "Claude for Zen: Claude ⇄ Zen bridge",
  "path": "$ROOT/host/claude-for-zen-host.py",
  "type": "stdio",
  "allowed_extensions": ["claude-for-zen@mekiru.xyz"]
}
EOF
done
echo "native host: claude_for_zen → $ROOT/host/claude-for-zen-host.py"

if command -v claude >/dev/null && ! claude mcp get claude-for-zen >/dev/null 2>&1; then
  claude mcp add -s user claude-for-zen -- python3 "$ROOT/host/claude-for-zen-mcp.py" && echo "MCP \"claude-for-zen\" added to Claude Code (user scope)"
fi

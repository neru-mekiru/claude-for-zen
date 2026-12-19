#!/usr/bin/env bash
# install.sh — собрать claude-for-zen.xpi, прописать native messaging хост для Zen и подключить MCP «claude-for-zen» к Claude Code.
# Повторный запуск безопасен. Само расширение ставит пользователь в Zen: about:addons → ⚙ → «Установить из файла» → dist/claude-for-zen.xpi
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
chmod +x host/claude-for-zen-host.py host/claude-for-zen-mcp.py

mkdir -p dist
rm -f dist/claude-for-zen.xpi
python3 -c "import zipfile,os,sys; z=zipfile.ZipFile('dist/claude-for-zen.xpi','w',zipfile.ZIP_DEFLATED); [z.write(os.path.join(r,f), os.path.relpath(os.path.join(r,f),'extension')) for r,_,fs in os.walk('extension') for f in fs]; z.close()"
echo "xpi: $ROOT/dist/claude-for-zen.xpi"

# Zen держит профили в ~/.config/zen, а native-хосты ищет, как Firefox, в ~/.mozilla/native-messaging-hosts
# только ~/.mozilla: папка ~/.zen заставила бы Zen завести новый профиль там вместо ~/.config/zen
for d in "$HOME/.mozilla/native-messaging-hosts"; do
  mkdir -p "$d"
  cat > "$d/claude_for_zen.json" <<EOF
{
  "name": "claude_for_zen",
  "description": "Claude for Zen: мост Claude ⇄ Zen",
  "path": "$ROOT/host/claude-for-zen-host.py",
  "type": "stdio",
  "allowed_extensions": ["claude-for-zen@mekiru.xyz"]
}
EOF
done
echo "native host: claude_for_zen → $ROOT/host/claude-for-zen-host.py"

if command -v claude >/dev/null && ! claude mcp get claude-for-zen >/dev/null 2>&1; then
  claude mcp add -s user claude-for-zen -- python3 "$ROOT/host/claude-for-zen-mcp.py" && echo "MCP «claude-for-zen» подключён к Claude Code (user scope)"
fi

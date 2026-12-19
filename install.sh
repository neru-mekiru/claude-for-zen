#!/usr/bin/env bash
# install.sh — собрать wisp.xpi, прописать native messaging хост для Zen и подключить MCP «claude-for-zen» к Claude Code.
# Повторный запуск безопасен. Само расширение ставит пользователь в Zen: about:addons → ⚙ → «Установить из файла» → dist/wisp.xpi
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
chmod +x host/wisp-host.py host/wisp-mcp.py

mkdir -p dist
rm -f dist/wisp.xpi
python3 -c "import zipfile,os,sys; z=zipfile.ZipFile('dist/wisp.xpi','w',zipfile.ZIP_DEFLATED); [z.write(os.path.join(r,f), os.path.relpath(os.path.join(r,f),'extension')) for r,_,fs in os.walk('extension') for f in fs]; z.close()"
echo "xpi: $ROOT/dist/wisp.xpi"

# Zen держит профили в ~/.config/zen, а native-хосты ищет, как Firefox, в ~/.mozilla/native-messaging-hosts
# только ~/.mozilla: папка ~/.zen заставила бы Zen завести новый профиль там вместо ~/.config/zen
for d in "$HOME/.mozilla/native-messaging-hosts"; do
  mkdir -p "$d"
  cat > "$d/wisp.json" <<EOF
{
  "name": "wisp",
  "description": "Claude for Zen: мост Claude ⇄ Zen",
  "path": "$ROOT/host/wisp-host.py",
  "type": "stdio",
  "allowed_extensions": ["wisp@mekiru.xyz"]
}
EOF
done
echo "native host: wisp → $ROOT/host/wisp-host.py"

if command -v claude >/dev/null && ! claude mcp get zen >/dev/null 2>&1; then
  claude mcp add -s user claude-for-zen -- python3 "$ROOT/host/wisp-mcp.py" && echo "MCP «claude-for-zen» подключён к Claude Code (user scope)"
fi

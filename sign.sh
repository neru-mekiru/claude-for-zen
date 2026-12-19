#!/usr/bin/env bash
# sign.sh — подписать Claude for Zen на addons.mozilla.org как НЕОПУБЛИКОВАННОЕ (unlisted): в каталоге его не будет,
# Mozilla только автоматически проверяет код и ставит подпись. Бесплатно. Ключи — ~/.config/claude-for-zen/amo.env
# (WEB_EXT_API_KEY = JWT issuer, WEB_EXT_API_SECRET = JWT secret; addons.mozilla.org/developers/addon/api/key/).
# Каждая подпись — новая версия: перед повторным запуском поднять "version" в extension/manifest.json.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . "$HOME/.config/claude-for-zen/amo.env"; set +a
[ -n "${WEB_EXT_API_KEY:-}" ] && [ -n "${WEB_EXT_API_SECRET:-}" ] || { echo "заполните ~/.config/claude-for-zen/amo.env"; exit 1; }
npx -y web-ext@latest sign -s extension -a dist/signed --channel unlisted
ls -t dist/signed/*.xpi | head -1

#!/usr/bin/env bash
# sign.sh — sign Claude for Zen on addons.mozilla.org as UNLISTED: it won't appear in the catalogue,
# Mozilla only runs the automated review and signs it. Free. Keys go in ~/.config/claude-for-zen/amo.env
# (WEB_EXT_API_KEY = JWT issuer, WEB_EXT_API_SECRET = JWT secret; addons.mozilla.org/developers/addon/api/key/).
# Every signature is a new version: bump "version" in extension/manifest.json before running it again.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . "$HOME/.config/claude-for-zen/amo.env"; set +a
[ -n "${WEB_EXT_API_KEY:-}" ] && [ -n "${WEB_EXT_API_SECRET:-}" ] || { echo "fill in ~/.config/claude-for-zen/amo.env"; exit 1; }
npx -y web-ext@latest sign -s extension -a dist/signed --channel unlisted
ls -t dist/signed/*.xpi | head -1

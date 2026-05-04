#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_FILE="${ROOT_DIR}/whatsapp-bot.zip"

cd "$ROOT_DIR"
rm -f "$OUT_FILE"
zip -rq "$OUT_FILE" whatsapp-bot -x "whatsapp-bot/node_modules/*" "whatsapp-bot/.env"

echo "Готово: $OUT_FILE"

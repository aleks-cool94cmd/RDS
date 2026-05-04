#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js не найден. Установите Node.js 20+ и повторите." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "npm не найден. Установите npm и повторите." >&2
  exit 1
fi

npm install

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Создан файл .env из шаблона .env.example"
  echo "Откройте .env и заполните все переменные перед запуском."
else
  echo ".env уже существует, пропускаю копирование"
fi

echo "Готово. Следующий шаг: npm run dev"

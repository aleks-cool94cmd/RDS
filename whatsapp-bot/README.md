# WhatsApp-бот для парикмахера (без ИИ)

Ниже — **простой рабочий вариант**, который можно установить и запустить самостоятельно.

Что умеет бот:
- автоответ клиенту;
- запись в Google Sheets;
- перенос/отмена;
- напоминания за 1 день;
- список услуг и цен.

---

## 1) Что нужно заранее

1. **Node.js 20+** и npm.
2. **WhatsApp Business Cloud API** (Meta Developer).
3. **Google Sheet** с листом `appointments`.
4. **Google Service Account** + доступ к таблице на email сервисного аккаунта.

---

## 2) Установка (самый простой путь)

```bash
cd whatsapp-bot
./install.sh
```

Скрипт:
- поставит зависимости (`npm install`),
- создаст `.env` из шаблона `.env.example` (если файла еще нет).

---

## 3) Заполнить `.env`

Откройте файл `.env` и заполните:

- `WHATSAPP_TOKEN` — токен WhatsApp Cloud API;
- `WHATSAPP_PHONE_NUMBER_ID` — ID номера в Meta;
- `WHATSAPP_VERIFY_TOKEN` — любой ваш секрет для webhook-верификации;
- `GOOGLE_SPREADSHEET_ID` — ID Google-таблицы;
- `GOOGLE_SERVICE_ACCOUNT_EMAIL` — email сервисного аккаунта;
- `GOOGLE_PRIVATE_KEY` — приватный ключ сервисного аккаунта;
- `REMINDER_CRON` — как часто проверять напоминания (по умолчанию каждый час).

---

## 4) Запуск

```bash
npm run dev
```

Если нужно обычное прод-запуск:

```bash
npm start
```

---

## 5) Настройка webhook в Meta

В Meta Developer укажите:
- Callback URL: `https://ваш-домен/webhook`
- Verify token: то же значение, что в `WHATSAPP_VERIFY_TOKEN`

После этого Meta сможет отправлять входящие сообщения в ваш сервер.

---

## 6) Команды клиента в WhatsApp

- `запись`
- `перенос`
- `отмена`
- `услуги` / `цены`

---

## 7) Где сам скрипт

Главный файл бота: **`whatsapp-bot/server.js`**.

Именно там:
- логика диалога,
- запись/перенос/отмена,
- работа с Google Sheets,
- отправка напоминаний.

---

## 8) Как подставить ваши услуги и цены

Откройте `server.js` и измените функцию `getServicesText()`.

---

## 9) Как скачать архивом

Если хотите получить все файлы одним архивом:

```bash
cd /workspace/RDS/whatsapp-bot
./export-zip.sh
```

После этого архив будет в корне проекта: `whatsapp-bot.zip`.

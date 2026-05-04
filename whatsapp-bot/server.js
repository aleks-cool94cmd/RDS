import express from 'express';
import dotenv from 'dotenv';
import dayjs from 'dayjs';
import cron from 'node-cron';
import { google } from 'googleapis';

dotenv.config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const SPREADSHEET_ID = process.env.GOOGLE_SPREADSHEET_ID;

const clientsState = new Map();
const SHEET_NAME = 'appointments';

function getSheetsClient() {
  const auth = new google.auth.JWT(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    null,
    (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    ['https://www.googleapis.com/auth/spreadsheets']
  );
  return google.sheets({ version: 'v4', auth });
}

async function ensureSheetHeader() {
  const sheets = getSheetsClient();
  const header = [['id', 'phone', 'name', 'service', 'date', 'time', 'status', 'createdAt', 'reminded']];
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A1:I1`
  }).catch(() => null);

  if (!result || !result.data.values || result.data.values.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `${SHEET_NAME}!A1:I1`,
      valueInputOption: 'RAW',
      requestBody: { values: header }
    });
  }
}

async function appendAppointment(data) {
  const sheets = getSheetsClient();
  const id = `APPT-${Date.now()}`;
  const values = [[
    id,
    data.phone,
    data.name,
    data.service,
    data.date,
    data.time,
    'active',
    dayjs().format('YYYY-MM-DD HH:mm'),
    'no'
  ]];

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A:I`,
    valueInputOption: 'RAW',
    requestBody: { values }
  });

  return id;
}

async function listAppointments() {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A2:I`
  });
  return res.data.values || [];
}

async function updateRow(rowIndex, values) {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A${rowIndex}:I${rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: { values: [values] }
  });
}

async function sendWhatsAppMessage(to, text) {
  const res = await fetch(`https://graph.facebook.com/v20.0/${PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text }
    })
  });

  if (!res.ok) {
    const payload = await res.text();
    console.error('WhatsApp send error:', payload);
  }
}

function getServicesText() {
  return [
    'Услуги и цены:',
    '1) Мужская стрижка — 1500₽',
    '2) Женская стрижка — 2500₽',
    '3) Окрашивание — 5000₽',
    '4) Укладка — 2000₽',
    '',
    'Напишите *запись*, чтобы записаться.'
  ].join('\n');
}

async function handleTextMessage(phone, text) {
  const msg = text.trim().toLowerCase();
  const state = clientsState.get(phone) || { step: 'idle', data: {} };

  if (msg === 'цены' || msg === 'услуги') {
    await sendWhatsAppMessage(phone, getServicesText());
    return;
  }

  if (msg === 'запись') {
    clientsState.set(phone, { step: 'service', data: {} });
    await sendWhatsAppMessage(phone, 'Выберите услугу: 1, 2, 3 или 4.');
    return;
  }

  if (msg === 'отмена') {
    const rows = await listAppointments();
    const idx = rows.findIndex(r => r[1] === phone && r[6] === 'active');
    if (idx === -1) {
      await sendWhatsAppMessage(phone, 'Активная запись не найдена.');
      return;
    }
    rows[idx][6] = 'cancelled';
    await updateRow(idx + 2, rows[idx]);
    await sendWhatsAppMessage(phone, 'Ваша запись отменена.');
    return;
  }

  if (msg === 'перенос') {
    clientsState.set(phone, { step: 'reschedule_date', data: {} });
    await sendWhatsAppMessage(phone, 'Укажите новую дату в формате ГГГГ-ММ-ДД');
    return;
  }

  if (state.step === 'service') {
    const map = { '1': 'Мужская стрижка', '2': 'Женская стрижка', '3': 'Окрашивание', '4': 'Укладка' };
    if (!map[msg]) {
      await sendWhatsAppMessage(phone, 'Пожалуйста, выберите 1, 2, 3 или 4.');
      return;
    }
    state.data.service = map[msg];
    state.step = 'name';
    clientsState.set(phone, state);
    await sendWhatsAppMessage(phone, 'Введите ваше имя.');
    return;
  }

  if (state.step === 'name') {
    state.data.name = text.trim();
    state.step = 'date';
    clientsState.set(phone, state);
    await sendWhatsAppMessage(phone, 'Введите дату: ГГГГ-ММ-ДД');
    return;
  }

  if (state.step === 'date') {
    if (!dayjs(text.trim(), 'YYYY-MM-DD', true).isValid()) {
      await sendWhatsAppMessage(phone, 'Неверная дата. Пример: 2026-05-10');
      return;
    }
    state.data.date = text.trim();
    state.step = 'time';
    clientsState.set(phone, state);
    await sendWhatsAppMessage(phone, 'Введите время: ЧЧ:ММ (например 15:30)');
    return;
  }

  if (state.step === 'time') {
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(text.trim())) {
      await sendWhatsAppMessage(phone, 'Неверное время. Пример: 15:30');
      return;
    }
    state.data.time = text.trim();
    state.data.phone = phone;
    const id = await appendAppointment(state.data);
    clientsState.delete(phone);
    await sendWhatsAppMessage(phone, `Готово ✅\nЗапись №${id}\n${state.data.service}\n${state.data.date} ${state.data.time}`);
    return;
  }

  if (state.step === 'reschedule_date') {
    if (!dayjs(text.trim(), 'YYYY-MM-DD', true).isValid()) {
      await sendWhatsAppMessage(phone, 'Неверная дата. Пример: 2026-05-10');
      return;
    }
    state.data.date = text.trim();
    state.step = 'reschedule_time';
    clientsState.set(phone, state);
    await sendWhatsAppMessage(phone, 'Введите новое время: ЧЧ:ММ');
    return;
  }

  if (state.step === 'reschedule_time') {
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(text.trim())) {
      await sendWhatsAppMessage(phone, 'Неверное время. Пример: 15:30');
      return;
    }
    const rows = await listAppointments();
    const idx = rows.findIndex(r => r[1] === phone && r[6] === 'active');
    if (idx === -1) {
      clientsState.delete(phone);
      await sendWhatsAppMessage(phone, 'Активная запись не найдена для переноса.');
      return;
    }
    rows[idx][4] = state.data.date;
    rows[idx][5] = text.trim();
    await updateRow(idx + 2, rows[idx]);
    clientsState.delete(phone);
    await sendWhatsAppMessage(phone, `Запись перенесена на ${rows[idx][4]} ${rows[idx][5]}.`);
    return;
  }

  await sendWhatsAppMessage(
    phone,
    'Здравствуйте! Я бот записи.\nКоманды:\n• запись\n• перенос\n• отмена\n• услуги'
  );
}

app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

app.post('/webhook', async (req, res) => {
  const value = req.body?.entry?.[0]?.changes?.[0]?.value;
  const message = value?.messages?.[0];

  if (message?.type === 'text') {
    const phone = message.from;
    const text = message.text.body;
    await handleTextMessage(phone, text);
  }

  res.sendStatus(200);
});

async function sendReminders() {
  const rows = await listAppointments();
  const tomorrow = dayjs().add(1, 'day').format('YYYY-MM-DD');

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row[6] === 'active' && row[4] === tomorrow && row[8] !== 'yes') {
      await sendWhatsAppMessage(row[1], `Напоминание: завтра у вас запись на ${row[5]}.`);
      row[8] = 'yes';
      await updateRow(i + 2, row);
    }
  }
}

await ensureSheetHeader();
cron.schedule(process.env.REMINDER_CRON || '0 * * * *', sendReminders);

app.listen(PORT, () => {
  console.log(`Server started on :${PORT}`);
});

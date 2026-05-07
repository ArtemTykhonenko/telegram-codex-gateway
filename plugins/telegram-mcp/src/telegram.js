const API_BASE = "https://api.telegram.org";

export class TelegramConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "TelegramConfigError";
  }
}

function normalizeToken(token) {
  const normalized = token?.trim();
  if (!normalized) {
    throw new TelegramConfigError("TELEGRAM_BOT_TOKEN is not set.");
  }
  return normalized;
}

export function getBotToken() {
  return normalizeToken(process.env.TELEGRAM_BOT_TOKEN);
}

export function getAllowedChatIds() {
  const raw = process.env.TELEGRAM_ALLOWED_CHAT_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

export function assertChatAllowed(chatId) {
  const normalized = String(chatId);
  if (process.env.TELEGRAM_ALLOW_ANY_CHAT === "true") {
    return;
  }

  const allowed = getAllowedChatIds();
  if (allowed.size === 0) {
    throw new TelegramConfigError(
      "Sending is locked. Set TELEGRAM_ALLOWED_CHAT_IDS or TELEGRAM_ALLOW_ANY_CHAT=true.",
    );
  }

  if (!allowed.has(normalized)) {
    throw new TelegramConfigError(
      `Chat ${normalized} is not in TELEGRAM_ALLOWED_CHAT_IDS.`,
    );
  }
}

function buildUrl(method, token = getBotToken()) {
  return `${API_BASE}/bot${normalizeToken(token)}/${method}`;
}

async function parseTelegramResponse(response, method) {
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`Telegram ${method} returned non-JSON response: ${response.status}`);
  }

  if (!response.ok || body?.ok !== true) {
    const description = body?.description ?? response.statusText;
    throw new Error(`Telegram ${method} failed: ${description}`);
  }

  return body.result;
}

export async function callTelegram(method, payload = {}, options = {}) {
  const token = options.token ? normalizeToken(options.token) : getBotToken();
  const transport = options.transport ?? "json";

  let response;
  if (transport === "query") {
    const url = new URL(buildUrl(method, token));
    for (const [key, value] of Object.entries(payload)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, String(value));
    }
    response = await fetch(url, { method: "GET" });
  } else if (transport === "form") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(payload)) {
      if (value === undefined || value === null) continue;
      params.set(key, String(value));
    }
    response = await fetch(buildUrl(method, token), {
      method: "POST",
      body: params,
    });
  } else {
    response = await fetch(buildUrl(method, token), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  return parseTelegramResponse(response, method);
}

export function summarizeUpdate(update) {
  const message =
    update.message ??
    update.edited_message ??
    update.channel_post ??
    update.edited_channel_post ??
    update.callback_query?.message ??
    null;

  const chat = message?.chat ?? null;
  const from = update.message?.from ?? update.callback_query?.from ?? null;

  return {
    update_id: update.update_id,
    message_id: message?.message_id,
    chat: chat
      ? {
          id: chat.id,
          type: chat.type,
          title: chat.title,
          username: chat.username,
          first_name: chat.first_name,
          last_name: chat.last_name,
        }
      : null,
    from: from
      ? {
          id: from.id,
          is_bot: from.is_bot,
          username: from.username,
          first_name: from.first_name,
          last_name: from.last_name,
          language_code: from.language_code,
        }
      : null,
    text: message?.text ?? message?.caption ?? null,
    date: message?.date,
    callback_query: update.callback_query
      ? {
          id: update.callback_query.id,
          data: update.callback_query.data,
        }
      : null,
  };
}

export function splitTelegramText(text, maxLength = 4096) {
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks = [];
  let remaining = text;
  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf("\n", maxLength);
    if (splitAt < maxLength * 0.5) {
      splitAt = remaining.lastIndexOf(" ", maxLength);
    }
    if (splitAt < maxLength * 0.5) {
      splitAt = maxLength;
    }
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks.filter(Boolean);
}

export async function sendTelegramMessage({
  chatId,
  text,
  replyToMessageId,
  parseMode,
  disableWebPagePreview,
  token,
}) {
  assertChatAllowed(chatId);
  const parts = splitTelegramText(text);
  const messages = [];

  for (const [index, part] of parts.entries()) {
    const message = await callTelegram(
      "sendMessage",
      {
        chat_id: chatId,
        text: part,
        reply_to_message_id: index === 0 ? replyToMessageId : undefined,
        parse_mode: parseMode,
        disable_web_page_preview: disableWebPagePreview,
      },
      { token, transport: "form" },
    );
    messages.push(message);
  }

  return messages;
}

export async function sendTyping(chatId, token) {
  return callTelegram(
    "sendChatAction",
    { chat_id: chatId, action: "typing" },
    { token, transport: "form" },
  );
}

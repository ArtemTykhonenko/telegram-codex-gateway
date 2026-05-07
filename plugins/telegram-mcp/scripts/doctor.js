#!/usr/bin/env node
import { callTelegram, getAllowedChatIds } from "../src/telegram.js";

const checks = [];

checks.push({
  name: "Node.js",
  ok: true,
  detail: process.version,
});

checks.push({
  name: "TELEGRAM_BOT_TOKEN",
  ok: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  detail: process.env.TELEGRAM_BOT_TOKEN ? "set" : "missing",
});

const allowedChatIds = [...getAllowedChatIds()];
checks.push({
  name: "Send guard",
  ok: allowedChatIds.length > 0 || process.env.TELEGRAM_ALLOW_ANY_CHAT === "true",
  detail:
    allowedChatIds.length > 0
      ? `allowed chat ids: ${allowedChatIds.join(", ")}`
      : process.env.TELEGRAM_ALLOW_ANY_CHAT === "true"
        ? "TELEGRAM_ALLOW_ANY_CHAT=true"
        : "locked until TELEGRAM_ALLOWED_CHAT_IDS is set",
});

if (process.env.TELEGRAM_BOT_TOKEN?.trim()) {
  try {
    const me = await callTelegram("getMe", {}, { transport: "query" });
    checks.push({
      name: "Telegram getMe",
      ok: true,
      detail: `${me.username ?? me.first_name} (${me.id})`,
    });
  } catch (error) {
    checks.push({
      name: "Telegram getMe",
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

for (const check of checks) {
  console.log(`${check.ok ? "OK" : "WARN"} ${check.name}: ${check.detail}`);
}

if (checks.some((check) => !check.ok && check.name === "Telegram getMe")) {
  process.exitCode = 1;
}

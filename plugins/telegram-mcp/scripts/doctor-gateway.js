#!/usr/bin/env node
import { getGatewayConfig } from "../src/runtime-config.js";
import { callTelegram } from "../src/telegram.js";

const checks = [];

checks.push({ name: "Node.js", ok: true, detail: process.version });
checks.push({
  name: "TELEGRAM_BOT_TOKEN",
  ok: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  detail: process.env.TELEGRAM_BOT_TOKEN ? "set" : "missing",
});
checks.push({
  name: "TELEGRAM_ALLOWED_CHAT_IDS",
  ok: Boolean(process.env.TELEGRAM_ALLOWED_CHAT_IDS?.trim()) || process.env.TELEGRAM_ALLOW_ANY_CHAT === "true",
  detail: process.env.TELEGRAM_ALLOWED_CHAT_IDS?.trim() || "missing",
});

try {
  const config = getGatewayConfig();
  checks.push({
    name: "Runtime config",
    ok: true,
    detail: `data=${config.dataDir} workspace=${config.workspaceRoot} default_project=${config.defaultProjectRoot} full_access=${config.fullAccess}`,
  });
  const me = await callTelegram("getMe", {}, { token: config.telegramToken, transport: "query" });
  checks.push({
    name: "Telegram getMe",
    ok: true,
    detail: `${me.username ?? me.first_name} (${me.id})`,
  });
} catch (error) {
  checks.push({
    name: "Gateway init",
    ok: false,
    detail: error instanceof Error ? error.message : String(error),
  });
}

for (const check of checks) {
  console.log(`${check.ok ? "OK" : "WARN"} ${check.name}: ${check.detail}`);
}

if (checks.some((check) => !check.ok)) {
  process.exitCode = 1;
}

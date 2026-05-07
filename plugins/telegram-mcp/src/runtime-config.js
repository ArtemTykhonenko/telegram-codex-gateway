import path from "node:path";
import { getAllowedChatIds, getBotToken } from "./telegram.js";

function parseInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolean(value, fallback = false) {
  if (value === undefined) {
    return fallback;
  }
  return value === "true";
}

function parsePathList(value) {
  return (value ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => path.resolve(item));
}

export function getBaseRuntimeConfig() {
  return {
    dataDir: path.resolve(process.env.TELEGRAM_RUNTIME_DATA_DIR ?? "D:/codex_agent/telegram-runtime"),
    workspaceRoot: path.resolve(process.env.TELEGRAM_RUNTIME_WORKSPACE_ROOT ?? "D:/projects"),
    defaultProjectRoot: path.resolve(
      process.env.TELEGRAM_RUNTIME_DEFAULT_PROJECT_ROOT ?? "D:/projects/telegram",
    ),
    fullAccess: parseBoolean(process.env.TELEGRAM_RUNTIME_FULL_ACCESS, true),
    allowedRoots: parsePathList(process.env.TELEGRAM_RUNTIME_ALLOWED_ROOTS),
  };
}

export function getGatewayConfig() {
  return {
    ...getBaseRuntimeConfig(),
    telegramToken: getBotToken(),
    allowedChatIds: getAllowedChatIds(),
    allowAnyChat: process.env.TELEGRAM_ALLOW_ANY_CHAT === "true",
    pollTimeoutSeconds: parseInteger(process.env.TELEGRAM_GATEWAY_POLL_TIMEOUT_SEC, 20),
    loopDelayMs: parseInteger(process.env.TELEGRAM_GATEWAY_LOOP_DELAY_MS, 1500),
    sendAck: parseBoolean(process.env.TELEGRAM_GATEWAY_SEND_ACK, true),
  };
}

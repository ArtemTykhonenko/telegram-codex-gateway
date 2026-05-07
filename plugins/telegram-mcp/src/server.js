#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  assertChatAllowed,
  callTelegram,
  getAllowedChatIds,
  sendTelegramMessage,
  summarizeUpdate,
} from "./telegram.js";

const server = new McpServer({
  name: "telegram-mcp",
  version: "0.1.0",
});

function asText(payload) {
  return {
    content: [
      {
        type: "text",
        text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function toErrorResult(error) {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: error instanceof Error ? error.message : String(error),
      },
    ],
  };
}

server.registerTool(
  "telegram_get_me",
  {
    title: "Get Telegram Bot Identity",
    description: "Verify the Telegram bot token and return the bot profile from getMe.",
    inputSchema: {},
  },
  async () => {
    try {
      return asText(await callTelegram("getMe"));
    } catch (error) {
      return toErrorResult(error);
    }
  },
);

server.registerTool(
  "telegram_get_updates",
  {
    title: "Read Telegram Bot Updates",
    description:
      "Poll recent Telegram bot updates. Use this to discover chat IDs and read commands sent to the bot.",
    inputSchema: {
      offset: z.number().int().optional().describe("Update offset. Use last update_id + 1 to acknowledge updates."),
      limit: z.number().int().min(1).max(100).optional().describe("Maximum number of updates to return."),
      timeout: z.number().int().min(0).max(50).optional().describe("Long-poll timeout in seconds."),
      raw: z.boolean().optional().describe("Return raw Telegram updates instead of compact summaries."),
    },
  },
  async ({ offset, limit = 20, timeout = 0, raw = false }) => {
    try {
      const updates = await callTelegram("getUpdates", {
        offset,
        limit,
        timeout,
        allowed_updates: ["message", "edited_message", "channel_post", "callback_query"],
      });

      return asText({
        count: updates.length,
        updates: raw ? updates : updates.map(summarizeUpdate),
      });
    } catch (error) {
      return toErrorResult(error);
    }
  },
);

server.registerTool(
  "telegram_send_message",
  {
    title: "Send Telegram Message",
    description:
      "Send a text message through the Telegram bot. Sending is restricted by TELEGRAM_ALLOWED_CHAT_IDS unless TELEGRAM_ALLOW_ANY_CHAT=true.",
    inputSchema: {
      chat_id: z.union([z.string(), z.number()]).describe("Target Telegram chat ID."),
      text: z.string().min(1).max(4096).describe("Message text, up to Telegram's 4096 character limit."),
      parse_mode: z.enum(["MarkdownV2", "HTML"]).optional().describe("Telegram parse mode."),
      disable_web_page_preview: z.boolean().optional().describe("Disable link previews."),
      reply_to_message_id: z.number().int().optional().describe("Optional message ID to reply to."),
    },
  },
  async ({ chat_id, text, parse_mode, disable_web_page_preview, reply_to_message_id }) => {
    try {
      assertChatAllowed(chat_id);
      const [message] = await sendTelegramMessage({
        chatId: chat_id,
        text,
        parseMode: parse_mode,
        disableWebPagePreview: disable_web_page_preview,
        replyToMessageId: reply_to_message_id,
      });

      return asText({
        sent: true,
        chat_id: message.chat?.id,
        message_id: message.message_id,
        date: message.date,
      });
    } catch (error) {
      return toErrorResult(error);
    }
  },
);

server.registerTool(
  "telegram_get_chat",
  {
    title: "Get Telegram Chat",
    description: "Fetch metadata for a Telegram chat visible to the bot.",
    inputSchema: {
      chat_id: z.union([z.string(), z.number()]).describe("Telegram chat ID, username, or channel username."),
    },
  },
  async ({ chat_id }) => {
    try {
      return asText(await callTelegram("getChat", { chat_id }, { transport: "query" }));
    } catch (error) {
      return toErrorResult(error);
    }
  },
);

server.registerTool(
  "telegram_config_status",
  {
    title: "Telegram MCP Config Status",
    description: "Show local Telegram MCP configuration status without revealing the bot token.",
    inputSchema: {},
  },
  async () =>
    asText({
      has_bot_token: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      allowed_chat_ids: [...getAllowedChatIds()],
      allow_any_chat: process.env.TELEGRAM_ALLOW_ANY_CHAT === "true",
    }),
);

const transport = new StdioServerTransport();
await server.connect(transport);

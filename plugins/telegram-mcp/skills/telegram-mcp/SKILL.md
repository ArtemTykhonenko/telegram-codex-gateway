---
name: telegram-mcp
description: Use when sending Telegram notifications, reading Telegram bot updates, discovering Telegram chat IDs, or checking the Telegram bot connection through the local Telegram MCP server.
---

# Telegram MCP

Use this skill when the user asks Codex to interact with Telegram through the local MCP server.

## Safety

- Never reveal `TELEGRAM_BOT_TOKEN`.
- Prefer `telegram_config_status` before write actions.
- For `telegram_send_message`, use only chat IDs approved by `TELEGRAM_ALLOWED_CHAT_IDS` unless the user intentionally enabled `TELEGRAM_ALLOW_ANY_CHAT=true`.
- For destructive or sensitive workflows triggered from Telegram, ask for explicit confirmation in Telegram so the user can answer with `/approve` or `/deny`.

## Common Flow

1. Call `telegram_config_status`.
2. If the user needs their chat ID, call `telegram_get_updates` after they message the bot.
3. Send messages with `telegram_send_message`.
4. If a send is blocked, tell the user to add the chat ID to `TELEGRAM_ALLOWED_CHAT_IDS` and restart Codex.

# Telegram Gateway For Local Codex

This repository packages a practical bridge between Telegram and a local Codex Desktop workflow.

It is not just an MCP server. The useful part is the whole stack:

- a local Telegram Bot API gateway
- a queue-based runtime with per-chat session state
- a Codex heartbeat turn processor
- optional Telegram-side confirmations for genuinely ambiguous actions

The result is a Telegram chat that can keep talking to the same local Codex setup on your laptop, remember project context, and continue work turn by turn.

## What This Is

The implementation lives in [`plugins/telegram-mcp`](plugins/telegram-mcp), but conceptually it is a gateway automation project rather than "just another MCP."

Main capabilities:

- receive Telegram messages and queue them locally
- keep one ongoing session per `chat_id`
- store active project, language, and persona per chat
- let Codex process turns from the queue
- send answers back to Telegram
- support commands like `/project`, `/pause`, `/resume`, `/stop`
- keep confirmations in Telegram when a human choice is really needed

## Architecture

1. Telegram messages arrive through the bot.
2. The local gateway writes turns into the runtime queue.
3. Codex heartbeat automation picks up pending turns.
4. The turn processor works inside the selected project for that chat.
5. Replies are written to outbox and delivered back to Telegram.

Current defaults:

- runtime root: `D:\codex_agent\telegram-runtime`
- default chat project: `D:\projects\telegram`
- per-chat project switching supported

## Repository Layout

- [`plugins/telegram-mcp`](plugins/telegram-mcp) - source code and plugin/runtime scripts
- [`plugins/telegram-mcp/README.md`](plugins/telegram-mcp/README.md) - setup and usage details
- [`plugins/telegram-mcp/TURN_PROCESSOR.md`](plugins/telegram-mcp/TURN_PROCESSOR.md) - turn-processing runbook

## Publish Notes

Before publishing to GitHub, keep these rules:

- do not commit bot tokens
- do not commit local runtime data
- do not commit logs
- do not commit `node_modules`
- do not commit user-specific Codex config files

The included `.gitignore` is set up for that.

## Suggested Repository Name

Good repo names for publishing:

- `telegram-codex-gateway`
- `codex-telegram-gateway`
- `telegram-local-codex-bridge`

The clearest one is probably `telegram-codex-gateway`.

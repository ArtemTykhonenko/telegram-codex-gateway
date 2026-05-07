# Telegram MCP / Codex Gateway

Local stdio MCP server for the Telegram Bot API plus a queue-based runtime that lets Telegram act as a transport layer for your local Codex workflow.

Important framing: this project is more useful as a `Telegram gateway for local Codex` than as a standalone MCP server. The MCP part is only one layer of the whole flow.

This setup typically uses three separate roots:

- plugin code: `<CODEX_HOME>\plugins\telegram-mcp`
- runtime queue: `D:\codex_agent\telegram-runtime`
- default chat project: `D:\projects\telegram`

Current default for this local setup:

- Telegram runtime full filesystem access is enabled
- relative project paths resolve from `D:\projects`
- every new Telegram chat starts in `D:\projects\telegram` until you switch it

## Tools

- `telegram_config_status`: show config status without revealing the token
- `telegram_get_me`: verify bot identity
- `telegram_get_updates`: read bot updates and discover chat IDs
- `telegram_get_chat`: inspect a chat visible to the bot
- `telegram_send_message`: send text messages through the bot

## Telegram Gateway

`start:gateway` runs a polling worker that:

- stores dialog state per `chat_id`
- writes incoming turns into a local runtime queue
- sends queued assistant replies from outbox back to Telegram
- supports `/status`, `/project`, `/pause`, `/resume`, `/stop`, `/approve`, `/deny`, and `/reset`

Codex itself processes the queued turns from the same laptop and workspace.

## Setup

1. Create a bot with BotFather and copy the bot token.
2. Set environment variables before starting Codex:

```powershell
[Environment]::SetEnvironmentVariable("TELEGRAM_BOT_TOKEN", "<bot-token>", "User")
[Environment]::SetEnvironmentVariable("TELEGRAM_ALLOWED_CHAT_IDS", "<your-chat-id>", "User")
```

Or use the helper from the plugin directory:

```powershell
.\scripts\set-user-env.ps1 `
  -BotToken "<bot-token>" `
  -AllowedChatIds "<your-chat-id>" `
  -RuntimeDataDir "D:\codex_agent\telegram-runtime" `
  -WorkspaceRoot "D:\projects" `
  -DefaultProjectRoot "D:\projects\telegram" `
  -FullRuntimeAccess $true
```

You can set only the token first, restart Codex, read updates to discover your chat ID, then run the helper again with `-AllowedChatIds`.

3. Install dependencies:

```powershell
cd <path-to-your-codex-plugin>\telegram-mcp
npm install
```

4. Add this to your Codex config, typically `<CODEX_HOME>\config.toml`:

```toml
[mcp_servers.telegram]
command = "node"
args = ["C:/Users/<you>/.codex/plugins/telegram-mcp/src/server.js"]
cwd = "C:/Users/<you>/.codex/plugins/telegram-mcp"
env_vars = [
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_ALLOWED_CHAT_IDS",
  "TELEGRAM_ALLOW_ANY_CHAT",
  "TELEGRAM_RUNTIME_DATA_DIR",
  "TELEGRAM_RUNTIME_WORKSPACE_ROOT",
  "TELEGRAM_RUNTIME_DEFAULT_PROJECT_ROOT",
  "TELEGRAM_RUNTIME_FULL_ACCESS",
]
startup_timeout_sec = 10
tool_timeout_sec = 30
```

5. Restart Codex.

## Run The Gateway

After setting `TELEGRAM_BOT_TOKEN` and `TELEGRAM_ALLOWED_CHAT_IDS`:

```powershell
cd <path-to-your-codex-plugin>\telegram-mcp
npm run doctor:gateway
npm run start:gateway
```

Or start it hidden in the background:

```powershell
.\scripts\start-gateway.ps1
```

Stop it with:

```powershell
.\scripts\stop-gateway.ps1
```

Keep that process running. Then talk to the bot in Telegram with plain text.

Useful Telegram commands:

- `/help`
- `/status`
- `/project`
- `/project use D:\projects\my-app`
- `/project create D:\projects\new-app`
- `/pause`
- `/resume`
- `/stop`
- `/approve`
- `/deny`
- `/reset`

## Codex Turn Processing

The runtime queue lives in `D:\codex_agent\telegram-runtime`. Codex processes turns by reading pending session messages and writing replies into outbox files.

Runbook:

- [TURN_PROCESSOR.md](TURN_PROCESSOR.md)

## Discover Your Chat ID

1. Message your bot in Telegram.
2. Ask Codex: `check Telegram updates`.
3. Copy the `chat.id` from the returned update.
4. Put it into `TELEGRAM_ALLOWED_CHAT_IDS`, restart Codex, then sends will be unlocked.

## Local Checks

```powershell
npm run doctor
npm run doctor:gateway
npm run test:mcp
```

`npm run test:mcp` only verifies that the MCP server starts and exposes tools. `npm run doctor` checks the real Telegram token if it is set.

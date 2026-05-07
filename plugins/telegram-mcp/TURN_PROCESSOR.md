# Telegram Turn Processor

This runtime lets Codex process Telegram turns without using the OpenAI API directly. It is the automation layer that turns the Telegram bot from a notification endpoint into an actual turn-based Codex session.

## Runtime

- Runtime root: `D:\codex_agent\telegram-runtime`
- Session folders: `D:\codex_agent\telegram-runtime\sessions\<chat_id>`
- Gateway writes incoming user turns to `inbox.jsonl`
- Codex writes assistant replies to `outbox.jsonl`
- Gateway delivers outbox replies back to Telegram

## Session CLI

Use the helper:

From the plugin directory:

```powershell
node .\scripts\session-cli.js <command>
```

Useful commands:

- `list-pending`
- `claim <chat_id>`
- `status <chat_id>`
- `set-project <chat_id> <path>`
- `create-project <chat_id> <path>`
- `request-confirmation <chat_id>` with stdin
- `write-response <chat_id>` with stdin
- `mark-processed <chat_id> <seq> [status]`
- `set-status <chat_id> <status> [note]`

## Turn-Based Processing Rules

1. Start with `list-pending`.
2. Pick the oldest non-paused session.
3. `claim <chat_id>` to read all pending turns.
4. Read `state.project_root` and treat that as the active project root for this chat.
5. Treat all pending user and control messages as the current batch of context.
6. New chats default to the configured default project root until the user switches projects.
7. Full filesystem access is enabled for this runtime unless the config says otherwise.
8. If you truly need a human confirmation for a risky or ambiguous action, use `request-confirmation <chat_id>`, then wait for a future `/approve` or `/deny` control turn from Telegram.
9. Before finishing, append at least one assistant reply to outbox.
10. After writing the reply, mark the highest processed inbox seq with `mark-processed`.

## Control Semantics

- `/stop` arrives as a control message in `inbox.jsonl` and sets `stop_requested=true`.
- In reliable turn-based mode, stop takes effect at the next control point, not mid-command.
- `/pause` and `/resume` are handled by the gateway at the session-state level.
- `/approve` and `/deny` arrive as control messages after a pending confirmation is resolved from Telegram.

## Writing A Reply

PowerShell example:

```powershell
@'
Done. I found the cause and made the change.
'@ | node .\scripts\session-cli.js write-response <chat_id>
```

Then:

```powershell
node .\scripts\session-cli.js mark-processed <chat_id> <seq> idle
```

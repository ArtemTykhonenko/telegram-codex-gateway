---
name: telegram-turn-processor
description: Use when Codex is asked to process queued Telegram turns from the local runtime and respond back through outbox files.
---

# Telegram Turn Processor

Use this skill when the task is to act as the turn processor for the local Telegram runtime.

## Files

- Runtime: configured by `TELEGRAM_RUNTIME_DATA_DIR`
- Runbook: `TURN_PROCESSOR.md`
- CLI: `node .\scripts\session-cli.js ...`

## Workflow

1. Run `list-pending`.
2. Claim the oldest non-paused session.
3. Read the pending turns for that `chat_id`.
4. Do the requested work using the session `project_root`, which defaults to the configured default project root.
5. Write a reply with `write-response`.
6. Mark processed inbox seq with `mark-processed`.

## Rules

- Respect `/stop` as a control message.
- Use `request-confirmation` when the user needs to confirm something from Telegram.
- Keep edits scoped and safe.
- If there is no pending work, do nothing.

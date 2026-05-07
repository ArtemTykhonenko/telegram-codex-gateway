#!/usr/bin/env node
import { getGatewayConfig } from "./runtime-config.js";
import { RuntimeStore } from "./runtime-store.js";
import {
  callTelegram,
  sendTelegramMessage,
  sendTyping,
  summarizeUpdate,
} from "./telegram.js";

function isAllowedChat(config, chatId) {
  return config.allowAnyChat || config.allowedChatIds.has(String(chatId));
}

function extractMessage(update) {
  return (
    update.message ??
    update.edited_message ??
    update.channel_post ??
    update.edited_channel_post ??
    null
  );
}

function sessionStatusText(state) {
  const pending = state.next_inbox_seq - 1 - state.last_processed_inbox_seq;
  return [
    `chat_id: ${state.chat_id}`,
    `status: ${state.status}`,
    `paused: ${state.paused}`,
    `stop_requested: ${state.stop_requested}`,
    `pending_turns: ${pending}`,
    `last_processed_inbox_seq: ${state.last_processed_inbox_seq}`,
    `last_delivered_outbox_seq: ${state.last_delivered_outbox_seq}`,
    `project_root: ${state.project_root}`,
    `full_access: ${state.full_access ?? "inherited"}`,
    state.preferred_language ? `preferred_language: ${state.preferred_language}` : null,
    state.assistant_persona ? `assistant_persona: ${state.assistant_persona}` : null,
    state.pending_confirmation ? `pending_confirmation_id: ${state.pending_confirmation.id}` : null,
    state.pending_confirmation ? `pending_confirmation_prompt: ${state.pending_confirmation.prompt}` : null,
    `updated_at: ${state.updated_at}`,
    state.active_note ? `note: ${state.active_note}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

async function handleCommand({ store, chatId, text }) {
  if (text === "/project") {
    const state = await store.getSessionState(chatId);
    return `Current project root: ${state.project_root}`;
  }

  if (text.startsWith("/project use ")) {
    const projectPath = text.slice("/project use ".length).trim();
    const state = await store.setProjectRoot(chatId, projectPath);
    return `Project root set to: ${state.project_root}`;
  }

  if (text.startsWith("/project create ")) {
    const projectPath = text.slice("/project create ".length).trim();
    const state = await store.createProject(chatId, projectPath);
    return `Project created and selected: ${state.project_root}`;
  }

  if (text === "/persona") {
    const state = await store.getSessionState(chatId);
    if (!state.assistant_persona && !state.preferred_language) {
      return "No saved assistant persona for this Telegram session yet.";
    }

    return [
      state.preferred_language ? `Language: ${state.preferred_language}` : null,
      state.assistant_persona ? `Persona: ${state.assistant_persona}` : null,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (text.startsWith("/persona set ")) {
    const persona = text.slice("/persona set ".length).trim();
    const state = await store.setAssistantProfile(chatId, { assistantPersona: persona });
    return `Saved assistant persona for this chat: ${state.assistant_persona}`;
  }

  if (text === "/persona clear") {
    await store.setAssistantProfile(chatId, {
      preferredLanguage: "",
      assistantPersona: "",
    });
    return "Cleared the saved assistant persona for this Telegram session.";
  }

  if (text === "/approve" || text.startsWith("/approve ")) {
    const detail = text === "/approve" ? "" : text.slice("/approve ".length).trim();
    const result = await store.resolveConfirmation(chatId, "approve", detail);
    return `Approved confirmation ${result.confirmation.id}. Codex will continue on the next turn.`;
  }

  if (text === "/deny" || text.startsWith("/deny ")) {
    const detail = text === "/deny" ? "" : text.slice("/deny ".length).trim();
    const result = await store.resolveConfirmation(chatId, "deny", detail);
    return `Denied confirmation ${result.confirmation.id}. Codex will pick that up on the next turn.`;
  }

  switch (text) {
    case "/help":
    case "/start":
      return [
        "Write in plain text as if you were talking to Codex.",
        "This runtime uses the local Codex session on the laptop, not a separate API bridge.",
        "Commands:",
        "/status - show session state",
        "/project - show current project root",
        "/project use <path> - switch to an existing project by relative or absolute path",
        "/project create <path> - create and switch to a new project by relative or absolute path",
        "/persona - show the saved assistant persona for this chat",
        "/persona set <text> - save how the assistant should talk in this chat",
        "/persona clear - clear the saved assistant persona",
        "/pause - pause the session",
        "/resume - resume the session",
        "/stop - request stop at the next control point",
        "/approve [id] [note] - confirm a pending risky action",
        "/deny [id] [note] - reject a pending risky action",
        "/reset - reset this Telegram session",
      ].join("\n");
    case "/status": {
      const state = await store.getSessionState(chatId);
      return sessionStatusText(state);
    }
    case "/pause":
      await store.updateSessionState(chatId, { paused: true, status: "paused" });
      return "Session paused. New messages will stay queued.";
    case "/resume": {
      const state = await store.updateSessionState(chatId, { paused: false, status: "queued" });
      return `Session resumed. Queue depth: ${state.next_inbox_seq - 1 - state.last_processed_inbox_seq}.`;
    }
    case "/stop":
      await store.appendInbox(chatId, {
        type: "control",
        text: "/stop",
        meta: { stop_requested: true },
      });
      await store.updateSessionState(chatId, {
        stop_requested: true,
        active_note: "Stop requested from Telegram.",
      });
      return "Stop requested. Codex will honor it at the next control point.";
    case "/reset":
      await store.resetSession(chatId);
      return "This Telegram session was reset.";
    default:
      return null;
  }
}

async function deliverOutbox(config, store, chatId) {
  const undelivered = await store.getUndeliveredOutbox(chatId);
  if (undelivered.length === 0) {
    return;
  }

  let deliveredSeq = null;
  for (const message of undelivered) {
    const sentMessages = await sendTelegramMessage({
      chatId,
      text: message.text,
      token: config.telegramToken,
    });
    if (sentMessages.length > 0) {
      deliveredSeq = message.seq;
    }
  }

  if (deliveredSeq !== null) {
    await store.markDelivered(chatId, deliveredSeq);
  }
}

async function processUpdate(config, store, update) {
  const message = extractMessage(update);
  if (!message?.chat?.id || !message.text) {
    return;
  }

  const chatId = String(message.chat.id);
  if (!isAllowedChat(config, chatId)) {
    return;
  }

  const text = message.text.trim();
  let commandReply = null;
  try {
    commandReply = await handleCommand({ store, chatId, text });
  } catch (error) {
    commandReply = `Command failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (commandReply) {
    await sendTelegramMessage({
      chatId,
      text: commandReply,
      replyToMessageId: message.message_id,
      token: config.telegramToken,
    });
    return;
  }

  await store.appendInbox(chatId, {
    type: "user",
    text,
    telegram: summarizeUpdate(update),
  });

  const state = await store.getSessionState(chatId);
  if (config.sendAck) {
    const ack = state.paused
      ? "Message queued. Session is currently paused."
      : "Message accepted. Forwarding to the local Codex session.";
    await sendTyping(chatId, config.telegramToken).catch(() => {});
    await sendTelegramMessage({
      chatId,
      text: ack,
      replyToMessageId: message.message_id,
      token: config.telegramToken,
    });
  }
}

async function main() {
  const config = getGatewayConfig();
  const store = new RuntimeStore(
    config.dataDir,
    config.workspaceRoot,
    config.defaultProjectRoot,
    config.fullAccess,
    config.allowedRoots,
  );
  await store.init();

  let runtime = await store.getRuntime();
  console.log(`telegram-gateway started; runtime dir ${config.dataDir}`);

  const deliveryLoop = async () => {
    while (true) {
      try {
        const sessions = await store.listSessions();
        for (const chatId of sessions) {
          await deliverOutbox(config, store, chatId);
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
      }

      await new Promise((resolve) => setTimeout(resolve, config.loopDelayMs));
    }
  };

  const updatesLoop = async () => {
    while (true) {
      try {
        const updates = await callTelegram(
          "getUpdates",
          {
            offset: runtime.telegram_offset,
            timeout: config.pollTimeoutSeconds,
            allowed_updates: ["message", "edited_message", "channel_post"],
          },
          { token: config.telegramToken, transport: "json" },
        );

        for (const update of updates) {
          runtime.telegram_offset = update.update_id + 1;
          await store.setRuntime(runtime);
          await processUpdate(config, store, update);
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
      }
    }
  };

  await Promise.all([deliveryLoop(), updatesLoop()]);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

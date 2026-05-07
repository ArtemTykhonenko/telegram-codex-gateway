#!/usr/bin/env node
import process from "node:process";
import { getBaseRuntimeConfig } from "../src/runtime-config.js";
import { RuntimeStore } from "../src/runtime-store.js";

async function readStdin() {
  if (process.stdin.isTTY) {
    return "";
  }
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
  });
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function main() {
  const config = getBaseRuntimeConfig();
  const store = new RuntimeStore(
    config.dataDir,
    config.workspaceRoot,
    config.defaultProjectRoot,
    config.fullAccess,
    config.allowedRoots,
  );
  await store.init();

  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    throw new Error("Usage: node scripts/session-cli.js <command> [...]");
  }

  switch (command) {
    case "list-pending":
      print(await store.listPendingSessions());
      return;
    case "status": {
      const [chatId] = args;
      if (!chatId) throw new Error("status requires chatId");
      const state = await store.getSessionState(chatId);
      const pending = await store.getPendingInbox(chatId);
      print({ state, pending_count: pending.length });
      return;
    }
    case "set-project": {
      const [chatId, projectPath] = args;
      if (!chatId || !projectPath) throw new Error("set-project requires chatId and projectPath");
      print(await store.setProjectRoot(chatId, projectPath));
      return;
    }
    case "create-project": {
      const [chatId, projectPath] = args;
      if (!chatId || !projectPath) throw new Error("create-project requires chatId and projectPath");
      print(await store.createProject(chatId, projectPath));
      return;
    }
    case "set-persona": {
      const [chatId, ...rest] = args;
      if (!chatId) throw new Error("set-persona requires chatId");
      const textArgIndex = rest.indexOf("--text");
      let persona = "";
      if (textArgIndex >= 0) {
        persona = rest.slice(textArgIndex + 1).join(" ").trim();
      } else {
        persona = (await readStdin()).trim();
      }
      const languageIndex = rest.indexOf("--language");
      const preferredLanguage =
        languageIndex >= 0 ? String(rest[languageIndex + 1] ?? "").trim() : undefined;
      print(
        await store.setAssistantProfile(chatId, {
          preferredLanguage,
          assistantPersona: persona,
        }),
      );
      return;
    }
    case "request-confirmation": {
      const [chatId, ...rest] = args;
      if (!chatId) throw new Error("request-confirmation requires chatId");
      const textArgIndex = rest.indexOf("--text");
      let text = "";
      if (textArgIndex >= 0) {
        text = rest.slice(textArgIndex + 1).join(" ").trim();
      } else {
        text = (await readStdin()).trim();
      }
      if (!text) throw new Error("request-confirmation requires text via --text or stdin");
      print(await store.requestConfirmation(chatId, text));
      return;
    }
    case "claim": {
      const [chatId] = args;
      if (!chatId) throw new Error("claim requires chatId");
      const state = await store.getSessionState(chatId);
      if (state.paused) {
        print({ skipped: true, reason: "paused", state });
        return;
      }
      const pending = await store.getPendingInbox(chatId);
      const updated = await store.updateSessionState(chatId, {
        status: "running",
      });
      print({ state: updated, pending });
      return;
    }
    case "write-response": {
      const [chatId, ...rest] = args;
      if (!chatId) throw new Error("write-response requires chatId");
      const textArgIndex = rest.indexOf("--text");
      let text = "";
      if (textArgIndex >= 0) {
        text = rest.slice(textArgIndex + 1).join(" ").trim();
      } else {
        text = (await readStdin()).trim();
      }
      if (!text) throw new Error("write-response requires text via --text or stdin");
      print(await store.appendOutbox(chatId, { text }));
      return;
    }
    case "mark-processed": {
      const [chatId, seqText, status = "idle"] = args;
      if (!chatId || !seqText) throw new Error("mark-processed requires chatId and seq");
      print(await store.markProcessed(chatId, Number.parseInt(seqText, 10), status));
      return;
    }
    case "set-status": {
      const [chatId, status, ...noteParts] = args;
      if (!chatId || !status) throw new Error("set-status requires chatId and status");
      print(await store.updateSessionState(chatId, { status, active_note: noteParts.join(" ") }));
      return;
    }
    case "pause": {
      const [chatId] = args;
      print(await store.updateSessionState(chatId, { paused: true, status: "paused" }));
      return;
    }
    case "resume": {
      const [chatId] = args;
      print(await store.updateSessionState(chatId, { paused: false, status: "queued" }));
      return;
    }
    case "reset": {
      const [chatId] = args;
      print(await store.resetSession(chatId));
      return;
    }
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function appendJsonl(filePath, value) {
  await ensureDir(path.dirname(filePath));
  await fs.appendFile(filePath, `${JSON.stringify(value)}\n`, "utf8");
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

async function readJsonl(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

function isInsideRoot(rootDir, targetDir) {
  const relative = path.relative(rootDir, targetDir);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function normalizePendingConfirmation(value) {
  if (!value || typeof value !== "object") {
    return null;
  }

  const prompt = String(value.prompt ?? "").trim();
  if (!prompt) {
    return null;
  }

  return {
    id: String(value.id ?? crypto.randomUUID()),
    prompt,
    requested_at: value.requested_at ?? new Date().toISOString(),
  };
}

function defaultSession(chatId, projectRoot, fullAccess) {
  const now = new Date().toISOString();
  return {
    chat_id: String(chatId),
    created_at: now,
    updated_at: now,
    status: "idle",
    paused: false,
    stop_requested: false,
    last_processed_inbox_seq: 0,
    next_inbox_seq: 1,
    next_outbox_seq: 1,
    last_delivered_outbox_seq: 0,
    active_note: "",
    project_root: projectRoot,
    full_access: fullAccess,
    pending_confirmation: null,
    preferred_language: "",
    assistant_persona: "",
  };
}

function normalizeSessionState(chatId, state, projectRoot, fullAccess) {
  const base = defaultSession(chatId, projectRoot, fullAccess);
  const merged = {
    ...base,
    ...(state ?? {}),
  };

  merged.chat_id = String(merged.chat_id ?? chatId);
  merged.project_root = merged.project_root
    ? path.resolve(String(merged.project_root))
    : projectRoot;
  merged.full_access = merged.full_access ?? fullAccess;
  merged.pending_confirmation = normalizePendingConfirmation(merged.pending_confirmation);
  merged.preferred_language = String(merged.preferred_language ?? "").trim();
  merged.assistant_persona = String(merged.assistant_persona ?? "").trim();

  return merged;
}

export class RuntimeStore {
  constructor(rootDir, workspaceRoot, defaultProjectRoot = workspaceRoot, fullAccess = true, allowedRoots = []) {
    this.rootDir = rootDir;
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.defaultProjectRoot = path.resolve(defaultProjectRoot);
    this.fullAccess = fullAccess;
    this.allowedRoots = [this.workspaceRoot, ...allowedRoots.map((item) => path.resolve(item))];
    this.sessionsDir = path.join(rootDir, "sessions");
    this.runtimePath = path.join(rootDir, "runtime.json");
  }

  async init() {
    await ensureDir(this.rootDir);
    await ensureDir(this.sessionsDir);
    await ensureDir(this.defaultProjectRoot);
  }

  async getRuntime() {
    return readJson(this.runtimePath, { telegram_offset: undefined });
  }

  async setRuntime(runtime) {
    await fs.writeFile(this.runtimePath, JSON.stringify(runtime, null, 2), "utf8");
  }

  sessionDir(chatId) {
    return path.join(this.sessionsDir, String(chatId));
  }

  statePath(chatId) {
    return path.join(this.sessionDir(chatId), "state.json");
  }

  inboxPath(chatId) {
    return path.join(this.sessionDir(chatId), "inbox.jsonl");
  }

  outboxPath(chatId) {
    return path.join(this.sessionDir(chatId), "outbox.jsonl");
  }

  transcriptPath(chatId) {
    return path.join(this.sessionDir(chatId), "transcript.jsonl");
  }

  async getSessionState(chatId) {
    const state = await readJson(this.statePath(chatId), null);
    return normalizeSessionState(chatId, state, this.defaultProjectRoot, this.fullAccess);
  }

  async saveSessionState(chatId, state) {
    const normalized = normalizeSessionState(chatId, state, this.defaultProjectRoot, this.fullAccess);
    normalized.updated_at = new Date().toISOString();
    await ensureDir(this.sessionDir(chatId));
    await fs.writeFile(this.statePath(chatId), JSON.stringify(normalized, null, 2), "utf8");
  }

  async updateSessionState(chatId, patch) {
    const state = await this.getSessionState(chatId);
    Object.assign(state, patch);
    await this.saveSessionState(chatId, state);
    return state;
  }

  async appendInbox(chatId, entry) {
    const state = await this.getSessionState(chatId);
    const message = {
      seq: state.next_inbox_seq,
      received_at: new Date().toISOString(),
      ...entry,
    };
    state.next_inbox_seq += 1;
    if (!state.paused && state.status === "idle") {
      state.status = "queued";
    }
    await this.saveSessionState(chatId, state);
    await appendJsonl(this.inboxPath(chatId), message);
    await appendJsonl(this.transcriptPath(chatId), { role: "user", ...message });
    return message;
  }

  async appendOutbox(chatId, entry) {
    const state = await this.getSessionState(chatId);
    const message = {
      seq: state.next_outbox_seq,
      created_at: new Date().toISOString(),
      ...entry,
    };
    state.next_outbox_seq += 1;
    await this.saveSessionState(chatId, state);
    await appendJsonl(this.outboxPath(chatId), message);
    await appendJsonl(this.transcriptPath(chatId), { role: "assistant", ...message });
    return message;
  }

  async readInbox(chatId) {
    return readJsonl(this.inboxPath(chatId));
  }

  async readOutbox(chatId) {
    return readJsonl(this.outboxPath(chatId));
  }

  async getPendingInbox(chatId) {
    const state = await this.getSessionState(chatId);
    const inbox = await this.readInbox(chatId);
    return inbox.filter((item) => item.seq > state.last_processed_inbox_seq);
  }

  async getUndeliveredOutbox(chatId) {
    const state = await this.getSessionState(chatId);
    const outbox = await this.readOutbox(chatId);
    return outbox.filter((item) => item.seq > state.last_delivered_outbox_seq);
  }

  async markDelivered(chatId, deliveredSeq) {
    const state = await this.getSessionState(chatId);
    state.last_delivered_outbox_seq = Math.max(state.last_delivered_outbox_seq, deliveredSeq);
    await this.saveSessionState(chatId, state);
    return state;
  }

  async markProcessed(chatId, inboxSeq, status = "idle") {
    const state = await this.getSessionState(chatId);
    state.last_processed_inbox_seq = Math.max(state.last_processed_inbox_seq, inboxSeq);
    state.stop_requested = false;
    state.status = state.paused ? "paused" : status;
    await this.saveSessionState(chatId, state);
    return state;
  }

  async resetSession(chatId) {
    const dir = this.sessionDir(chatId);
    await fs.rm(dir, { recursive: true, force: true });
    const state = defaultSession(chatId, this.defaultProjectRoot, this.fullAccess);
    await this.saveSessionState(chatId, state);
    return state;
  }

  resolveProjectPath(projectPath) {
    const candidate = path.isAbsolute(projectPath)
      ? path.resolve(projectPath)
      : path.resolve(this.workspaceRoot, projectPath);

    if (this.fullAccess) {
      return candidate;
    }

    const allowed = this.allowedRoots.some((root) => isInsideRoot(root, candidate));
    if (!allowed) {
      throw new Error(`Project path is outside allowed roots: ${projectPath}`);
    }
    return candidate;
  }

  async setProjectRoot(chatId, projectPath) {
    const resolved = this.resolveProjectPath(projectPath);
    const stats = await fs.stat(resolved).catch(() => null);
    if (!stats?.isDirectory()) {
      throw new Error(`Project directory does not exist: ${resolved}`);
    }
    return this.updateSessionState(chatId, { project_root: resolved });
  }

  async createProject(chatId, projectPath) {
    const resolved = this.resolveProjectPath(projectPath);
    await fs.mkdir(resolved, { recursive: true });
    return this.updateSessionState(chatId, { project_root: resolved });
  }

  async setAssistantProfile(chatId, { preferredLanguage, assistantPersona }) {
    const patch = {};

    if (preferredLanguage !== undefined) {
      patch.preferred_language = String(preferredLanguage ?? "").trim();
    }

    if (assistantPersona !== undefined) {
      patch.assistant_persona = String(assistantPersona ?? "").trim();
    }

    return this.updateSessionState(chatId, patch);
  }

  async requestConfirmation(chatId, prompt) {
    const trimmedPrompt = String(prompt ?? "").trim();
    if (!trimmedPrompt) {
      throw new Error("Confirmation prompt is required.");
    }

    const confirmation = {
      id: crypto.randomUUID(),
      prompt: trimmedPrompt,
      requested_at: new Date().toISOString(),
    };

    await this.updateSessionState(chatId, {
      pending_confirmation: confirmation,
      status: "waiting_confirmation",
      active_note: "Waiting for confirmation from Telegram.",
    });

    await this.appendOutbox(chatId, {
      text: [
        trimmedPrompt,
        "",
        `Reply with /approve ${confirmation.id} or /deny ${confirmation.id}`,
      ].join("\n"),
    });

    return confirmation;
  }

  async resolveConfirmation(chatId, decision, rawInput = "") {
    const state = await this.getSessionState(chatId);
    const pending = state.pending_confirmation;
    if (!pending) {
      throw new Error("There is no confirmation waiting for this session.");
    }

    const input = String(rawInput ?? "").trim();
    let confirmationId = pending.id;
    let note = "";

    if (input) {
      if (input === pending.id) {
        note = "";
      } else if (input.startsWith(`${pending.id} `)) {
        note = input.slice(pending.id.length).trim();
      } else {
        note = input;
      }
    }

    const normalizedDecision = decision === "deny" ? "deny" : "approve";
    const controlText = normalizedDecision === "deny" ? "/deny" : "/approve";

    const message = await this.appendInbox(chatId, {
      type: "control",
      text: controlText,
      meta: {
        confirmation_id: confirmationId,
        decision: normalizedDecision,
        note,
        prompt: pending.prompt,
      },
    });

    await this.updateSessionState(chatId, {
      pending_confirmation: null,
      status: state.paused ? "paused" : "queued",
      active_note:
        normalizedDecision === "deny"
          ? "Confirmation denied from Telegram."
          : "Confirmation approved from Telegram.",
    });

    return { message, confirmation: pending };
  }

  async listSessions() {
    try {
      const entries = await fs.readdir(this.sessionsDir, { withFileTypes: true });
      return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    } catch (error) {
      if (error?.code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  async listPendingSessions() {
    const chatIds = await this.listSessions();
    const pending = [];
    for (const chatId of chatIds) {
      const state = await this.getSessionState(chatId);
      const pendingCount = state.next_inbox_seq - 1 - state.last_processed_inbox_seq;
      if (pendingCount > 0 || state.stop_requested) {
        pending.push({
          chat_id: chatId,
          status: state.status,
          paused: state.paused,
          stop_requested: state.stop_requested,
          pending_count: pendingCount,
          last_processed_inbox_seq: state.last_processed_inbox_seq,
          next_inbox_seq: state.next_inbox_seq,
          updated_at: state.updated_at,
        });
      }
    }
    pending.sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at));
    return pending;
  }
}

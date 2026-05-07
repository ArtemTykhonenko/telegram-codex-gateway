import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

function clip(text, maxChars = 12000) {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars)}\n...[truncated ${text.length - maxChars} chars]`;
}

function rel(base, target) {
  return path.relative(base, target).replace(/\\/g, "/") || ".";
}

export class WorkspaceTools {
  constructor({ workspaceRoot, shellTimeoutMs, shellEnabled, writeEnabled }) {
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.shellTimeoutMs = shellTimeoutMs;
    this.shellEnabled = shellEnabled;
    this.writeEnabled = writeEnabled;
  }

  resolveInsideWorkspace(inputPath = ".") {
    const resolved = path.resolve(this.workspaceRoot, inputPath);
    const relative = path.relative(this.workspaceRoot, resolved);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`Path escapes workspace: ${inputPath}`);
    }
    return resolved;
  }

  async listFiles({ subpath = ".", maxResults = 500 }) {
    const cwd = this.resolveInsideWorkspace(subpath);
    const result = await this.runCommand({
      command: "rg --files",
      cwd: rel(this.workspaceRoot, cwd),
      timeout_ms: this.shellTimeoutMs,
      bypassShellDisabled: true,
    });
    const lines = result.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, maxResults);
    return {
      cwd: rel(this.workspaceRoot, cwd),
      files: lines,
      truncated: lines.length >= maxResults,
    };
  }

  async searchText({ query, subpath = ".", glob, maxResults = 200 }) {
    const cwd = this.resolveInsideWorkspace(subpath);
    const parts = ["rg", "--line-number", "--no-heading", "--color", "never"];
    if (glob) {
      parts.push("--glob", glob);
    }
    parts.push(query);
    const result = await this.runCommand({
      command: parts.join(" "),
      cwd: rel(this.workspaceRoot, cwd),
      timeout_ms: this.shellTimeoutMs,
      bypassShellDisabled: true,
      allowFailure: true,
    });
    const lines = result.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, maxResults);
    return {
      cwd: rel(this.workspaceRoot, cwd),
      matches: lines,
      stderr: result.stderr,
      exit_code: result.exit_code,
      truncated: lines.length >= maxResults,
    };
  }

  async readFile({ filePath, startLine = 1, lineCount = 250 }) {
    const resolved = this.resolveInsideWorkspace(filePath);
    const raw = await fs.readFile(resolved, "utf8");
    const lines = raw.split(/\r?\n/);
    const startIndex = Math.max(0, startLine - 1);
    const selected = lines.slice(startIndex, startIndex + lineCount);
    return {
      file: rel(this.workspaceRoot, resolved),
      start_line: startIndex + 1,
      end_line: startIndex + selected.length,
      content: selected
        .map((line, index) => `${startIndex + index + 1}: ${line}`)
        .join("\n"),
    };
  }

  async writeFile({ filePath, content }) {
    if (!this.writeEnabled) {
      throw new Error("Workspace writes are disabled.");
    }
    const resolved = this.resolveInsideWorkspace(filePath);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, content, "utf8");
    return {
      file: rel(this.workspaceRoot, resolved),
      bytes_written: Buffer.byteLength(content, "utf8"),
    };
  }

  async runCommand({
    command,
    cwd = ".",
    timeout_ms = this.shellTimeoutMs,
    bypassShellDisabled = false,
    allowFailure = false,
  }) {
    if (!this.shellEnabled && !bypassShellDisabled) {
      throw new Error("Shell access is disabled.");
    }

    const resolvedCwd = this.resolveInsideWorkspace(cwd);
    return new Promise((resolve, reject) => {
      const child = spawn("powershell", ["-NoProfile", "-Command", command], {
        cwd: resolvedCwd,
        env: process.env,
        windowsHide: true,
      });

      let stdout = "";
      let stderr = "";
      let killed = false;

      const timer = setTimeout(() => {
        killed = true;
        child.kill();
      }, timeout_ms);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        const result = {
          cwd: rel(this.workspaceRoot, resolvedCwd),
          command,
          exit_code: code ?? (killed ? -1 : 0),
          timed_out: killed,
          stdout: clip(stdout.trim()),
          stderr: clip(stderr.trim()),
        };

        if (!allowFailure && (killed || code !== 0)) {
          reject(new Error(JSON.stringify(result, null, 2)));
          return;
        }
        resolve(result);
      });
    });
  }

  getToolSpecs() {
    return [
      {
        type: "function",
        name: "workspace_list_files",
        description: "List files under the workspace or a subdirectory.",
        strict: true,
        parameters: {
          type: "object",
          properties: {
            subpath: { type: "string", description: "Relative path inside the workspace." },
            maxResults: { type: "integer", minimum: 1, maximum: 2000 },
          },
          additionalProperties: false,
        },
      },
      {
        type: "function",
        name: "workspace_search_text",
        description: "Search for text with ripgrep inside the workspace.",
        strict: true,
        parameters: {
          type: "object",
          properties: {
            query: { type: "string" },
            subpath: { type: "string" },
            glob: { type: "string" },
            maxResults: { type: "integer", minimum: 1, maximum: 500 },
          },
          required: ["query"],
          additionalProperties: false,
        },
      },
      {
        type: "function",
        name: "workspace_read_file",
        description: "Read a text file from the workspace with line numbers.",
        strict: true,
        parameters: {
          type: "object",
          properties: {
            filePath: { type: "string" },
            startLine: { type: "integer", minimum: 1 },
            lineCount: { type: "integer", minimum: 1, maximum: 1000 },
          },
          required: ["filePath"],
          additionalProperties: false,
        },
      },
      {
        type: "function",
        name: "workspace_write_file",
        description: "Write or replace a text file in the workspace.",
        strict: true,
        parameters: {
          type: "object",
          properties: {
            filePath: { type: "string" },
            content: { type: "string" },
          },
          required: ["filePath", "content"],
          additionalProperties: false,
        },
      },
      {
        type: "function",
        name: "workspace_run_command",
        description: "Run a PowerShell command inside the workspace.",
        strict: true,
        parameters: {
          type: "object",
          properties: {
            command: { type: "string" },
            cwd: { type: "string" },
            timeout_ms: { type: "integer", minimum: 1000, maximum: 120000 },
          },
          required: ["command"],
          additionalProperties: false,
        },
      },
      {
        type: "function",
        name: "workspace_get_capabilities",
        description: "Return workspace root and whether shell/writes are enabled.",
        strict: true,
        parameters: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
    ];
  }

  async executeTool(name, args) {
    switch (name) {
      case "workspace_list_files":
        return this.listFiles(args);
      case "workspace_search_text":
        return this.searchText(args);
      case "workspace_read_file":
        return this.readFile(args);
      case "workspace_write_file":
        return this.writeFile(args);
      case "workspace_run_command":
        return this.runCommand(args);
      case "workspace_get_capabilities":
        return {
          workspace_root: this.workspaceRoot,
          shell_enabled: this.shellEnabled,
          write_enabled: this.writeEnabled,
          shell_timeout_ms: this.shellTimeoutMs,
        };
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }
}

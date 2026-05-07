param(
  [Parameter(Mandatory = $false)]
  [string]$BotToken = "",

  [Parameter(Mandatory = $false)]
  [string]$AllowedChatIds = "",

  [Parameter(Mandatory = $false)]
  [bool]$AllowAnyChat = $false,

  [Parameter(Mandatory = $false)]
  [bool]$FullRuntimeAccess = $true,

  [Parameter(Mandatory = $false)]
  [string]$RuntimeDataDir = "D:\codex_agent\telegram-runtime",

  [Parameter(Mandatory = $false)]
  [string]$WorkspaceRoot = "D:\projects",

  [Parameter(Mandatory = $false)]
  [string]$DefaultProjectRoot = "D:\projects\telegram"
)

if ($BotToken.Trim()) {
  [Environment]::SetEnvironmentVariable("TELEGRAM_BOT_TOKEN", $BotToken.Trim(), "User")
}

if ($AllowedChatIds.Trim()) {
  [Environment]::SetEnvironmentVariable("TELEGRAM_ALLOWED_CHAT_IDS", $AllowedChatIds.Trim(), "User")
}

[Environment]::SetEnvironmentVariable(
  "TELEGRAM_ALLOW_ANY_CHAT",
  $(if ($AllowAnyChat) { "true" } else { "false" }),
  "User"
)

[Environment]::SetEnvironmentVariable(
  "TELEGRAM_RUNTIME_FULL_ACCESS",
  $(if ($FullRuntimeAccess) { "true" } else { "false" }),
  "User"
)

[Environment]::SetEnvironmentVariable("TELEGRAM_RUNTIME_DATA_DIR", $RuntimeDataDir.Trim(), "User")
[Environment]::SetEnvironmentVariable("TELEGRAM_RUNTIME_WORKSPACE_ROOT", $WorkspaceRoot.Trim(), "User")
[Environment]::SetEnvironmentVariable(
  "TELEGRAM_RUNTIME_DEFAULT_PROJECT_ROOT",
  $DefaultProjectRoot.Trim(),
  "User"
)

Write-Output "Telegram MCP environment variables were updated for the current Windows user profile."
Write-Output "Restart Codex so it inherits the new environment."

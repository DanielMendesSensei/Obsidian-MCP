import { App, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";

export const DEFAULT_BRIDGE_PORT = 27124;
export const DEFAULT_BRIDGE_TOKEN_SECRET_ID = "vault-local-bridge-token";
export const LEGACY_BRIDGE_TOKEN_SECRET_IDS = ["multify-obsidian-bridge-token"];
export const DEFAULT_BRIDGE_LISTEN_HOST = "127.0.0.1";

export type ObsidianLocalBridgeSettings = {
  allowedRoots: string[];
  allowedClientCidrs: string[];
  fallbackBridgeToken: string | null;
  lastStartupError: string | null;
  listenHost: string;
  port: number;
  tokenStorageBackend: "plugin-data" | "secret-storage" | "unknown";
  tokenSecretId: string;
};

export const DEFAULT_SETTINGS: ObsidianLocalBridgeSettings = {
  allowedRoots: [],
  allowedClientCidrs: [],
  fallbackBridgeToken: null,
  lastStartupError: null,
  listenHost: DEFAULT_BRIDGE_LISTEN_HOST,
  port: DEFAULT_BRIDGE_PORT,
  tokenStorageBackend: "unknown",
  tokenSecretId: DEFAULT_BRIDGE_TOKEN_SECRET_ID,
};

export interface BridgeSettingsController {
  getBridgeBaseUrl(): string;
  getBridgeStatusDescription(): string;
  getStartupErrorDescription(): string;
  getBridgeToken(): Promise<string>;
  getTokenStorageDescription(): string;
  regenerateBridgeToken(): Promise<string>;
  restartBridge(): Promise<void>;
  saveSettings(): Promise<void>;
  settings: ObsidianLocalBridgeSettings;
}

function parseAllowedRoots(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseMultilineList(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export class ObsidianLocalBridgeSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin & BridgeSettingsController) {
    super(app, plugin);
    this.controller = plugin;
  }

  private readonly controller: BridgeSettingsController;

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Vault Local Bridge" });
    containerEl.createEl("p", {
      text:
        "This authenticated localhost bridge lets MCP servers and other local tools read and update notes without storing your vault path in git.",
    });

    new Setting(containerEl)
      .setName("Bridge URL")
      .setDesc(this.controller.getBridgeBaseUrl());

    new Setting(containerEl)
      .setName("Bridge status")
      .setDesc(this.controller.getBridgeStatusDescription())
      .addButton((button) => {
        button.setButtonText("Retry bridge");
        button.onClick(async () => {
          await this.controller.restartBridge();
          this.display();
          new Notice(this.controller.getBridgeStatusDescription());
        });
      });

    new Setting(containerEl)
      .setName("Startup diagnostics")
      .setDesc(this.controller.getStartupErrorDescription());

    new Setting(containerEl)
      .setName("Listen host")
      .setDesc(
        "Default is 127.0.0.1. For WSL, use the Windows host IP seen by WSL, such as the nameserver from /etc/resolv.conf.",
      )
      .addText((text) => {
        text.setPlaceholder(DEFAULT_BRIDGE_LISTEN_HOST);
        text.setValue(this.controller.settings.listenHost);
        text.onChange(async (value) => {
          const normalized = value.trim();
          if (!normalized || normalized === this.controller.settings.listenHost) {
            return;
          }

          this.controller.settings.listenHost = normalized;
          await this.controller.saveSettings();
          await this.controller.restartBridge();
          this.display();
          new Notice(`Local bridge restarted on host ${normalized}.`);
        });
      });

    new Setting(containerEl)
      .setName("Port")
      .setDesc("Changing the port restarts the local bridge on 127.0.0.1.")
      .addText((text) => {
        text.setPlaceholder(String(DEFAULT_BRIDGE_PORT));
        text.setValue(String(this.controller.settings.port));
        text.onChange(async (value) => {
          const parsed = Number.parseInt(value, 10);
          if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
            return;
          }

          if (parsed === this.controller.settings.port) {
            return;
          }

          this.controller.settings.port = parsed;
          await this.controller.saveSettings();
          await this.controller.restartBridge();
          this.display();
          new Notice(`Local bridge restarted on port ${parsed}.`);
        });
      });

    new Setting(containerEl)
      .setName("Allowed roots")
      .setDesc("Optional vault-relative folders, one per line. Leave empty to expose the entire vault.")
      .addTextArea((text) => {
        text.setPlaceholder("00 Home\n01 Product-Engineering");
        text.setValue(this.controller.settings.allowedRoots.join("\n"));
        text.inputEl.rows = 4;
        text.onChange(async (value) => {
          this.controller.settings.allowedRoots = parseAllowedRoots(value);
          await this.controller.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Allowed client CIDRs")
      .setDesc(
        "Optional client IPs or CIDRs that may call the bridge in addition to loopback. Needed when Codex runs inside WSL.",
      )
      .addTextArea((text) => {
        text.setPlaceholder("10.255.255.0/24");
        text.setValue(this.controller.settings.allowedClientCidrs.join("\n"));
        text.inputEl.rows = 3;
        text.onChange(async (value) => {
          this.controller.settings.allowedClientCidrs = parseMultilineList(value);
          await this.controller.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Bridge token")
      .setDesc(
        `Storage backend: ${this.controller.getTokenStorageDescription()}. Copy it only into your local MCP configuration.`,
      )
      .addButton((button) => {
        button.setButtonText("Copy token");
        button.onClick(async () => {
          await navigator.clipboard.writeText(await this.controller.getBridgeToken());
          new Notice("Local bridge token copied.");
        });
      })
      .addButton((button) => {
        button.setButtonText("Copy MCP env");
        button.onClick(async () => {
          const snippet = [
            `OBSIDIAN_BRIDGE_BASE_URL=${this.controller.getBridgeBaseUrl()}`,
            `OBSIDIAN_BRIDGE_TOKEN=${await this.controller.getBridgeToken()}`,
          ].join("\n");
          await navigator.clipboard.writeText(snippet);
          new Notice("Local MCP environment snippet copied.");
        });
      })
      .addButton((button) => {
        button.setButtonText("Regenerate token");
        button.onClick(async () => {
          await this.controller.regenerateBridgeToken();
          this.display();
          new Notice("Local bridge token regenerated.");
        });
      });
  }
}

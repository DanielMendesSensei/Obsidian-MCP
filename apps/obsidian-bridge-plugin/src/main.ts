import { Notice, Plugin } from "obsidian";

import { LocalBridgeServer } from "./http/local-bridge-server";
import { BridgeService } from "./lib/bridge-service";
import { ObsidianNoteRepository } from "./lib/note-repository";
import { createSecureToken } from "./lib/runtime-compat";
import { appendStartupDiagnostic } from "./lib/startup-diagnostics";
import {
  DEFAULT_SETTINGS,
  LEGACY_BRIDGE_TOKEN_SECRET_IDS,
  ObsidianLocalBridgeSettingTab,
  type ObsidianLocalBridgeSettings,
} from "./settings";

type SecretStorageLike = {
  getSecret(key: string): string | null;
  setSecret(key: string, value: string): void;
};

appendStartupDiagnostic("module-evaluated");

export default class ObsidianLocalBridgePlugin extends Plugin {
  settings: ObsidianLocalBridgeSettings = { ...DEFAULT_SETTINGS };

  private bridgeServer: LocalBridgeServer | null = null;
  private bridgeService: BridgeService | null = null;
  private lastBridgeError: string | null = null;
  private bridgeToken = "";

  async onload(): Promise<void> {
    appendStartupDiagnostic("onload-enter");
    await this.loadSettings();
    appendStartupDiagnostic("load-settings-complete");
    this.addSettingTab(new ObsidianLocalBridgeSettingTab(this.app, this));
    appendStartupDiagnostic("setting-tab-registered");
    this.registerCommands();
    appendStartupDiagnostic("commands-registered");

    try {
      await this.bootstrapPlugin();
      appendStartupDiagnostic("bootstrap-complete");
    } catch (error) {
      appendStartupDiagnostic("bootstrap-failed", error);
      await this.recordStartupError(error);
    }
  }

  onunload(): void {
    void this.bridgeServer?.stop();
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<ObsidianLocalBridgeSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
      allowedClientCidrs: Array.isArray(loaded?.allowedClientCidrs)
        ? loaded?.allowedClientCidrs.filter((value): value is string => typeof value === "string")
        : DEFAULT_SETTINGS.allowedClientCidrs,
      allowedRoots: Array.isArray(loaded?.allowedRoots)
        ? loaded?.allowedRoots.filter((value): value is string => typeof value === "string")
        : DEFAULT_SETTINGS.allowedRoots,
      fallbackBridgeToken:
        typeof loaded?.fallbackBridgeToken === "string" && loaded.fallbackBridgeToken
          ? loaded.fallbackBridgeToken
          : DEFAULT_SETTINGS.fallbackBridgeToken,
      lastStartupError:
        typeof loaded?.lastStartupError === "string" && loaded.lastStartupError
          ? loaded.lastStartupError
          : DEFAULT_SETTINGS.lastStartupError,
      listenHost:
        typeof loaded?.listenHost === "string" && loaded.listenHost.trim()
          ? loaded.listenHost.trim()
          : DEFAULT_SETTINGS.listenHost,
      tokenStorageBackend:
        loaded?.tokenStorageBackend === "plugin-data" || loaded?.tokenStorageBackend === "secret-storage"
          ? loaded.tokenStorageBackend
          : DEFAULT_SETTINGS.tokenStorageBackend,
      tokenSecretId:
        typeof loaded?.tokenSecretId === "string" && loaded.tokenSecretId.trim()
          ? loaded.tokenSecretId.trim()
          : DEFAULT_SETTINGS.tokenSecretId,
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  getBridgeBaseUrl(): string {
    return this.bridgeServer?.getBaseUrl() ?? `http://${this.settings.listenHost}:${this.settings.port}`;
  }

  getBridgeStatusDescription(): string {
    if (this.settings.lastStartupError) {
      return `Startup failed: ${this.settings.lastStartupError}`;
    }

    if (this.lastBridgeError) {
      return `Bridge unavailable: ${this.lastBridgeError}`;
    }

    if (this.bridgeServer) {
      return `Bridge running on ${this.getBridgeBaseUrl()}`;
    }

    return "Bridge is not running.";
  }

  getStartupErrorDescription(): string {
    return this.settings.lastStartupError ?? "No startup error recorded.";
  }

  getTokenStorageDescription(): string {
    if (this.settings.tokenStorageBackend === "secret-storage") {
      return "Obsidian SecretStorage";
    }

    if (this.settings.tokenStorageBackend === "plugin-data") {
      return "Plugin data fallback";
    }

    return "Not initialized yet";
  }

  async getBridgeToken(): Promise<string> {
    if (!this.bridgeToken) {
      this.bridgeToken = await this.ensureBridgeToken();
    }
    return this.bridgeToken;
  }

  async regenerateBridgeToken(): Promise<string> {
    const nextToken = this.generateBridgeToken();
    await this.storeBridgeToken(nextToken);
    await this.restartBridge();
    return nextToken;
  }

  async restartBridge(): Promise<void> {
    try {
      await this.bootstrapPlugin();
    } catch (error) {
      await this.recordStartupError(error);
    }
  }

  private async startBridge(): Promise<void> {
    if (!this.bridgeService) {
      return;
    }

    this.bridgeServer = new LocalBridgeServer(this.bridgeService, () => ({
      allowedClientCidrs: this.settings.allowedClientCidrs,
      host: this.settings.listenHost,
      port: this.settings.port,
      token: this.bridgeToken,
    }));

    try {
      await this.bridgeServer.start();
      this.lastBridgeError = null;
      appendStartupDiagnostic(`bridge-started:${this.getBridgeBaseUrl()}`);
      new Notice(`Vault Local Bridge listening on ${this.getBridgeBaseUrl()}`);
    } catch (error) {
      this.lastBridgeError = error instanceof Error ? error.message : "Unknown bridge startup failure";
      this.bridgeServer = null;
      appendStartupDiagnostic("bridge-start-failed", error);
      new Notice(`Vault Local Bridge enabled, but the local bridge failed: ${this.lastBridgeError}`);
    }
  }

  private async bootstrapPlugin(): Promise<void> {
    appendStartupDiagnostic("bootstrap-enter");
    await this.clearStartupError();
    if (this.bridgeServer) {
      await this.bridgeServer.stop();
      this.bridgeServer = null;
    }

    this.bridgeToken = await this.ensureBridgeToken();
    appendStartupDiagnostic(`token-ready:${this.settings.tokenStorageBackend}`);
    this.bridgeService = new BridgeService(new ObsidianNoteRepository(this.app.vault), () => ({
      allowedRoots: this.settings.allowedRoots,
    }));
    appendStartupDiagnostic("bridge-service-ready");
    await this.startBridge();
  }

  private async ensureBridgeToken(): Promise<string> {
    const secretStorage = this.getSecretStorage();
    if (secretStorage) {
      try {
        const candidateSecretIds = [
          this.settings.tokenSecretId,
          ...LEGACY_BRIDGE_TOKEN_SECRET_IDS.filter((value) => value !== this.settings.tokenSecretId),
        ];

        for (const secretId of candidateSecretIds) {
          const existing = secretStorage.getSecret(secretId);
          if (!existing) {
            continue;
          }

          if (secretId !== this.settings.tokenSecretId) {
            secretStorage.setSecret(this.settings.tokenSecretId, existing);
          }

          if (this.settings.fallbackBridgeToken) {
            this.settings.fallbackBridgeToken = null;
            this.settings.tokenStorageBackend = "secret-storage";
            await this.saveSettings();
          } else if (this.settings.tokenStorageBackend !== "secret-storage") {
            this.settings.tokenStorageBackend = "secret-storage";
            await this.saveSettings();
          }
          return existing;
        }

        const token = this.settings.fallbackBridgeToken || this.generateBridgeToken();
        secretStorage.setSecret(this.settings.tokenSecretId, token);
        this.settings.fallbackBridgeToken = null;
        this.settings.tokenStorageBackend = "secret-storage";
        await this.saveSettings();
        return token;
      } catch (error) {
        appendStartupDiagnostic("secret-storage-read-failed", error);
        console.warn("Vault Local Bridge could not use SecretStorage. Falling back to plugin data.", error);
      }
    }

    if (this.settings.fallbackBridgeToken) {
      if (this.settings.tokenStorageBackend !== "plugin-data") {
        this.settings.tokenStorageBackend = "plugin-data";
        await this.saveSettings();
      }
      return this.settings.fallbackBridgeToken;
    }

    const token = this.generateBridgeToken();
    this.settings.fallbackBridgeToken = token;
    this.settings.tokenStorageBackend = "plugin-data";
    await this.saveSettings();
    return token;
  }

  private generateBridgeToken(): string {
    return createSecureToken(32);
  }

  private registerCommands(): void {
    this.addCommand({
      id: "copy-bridge-token",
      name: "Copy bridge token",
      callback: async () => {
        await navigator.clipboard.writeText(await this.getBridgeToken());
        new Notice("Local bridge token copied.");
      },
    });
    this.addCommand({
      id: "copy-mcp-env-snippet",
      name: "Copy MCP env snippet",
      callback: async () => {
        const snippet = [
          `OBSIDIAN_BRIDGE_BASE_URL=${this.getBridgeBaseUrl()}`,
          `OBSIDIAN_BRIDGE_TOKEN=${await this.getBridgeToken()}`,
        ].join("\n");
        await navigator.clipboard.writeText(snippet);
        new Notice("Local MCP env snippet copied.");
      },
    });
  }

  private getSecretStorage(): SecretStorageLike | null {
    const candidate = (this.app as unknown as { secretStorage?: SecretStorageLike }).secretStorage;
    if (!candidate || typeof candidate.getSecret !== "function" || typeof candidate.setSecret !== "function") {
      return null;
    }
    return candidate;
  }

  private async storeBridgeToken(token: string): Promise<void> {
    const secretStorage = this.getSecretStorage();
    if (secretStorage) {
      try {
        secretStorage.setSecret(this.settings.tokenSecretId, token);
        this.bridgeToken = token;
        this.settings.fallbackBridgeToken = null;
        this.settings.tokenStorageBackend = "secret-storage";
        await this.saveSettings();
        return;
      } catch (error) {
        appendStartupDiagnostic("secret-storage-write-failed", error);
        console.warn("Vault Local Bridge could not persist the token in SecretStorage.", error);
      }
    }

    this.bridgeToken = token;
    this.settings.fallbackBridgeToken = token;
    this.settings.tokenStorageBackend = "plugin-data";
    await this.saveSettings();
  }

  private async clearStartupError(): Promise<void> {
    if (!this.settings.lastStartupError) {
      return;
    }

    this.settings.lastStartupError = null;
    await this.saveSettings();
  }

  private async recordStartupError(error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : "Unknown startup failure";
    appendStartupDiagnostic("record-startup-error", error);
    this.settings.lastStartupError = message;
    this.lastBridgeError = message;
    this.bridgeServer = null;
    await this.saveSettings();
    console.error("Vault Local Bridge startup failed", error);
    new Notice(`Vault Local Bridge failed to start: ${message}`);
  }
}

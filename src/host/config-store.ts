import { CREDENTIAL_RECORD_KEY, DEFAULT_CONFIG } from '../shared/defaults.ts'
import type { AzureCredentialStatus, LanguageLearningConfig } from '../shared/types.ts'
import { normalizeConfigPatch } from '../shared/validation.ts'

export interface CredentialApiKeyRecord {
  readonly kind: 'api-key'
  readonly key?: string
  readonly env?: Readonly<Record<string, string>>
}

export interface CredentialRecordInfoLike {
  readonly configured?: boolean
  readonly kind?: string
  readonly masked?: string
  readonly writable?: boolean
}

export interface CredentialsServiceLike {
  readRecord(key: string): Promise<CredentialApiKeyRecord | { kind: string; key?: string } | undefined>
  describeRecord(key: string): Promise<CredentialRecordInfoLike>
  modifyRecord(
    key: string,
    mutate: (current: CredentialApiKeyRecord | undefined) => Promise<CredentialApiKeyRecord | undefined>,
  ): Promise<CredentialApiKeyRecord | undefined>
  deleteRecord(key: string): Promise<void>
}

export interface ConfigEditorLike {
  edit(
    entry: unknown,
    updater: (current: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<unknown>
}

export interface HostConfigStoreDeps {
  getConfig(): LanguageLearningConfig
  setLocalFallback?(next: LanguageLearningConfig): void
  getEntry(): unknown
  getConfigEditor(): ConfigEditorLike | undefined
  getCredentials(): CredentialsServiceLike | undefined
}

export class HostConfigStore {
  private readonly deps: HostConfigStoreDeps

  constructor(deps: HostConfigStoreDeps) {
    this.deps = deps
  }

  currentConfig(): LanguageLearningConfig {
    const raw = this.deps.getConfig()
    const merged = normalizeConfigPatch(raw as unknown as Record<string, unknown>, DEFAULT_CONFIG)
    return merged.ok ? merged.value : { ...DEFAULT_CONFIG }
  }

  isConfigWritable(): boolean {
    return this.deps.getEntry() !== undefined && this.deps.getConfigEditor() !== undefined
  }

  async updateConfig(
    patch: Record<string, unknown>,
  ): Promise<{ ok: true; config: LanguageLearningConfig } | { ok: false; code: string; message: string }> {
    const current = this.currentConfig()
    const validated = normalizeConfigPatch(patch, current)
    if (!validated.ok) {
      return { ok: false, code: 'invalid_config', message: validated.error }
    }
    const entry = this.deps.getEntry()
    const editor = this.deps.getConfigEditor()
    if (entry === undefined || editor === undefined) {
      return {
        ok: false,
        code: 'config_readonly',
        message: 'Configuration cannot be persisted in this profile (configEditor unavailable).',
      }
    }
    try {
      await editor.edit(entry, prev => ({ ...prev, ...validated.value }))
      this.deps.setLocalFallback?.(validated.value)
      return { ok: true, config: validated.value }
    } catch (error) {
      return {
        ok: false,
        code: 'config_save_failed',
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  async getCredentialStatus(): Promise<AzureCredentialStatus> {
    const credentials = this.deps.getCredentials()
    if (!credentials) {
      return { configured: false, writable: false }
    }
    try {
      const info = await credentials.describeRecord(CREDENTIAL_RECORD_KEY)
      return {
        configured: Boolean(info.configured),
        writable: info.writable ?? true,
        ...(info.masked ? { masked: info.masked } : {}),
        ...(info.configured ? { source: 'credentials' } : {}),
      }
    } catch {
      return { configured: false, writable: false }
    }
  }

  async readAzureKey(): Promise<string | undefined> {
    const credentials = this.deps.getCredentials()
    if (!credentials) return undefined
    const record = await credentials.readRecord(CREDENTIAL_RECORD_KEY)
    if (!record || record.kind !== 'api-key') return undefined
    const key = typeof record.key === 'string' ? record.key.trim() : ''
    return key.length > 0 ? key : undefined
  }

  async saveAzureKey(
    rawKey: string,
  ): Promise<{ ok: true; status: AzureCredentialStatus } | { ok: false; code: string; message: string }> {
    const credentials = this.deps.getCredentials()
    if (!credentials) {
      return {
        ok: false,
        code: 'credentials_unavailable',
        message: 'DSH credentials service is unavailable.',
      }
    }
    const key = rawKey.trim()
    if (key.length === 0) {
      return {
        ok: false,
        code: 'invalid_key',
        message: 'Azure Speech key cannot be empty. Use delete to clear it.',
      }
    }
    await credentials.modifyRecord(CREDENTIAL_RECORD_KEY, async () => ({
      kind: 'api-key',
      key,
    }))
    return { ok: true, status: await this.getCredentialStatus() }
  }

  async clearAzureKey(): Promise<{ ok: true; status: AzureCredentialStatus } | { ok: false; code: string; message: string }> {
    const credentials = this.deps.getCredentials()
    if (!credentials) {
      return {
        ok: false,
        code: 'credentials_unavailable',
        message: 'DSH credentials service is unavailable.',
      }
    }
    await credentials.deleteRecord(CREDENTIAL_RECORD_KEY)
    return { ok: true, status: await this.getCredentialStatus() }
  }
}

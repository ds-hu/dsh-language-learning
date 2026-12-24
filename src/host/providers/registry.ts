import type { LanguageLearningConfig, ProviderStatus, SpeechProviderId } from '../../shared/types.ts'
import { AzureSpeechError, type AzureSpeechRunner } from '../azure-speech.ts'
import { createOpenPronounceAdapter } from './openpronounce.ts'
import { createPronunciadaAdapter } from './pronunciada.ts'
import { SpeechProviderError, type SpeechProviderAdapter } from './types.ts'

export interface ProviderRegistryDeps {
  azure: AzureSpeechRunner
  readAzureKey: () => Promise<string | undefined>
  fetchImpl?: typeof fetch
}

export function createAzureAdapter(
  cfg: LanguageLearningConfig,
  deps: ProviderRegistryDeps,
): SpeechProviderAdapter {
  const wrapErr = (error: unknown): never => {
    if (error instanceof AzureSpeechError) {
      throw new SpeechProviderError(error.code, error.message, error.status)
    }
    throw error
  }

  const requireKey = async (): Promise<string> => {
    const key = await deps.readAzureKey()
    if (!key) {
      throw new SpeechProviderError(
        'azure_key_missing',
        'Azure Speech subscription key is not configured. Open Settings → Language learning to add it.',
        400,
      )
    }
    return key
  }

  return {
    id: 'azure',

    async assess(params) {
      const key = await requireKey()
      try {
        const res = await deps.azure.assess({
          wavBytes: params.wavBytes,
          referenceText: params.referenceText,
          language: params.language,
          enableProsody: params.enableProsody,
          phonemeAlphabet: params.phonemeAlphabet,
          subscriptionKey: key,
          region: cfg.azureRegion,
          endpoint: cfg.azureEndpoint,
          signal: params.signal,
        })
        return { ...res, provider: 'azure' }
      } catch (error) {
        return wrapErr(error)
      }
    },

    async transcribe(params) {
      const key = await requireKey()
      try {
        return await deps.azure.transcribe({
          wavBytes: params.wavBytes,
          language: params.language,
          subscriptionKey: key,
          region: cfg.azureRegion,
          endpoint: cfg.azureEndpoint,
          signal: params.signal,
        })
      } catch (error) {
        return wrapErr(error)
      }
    },

    async synthesize(params) {
      const key = await requireKey()
      try {
        const audio = await deps.azure.synthesize({
          text: params.text,
          voice: params.voice,
          language: params.language,
          rate: params.rate,
          subscriptionKey: key,
          region: cfg.azureRegion,
          endpoint: cfg.azureEndpoint,
          signal: params.signal,
        })
        return { audio, contentType: 'audio/mpeg' }
      } catch (error) {
        return wrapErr(error)
      }
    },

    async testConnection(signal) {
      const key = await requireKey()
      try {
        const res = await deps.azure.testConnection({
          subscriptionKey: key,
          region: cfg.azureRegion,
          endpoint: cfg.azureEndpoint,
          signal,
        })
        return { ok: true, latencyMs: res.latencyMs }
      } catch (error) {
        return wrapErr(error)
      }
    },
  }
}

export function createAdapterById(
  id: SpeechProviderId,
  cfg: LanguageLearningConfig,
  deps: ProviderRegistryDeps,
): SpeechProviderAdapter {
  if (id === 'azure') {
    return createAzureAdapter(cfg, deps)
  }
  if (id === 'openpronounce') {
    return createOpenPronounceAdapter({
      id: 'openpronounce',
      baseUrl: cfg.openPronounceUrl,
      transport: cfg.openPronounceTransport,
      cliPath: cfg.openPronounceCliPath,
      fetchImpl: deps.fetchImpl,
    })
  }
  if (id === 'openpronounce-distilled') {
    return createOpenPronounceAdapter({
      id: 'openpronounce-distilled',
      baseUrl: cfg.openPronounceDistilledUrl,
      transport: cfg.openPronounceDistilledTransport,
      cliPath: cfg.openPronounceCliPath,
      distilledModel: cfg.openPronounceDistilledModel,
      fetchImpl: deps.fetchImpl,
    })
  }
  return createPronunciadaAdapter({
    baseUrl: cfg.pronunciadaUrl,
    transport: cfg.pronunciadaTransport,
    cliPath: cfg.pronunciadaCliPath,
    strictness: cfg.pronunciadaStrictness,
    fetchImpl: deps.fetchImpl,
  })
}

export function resolveSttProviderId(
  cfg: LanguageLearningConfig,
  azureConfigured: boolean,
): SpeechProviderId | null {
  if (cfg.speechProvider !== 'pronunciada') {
    if (cfg.speechProvider === 'azure' && !azureConfigured) return null
    return cfg.speechProvider
  }
  if (cfg.sttFallback === 'azure') return azureConfigured ? 'azure' : null
  if (cfg.sttFallback === 'openpronounce' || cfg.sttFallback === 'openpronounce-distilled') {
    return cfg.sttFallback
  }
  return null
}

export function resolveTtsProviderId(
  cfg: LanguageLearningConfig,
  azureConfigured: boolean,
): 'azure' | 'openpronounce' | 'openpronounce-distilled' | 'browser' {
  if (!cfg.ttsEnabled || cfg.ttsProvider === 'browser') return 'browser'
  if (cfg.ttsProvider === 'azure') return azureConfigured ? 'azure' : 'browser'
  if (cfg.ttsProvider === 'openpronounce' || cfg.ttsProvider === 'openpronounce-distilled') {
    return cfg.ttsProvider
  }
  // auto mode
  if (cfg.speechProvider === 'openpronounce' || cfg.speechProvider === 'openpronounce-distilled') {
    return cfg.speechProvider
  }
  if (azureConfigured) return 'azure'
  return 'browser'
}

export function computeProviderStatus(
  cfg: LanguageLearningConfig,
  azureConfigured: boolean,
): ProviderStatus {
  const active = cfg.speechProvider
  const sttProvider = resolveSttProviderId(cfg, azureConfigured)
  const ttsProvider = resolveTtsProviderId(cfg, azureConfigured)
  const supportsFreeSpeech = active !== 'pronunciada'

  if (active === 'azure') {
    return {
      activeProvider: active,
      supportsFreeSpeech: true,
      assessReady: azureConfigured,
      sttReady: azureConfigured,
      sttProvider,
      ttsProvider,
      ...(azureConfigured ? {} : { reason: 'azure_key_missing' }),
    }
  }

  if (active === 'pronunciada') {
    return {
      activeProvider: active,
      supportsFreeSpeech: false,
      assessReady: true,
      sttReady: sttProvider !== null,
      sttProvider,
      ttsProvider,
      ...(sttProvider ? {} : { reason: 'stt_fallback_missing' }),
    }
  }

  return {
    activeProvider: active,
    supportsFreeSpeech: true,
    assessReady: true,
    sttReady: true,
    sttProvider,
    ttsProvider,
  }
}

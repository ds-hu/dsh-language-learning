import z from '@deepseek-ai/schemastery'
import { DEFAULT_CONFIG } from '../shared/defaults.ts'
import type { LanguageLearningConfig } from '../shared/types.ts'
import { createAzureSpeechRunner } from './azure-speech.ts'
import { HostConfigStore, type ConfigEditorLike, type CredentialsServiceLike } from './config-store.ts'
import { createRoutes, type ConnectionFetchRouteLike } from './http-routes.ts'
import type { LlmServiceLike } from './polish-loop.ts'

export const inject = ['connection', 'llm', 'credentials']

export const Config = z.object({
  azureRegion: z.string().default(DEFAULT_CONFIG.azureRegion),
  azureEndpoint: z.string().default(DEFAULT_CONFIG.azureEndpoint),
  azureLanguage: z.string().default(DEFAULT_CONFIG.azureLanguage),
  enableProsody: z.boolean().default(DEFAULT_CONFIG.enableProsody),
  phonemeAlphabet: z.union([z.const('IPA'), z.const('SAPI')]).default(DEFAULT_CONFIG.phonemeAlphabet),
  ttsEnabled: z.boolean().default(DEFAULT_CONFIG.ttsEnabled),
  ttsVoice: z.string().default(DEFAULT_CONFIG.ttsVoice),
  systemPrompt: z.string().default(DEFAULT_CONFIG.systemPrompt),
  defaultTone: z
    .union([z.const('natural'), z.const('concise'), z.const('casual'), z.const('formal')])
    .default(DEFAULT_CONFIG.defaultTone),
  explanationLanguage: z.union([z.const('zh-CN'), z.const('en')]).default(DEFAULT_CONFIG.explanationLanguage),
  includeCefr: z.boolean().default(DEFAULT_CONFIG.includeCefr),
  includeVocab: z.boolean().default(DEFAULT_CONFIG.includeVocab),
  maxToolSteps: z.number().step(1).min(1).max(8).default(DEFAULT_CONFIG.maxToolSteps),
  inputModeBehavior: z
    .union([z.const('remember'), z.const('voice'), z.const('text')])
    .default(DEFAULT_CONFIG.inputModeBehavior),
  composerInsertMode: z
    .union([z.const('append'), z.const('replace'), z.const('manual')])
    .default(DEFAULT_CONFIG.composerInsertMode),
  voiceCallStrategy: z
    .union([z.const('single-unscripted'), z.const('stt-then-parallel')])
    .default(DEFAULT_CONFIG.voiceCallStrategy),
  maxRecordingSeconds: z.number().step(1).min(15).max(180).default(DEFAULT_CONFIG.maxRecordingSeconds),
})

interface HostContextLike {
  connection: {
    fetch: {
      register(route: ConnectionFetchRouteLike): () => Promise<void>
    }
  }
  llm: LlmServiceLike
  credentials: CredentialsServiceLike
  fiber?: { entry?: unknown }
  get(name: string): unknown
  effect(fn: () => () => unknown, label?: string): () => Promise<void>
}

export function apply(ctx: HostContextLike, config: LanguageLearningConfig): void {
  let latestConfig: LanguageLearningConfig = { ...DEFAULT_CONFIG, ...config }

  const configStore = new HostConfigStore({
    getConfig: () => latestConfig,
    setLocalFallback: (next) => { latestConfig = next },
    getEntry: () => ctx.fiber?.entry,
    getConfigEditor: () => ctx.get('configEditor') as ConfigEditorLike | undefined,
    getCredentials: () => ctx.credentials,
  })

  const azure = createAzureSpeechRunner()
  const routes = createRoutes({ configStore, azure, llm: ctx.llm })

  for (const route of routes) {
    ctx.effect(() => {
      const dispose = ctx.connection.fetch.register(route)
      return () => { void dispose() }
    }, `language-learning: route ${route.path}`)
  }
}

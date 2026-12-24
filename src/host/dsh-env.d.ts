declare module '@deepseek-ai/schemastery' {
  interface Schema<T = unknown> {
    default(value: T): Schema<T>
    min(value: number): Schema<T>
    max(value: number): Schema<T>
    step(value: number): Schema<T>
    description(text: string): Schema<T>
  }
  interface SchemasteryStatic {
    string(): Schema<string>
    boolean(): Schema<boolean>
    number(): Schema<number>
    union<T extends readonly Schema<unknown>[]>(values: T): Schema<T[number] extends Schema<infer U> ? U : never>
    const<T extends string | number | boolean>(value: T): Schema<T>
    object<T extends Record<string, Schema<unknown>>>(shape: T): Schema<{
      [K in keyof T]: T[K] extends Schema<infer U> ? U : never
    }>
  }
  const z: SchemasteryStatic
  export default z
}

declare module 'microsoft-cognitiveservices-speech-sdk' {
  export const ResultReason: {
    RecognizedSpeech: number
    NoMatch: number
    Canceled: number
  }
  export const PropertyId: {
    SpeechServiceResponse_JsonResult: number
  }
  export const PronunciationAssessmentGradingSystem: {
    HundredMark: number
  }
  export const PronunciationAssessmentGranularity: {
    Phoneme: number
  }
  export const CancellationReason: {
    Error: number
  }
  export const CancellationDetails: {
    fromResult(result: RecognitionResultLike): { reason: number; errorDetails?: string }
  }
  export interface RecognitionResultLike {
    reason: number
    text: string
    duration?: number
    properties: {
      getProperty(id: number): string
    }
  }
  export class SpeechConfig {
    speechRecognitionLanguage: string
    static fromSubscription(subscriptionKey: string, serviceRegion: string): SpeechConfig
    static fromEndpoint(endpoint: URL, subscriptionKey: string): SpeechConfig
  }
  export class PushAudioInputStream {
    write(buffer: ArrayBuffer): void
    close(): void
  }
  export const AudioInputStream: {
    createPushStream(format?: AudioStreamFormat): PushAudioInputStream
  }
  export class AudioStreamFormat {
    static getWaveFormatPCM(samplesPerSecond: number, bitsPerSample: number, channels: number): AudioStreamFormat
  }
  export class AudioConfig {
    static fromStreamInput(stream: PushAudioInputStream): AudioConfig
  }
  export class PronunciationAssessmentConfig {
    enableProsodyAssessment: boolean
    phonemeAlphabet: string
    nbestPhonemeCount: number
    constructor(
      referenceText: string,
      gradingSystem?: number,
      granularity?: number,
      enableMiscue?: boolean,
    )
    applyTo(recognizer: SpeechRecognizer): void
  }
  export class SpeechRecognizer {
    recognized?: (sender: SpeechRecognizer, event: { result: RecognitionResultLike }) => void
    canceled?: (sender: SpeechRecognizer, event: { reason: number; errorDetails?: string }) => void
    sessionStopped?: () => void
    constructor(speechConfig: SpeechConfig, audioConfig: AudioConfig)
    recognizeOnceAsync(
      cb: (result: RecognitionResultLike) => void,
      err?: (error: string) => void,
    ): void
    startContinuousRecognitionAsync(cb?: () => void, err?: (error: string) => void): void
    stopContinuousRecognitionAsync(cb?: () => void, err?: (error: string) => void): void
    close(): void
  }
}

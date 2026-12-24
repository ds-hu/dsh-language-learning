export const TOOL_SUBMIT_POLISHED_TEXT = 'submit_polished_text'
export const TOOL_SUBMIT_POLISH_REPORT = 'submit_polish_report'

export interface PolishToolSchema {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export const POLISH_TOOL_SCHEMAS: PolishToolSchema[] = [
  {
    name: TOOL_SUBMIT_POLISHED_TEXT,
    description:
      'Submit the final translated or polished text ready to insert into the user chat composer. Call this tool first.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['polishedText', 'summary'],
      properties: {
        polishedText: {
          type: 'string',
          description: 'The final ready-to-send text in the target language with no surrounding quotes or markdown fences.',
        },
        summary: {
          type: 'string',
          description: 'A single concise sentence explaining the main translation or polishing choice in the requested explanation language.',
        },
        taskType: {
          type: 'string',
          enum: ['polish', 'translate'],
          description: 'Set to "translate" when converting from another language (or mixed languages) into the target language, or "polish" when refining a draft already in the target language.',
        },
        detectedSourceLanguage: {
          type: 'string',
          description: 'Detected source language label or code (e.g. "zh-CN", "en-US", "Japanese").',
        },
        detectedTone: {
          type: 'string',
          enum: ['natural', 'concise', 'casual', 'formal'],
          description: 'Tone of the resulting text.',
        },
        cefrBefore: {
          type: 'string',
          enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
          description: 'Estimated CEFR level of the original draft (when written in the target language).',
        },
        cefrAfter: {
          type: 'string',
          enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
          description: 'Estimated CEFR level of the final target-language text.',
        },
      },
    },
  },
  {
    name: TOOL_SUBMIT_POLISH_REPORT,
    description:
      'Optional. Submit categorized edit or translation annotations, vocabulary upgrades, and a short speaking tip for the learning report.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['annotations', 'vocabularyUpgrades'],
      properties: {
        annotations: {
          type: 'array',
          description: 'Key improvements or translation choices compared against the original draft.',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['original', 'revised', 'category', 'severity', 'explanation'],
            properties: {
              original: { type: 'string' },
              revised: { type: 'string' },
              category: {
                type: 'string',
                enum: ['grammar', 'word_choice', 'naturalness', 'clarity', 'punctuation', 'spelling'],
              },
              severity: {
                type: 'string',
                enum: ['minor', 'important'],
              },
              explanation: { type: 'string' },
            },
          },
        },
        vocabularyUpgrades: {
          type: 'array',
          description: 'Up to 5 useful collocation or vocabulary upgrades aligned to the target proficiency level.',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['basic', 'better', 'note'],
            properties: {
              basic: { type: 'string' },
              better: { type: 'string' },
              note: { type: 'string' },
            },
          },
        },
        speakingTip: {
          type: 'string',
          description: 'Optional short tip on stress, linking, or intonation when reading the final text aloud.',
        },
      },
    },
  },
]

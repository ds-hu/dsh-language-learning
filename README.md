# @ds-hu/dsh-language-learning

[中文说明](README.zh.md)

Language learning plugin for **DeepSeek Harness (`0.3.0-rc.4+`)**, focused on grammar, vocabulary, writing, speaking, and listening.

**Phase 1 ships writing polishing & speaking assessment:**

- **Right sidebar slot (`Language practice`)** alongside Workspace files, New terminal, and Browser.
- **Material 3 Expressive UI** using DSH `--dsw-alias-*` theme tokens — light/dark mode, desktop & mobile responsive, smooth motion (`prefers-reduced-motion` aware).
- **Remembers last input mode** (voice or text) with an animated toggle pill and a DSH model catalog picker (`ctx.remote.models.catalog()`).
- **Voice input → Azure Pronunciation Assessment + LLM Polish**:
  - Click the mic to start/stop recording (16 kHz mono PCM16 WAV with live RMS waveform).
  - Option A (default): single unscripted Azure Speech SDK assessment returns transcript + Accuracy, Fluency, Prosody, word/syllable/IPA phoneme drill-down & `NBestPhonemes`, then triggers LLM polish immediately.
  - Option B (selectable in Settings): dedicated STT followed by parallel LLM polish + scripted Azure assessment.
- **Text input (`Ctrl/Cmd + Enter`) → LLM Polish**:
  - Reuses DSH's configured models through `ctx.llm.prepareCall` + `BlockAssembler` with a clean **2-tool loop** (`submit_polished_text`, `submit_polish_report`) and customizable system prompt.
  - Polished text inserts directly into the current session's composer (**append by default**, with one-click Undo; configurable to replace or manual copy).
- **Collapsible reports** (Polish diff/annotations/vocabulary upgrades & Pronunciation score ring/metrics/phoneme drill-down).
- **Shadowing practice**: listen to polished text via Azure Neural TTS (`0.75×` / `1.0×` / `1.25×`, fallback to browser `speechSynthesis`), record again with scripted `ReferenceText`, and track score deltas across attempts.
- **Tabbed Settings page (`Settings → Language learning`)**: Azure Speech (key stored securely via `ctx.credentials`), Polish & Prompt, and General & Interaction.

## Install

In DeepSeek Harness, open **Plugins → Add plugin** and install `@ds-hu/dsh-language-learning`.

## Privacy

- Your Azure Speech subscription key is stored in DSH's credential store (`language-learning/azure-speech`) and is never sent back to the browser in plaintext.
- Audio recordings and text are sent only to your configured Azure Speech resource and the DSH model provider you select.

## License

MIT © ds-hu

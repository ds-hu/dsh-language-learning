# @ds-hu/dsh-language-learning

[中文说明](README.zh.md)

Language learning plugin for **DeepSeek Harness (`0.3.0-rc.4+`)**, focused on grammar, vocabulary, writing, speaking, and listening.

## Features

- **Right sidebar slot (`Language practice`)** alongside Workspace files, New terminal, and Browser.
- **Material 3 Expressive UI** using DSH `--dsw-alias-*` theme tokens — light/dark mode, desktop & mobile responsive, smooth motion (`prefers-reduced-motion` aware).
- **Multi-engine Pronunciation Assessment** (selectable in **Settings → Speech & Scoring**):
  - **Azure Speech** (cloud, key stored via `ctx.credentials`, supports free speech, scripted shadowing, prosody, STT, and Neural TTS).
  - **OpenPronounce (full)** & **OpenPronounce (distilled `wav2vec2-base-phones-en`)** — free speech + scripted scoring + STT/TTS via HTTP server or optional CLI.
  - **Pronunciada (`moglearn/pronunciada`)** — ultra-fast (~52–93 MB) 10-language offline scripted scoring (with optional STT fallback for free speech).
- **GUI Local Service Manager**: detect Python/`ffmpeg`/`espeak-ng`, one-click install/update into isolated local virtual environments (`~/.dsh-language-learning/runtimes/`), start/stop/uninstall managed `127.0.0.1` servers, and inspect live logs directly in Settings.
- **Translation + Polish Prompt with Configurable Variables**:
  - Supports translating from any source language (`{{sourceLanguage}}`, default `auto`) to any target language (`{{targetLanguage}}`, default `en-US`) calibrated to a CEFR proficiency level (`{{targetLevel}}`, default **`B1`** ≈ China CET-4 / CSE 4–5).
  - Includes clickable variable chips, a live rendered prompt preview in Settings, and a compact `target · level` quick-switch pill inside the text composer.
  - Cross-language results render a clean side-by-side **Source / Target** card; same-language edits keep the word-level diff view.
- **Composer insertion & Shadowing**: results insert into the current DSH session composer (append by default, guarded Undo), followed by TTS playback (`0.75×` / `1.0×` / `1.25×`) and repeat scoring with score deltas.

## Install

In DeepSeek Harness, open **Plugins → Add plugin** and install `@ds-hu/dsh-language-learning`.

## Privacy & Licenses

- This plugin is released under the **MIT** license.
- **OpenPronounce** (AGPL-3.0) and **Pronunciada** (Apache-2.0) are **never bundled** into this package — they are installed separately on the user's machine into local virtualenvs and invoked as external processes/services.
- Your Azure Speech key is stored in DSH's credential store (`language-learning/azure-speech`) and never returned in plaintext.
- Audio recordings and text are sent only to your chosen speech engine and DSH model provider.

## License

MIT © ds-hu

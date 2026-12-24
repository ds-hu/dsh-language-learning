# @ds-hu/dsh-language-learning（语言学习）

[English](README.md)

面向 **DeepSeek Harness (`0.3.0-rc.4+`)** 的语言学习插件，定位为语法、单词、写作、口语与听力练习。

## 核心特性

- **右侧边栏「语言练习」槽位**：与「工作区文件」「新建终端」「浏览器」平级。
- **Material 3 Expressive 视觉与动效**：完全基于 DSH `--dsw-alias-*` 主题变量，兼容深浅色模式、桌面端与移动端，尊重 `prefers-reduced-motion`。
- **多引擎可插拔口语评分**（可在 **设置 → 口语评分与语音** 中自由切换）：
  - **Azure Speech**（云端 API，密钥经 `ctx.credentials` 安全存储，支持自由口语、有文本跟读、韵律评估、STT 与 Neural TTS）。
  - **OpenPronounce（完整版）** 与 **OpenPronounce 蒸馏版（`wav2vec2-base-phones-en`）**：支持自由口语、有文本评分与 STT/TTS（支持 HTTP 服务模式与可选 CLI 模式）。
  - **Pronunciada（`moglearn/pronunciada`）**：轻量极速（约 52–93 MB，10 语言）本地离线有文本评分，自由口语可搭配 Azure 或 OpenPronounce 作为 STT 回退。
- **设置页 GUI 本地服务管理**：自动检测 Python/`ffmpeg`/`espeak-ng`，支持在独立本地虚拟环境（`~/.dsh-language-learning/runtimes/`）中一键安装/更新/卸载，并直接启停托管的 `127.0.0.1` 服务、查看实时安装与运行日志。
- **翻译 + 润色一体 Prompt（支持变量配置）**：
  - 默认支持从任意源语言（`{{sourceLanguage}}`，默认自动检测）翻译并润色到目标语言（`{{targetLanguage}}`，默认 `en-US`），并按目标难度等级（`{{targetLevel}}`，英语默认 **`B1`**，约对应 CSE 4–5 / 中国大学英语四级 CET-4）控制表达复杂度。
  - 设置页提供可点击插入的变量标签与实时渲染预览；主面板文字输入框左下角支持快捷切换目标语言与等级。
  - 跨语言翻译时报告自动切换为清爽的**原文 / 目标译文双栏对照**视图；同语言润色保留词级 Diff。
- **会话输入框联动与跟读二次评级**：结果自动填入当前 DSH 会话输入框（默认追加，含安全撤销），支持范音朗读（`0.75×` / `1.0×` / `1.25×`）与跟读历史分差对比。

## 安装

在 DeepSeek Harness 中打开 **插件 → 添加插件**，安装 `@ds-hu/dsh-language-learning`。

## 隐私与许可证说明

- 本插件自身遵循 **MIT** 许可证。
- **OpenPronounce**（AGPL-3.0）与 **Pronunciada**（Apache-2.0）**未打包**进本插件 npm 产物中，仅由用户在本地独立虚拟环境中按需安装并以独立进程/HTTP 服务方式调用。
- Azure Speech 密钥保存在 DSH 凭据存储（`language-learning/azure-speech`）中，前端仅展示状态与掩码预览，绝不回传明文。
- 录音音频与待翻译/润色文本仅发送至您选定的评分服务及所选 DSH 模型提供商。

## 许可证

MIT © ds-hu

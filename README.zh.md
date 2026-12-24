# @ds-hu/dsh-language-learning（语言学习）

[English](README.md)

面向 **DeepSeek Harness (`0.3.0-rc.4+`)** 的语言学习插件，定位为语法、单词、写作、口语与听力练习。

**首期交付写作润色与口语评估闭环：**

- **右侧边栏「语言练习」槽位**：与「工作区文件」「新建终端」「浏览器」平级。
- **Material 3 Expressive 视觉与动效**：完全基于 DSH `--dsw-alias-*` 主题变量，兼容深浅色模式、桌面端与移动端，尊重 `prefers-reduced-motion`。
- **双模式输入与模型选择**：自动记忆上次输入方式（语音/文字），带平滑滑动切换胶囊与 DSH 已配置模型目录选择框。
- **语音输入 → Azure 口语评估 + LLM 润色**：
  - 点击麦克风开始/结束录音（16 kHz 单声道 PCM16 WAV，含实时 RMS 波形动效）。
  - 方案 A（默认）：单次无文本（unscripted）Azure Speech SDK 评估同时获取转写与准确度、流利度、韵律度及词/音节/IPA 音素级报告，随后立即触发润色。
  - 方案 B（可在设置页切换）：先调用独立 STT，再并行执行 LLM 润色与有文本（scripted）口语评分。
- **文字输入（`Ctrl/Cmd + Enter`）→ LLM 润色**：
  - 直接复用 `ctx.llm.prepareCall` + `BlockAssembler` 驱动精简双工具循环（`submit_polished_text`、`submit_polish_report`），System Prompt 可在设置页自由编辑并一键恢复默认。
  - 润色结果自动填入当前 DSH 会话输入框（**默认追加**，提供一键撤销；可改为覆盖或仅手动复制）。
- **默认折叠的高信息密度报告卡片**：润色报告（词级 Diff、分类批注、地道表达升级）与口语评分报告（总分圆环、四维指标、红黄绿交互式转写、点击单词展开音节 / IPA 音素 / `NBestPhonemes` 钻取）。
- **跟读练习与二次评级**：支持 Azure Neural TTS 范音朗读（`0.75×` / `1.0×` / `1.25×` 倍速，失败时自动回退浏览器 `speechSynthesis`），跟读后展示分差徽章与历史记录。
- **分 Tab 设置页（设置 → 语言学习）**：Azure 语音（密钥通过 `ctx.credentials` 安全存储）、润色与 Prompt、常规与交互。

## 安装

在 DeepSeek Harness 中打开 **插件 → 添加插件**，安装 `@ds-hu/dsh-language-learning`。

## 隐私说明

- Azure Speech 密钥保存在 DSH 凭据存储（`language-learning/azure-speech`）中，前端仅展示已配置状态与掩码预览，绝不回传明文。
- 录音音频与待润色文本仅发送到您配置的 Azure Speech 服务及您所选的 DSH 模型提供商。

## 许可证

MIT © ds-hu

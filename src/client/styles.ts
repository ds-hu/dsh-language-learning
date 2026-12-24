export const PLUGIN_STYLES = `
/* @ds-hu/dsh-language-learning — Material 3 Expressive over DSH theme tokens */
.ll-root {
  --ll-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --ll-accent-fg: color-mix(in srgb, var(--ll-accent) 82%, #000);
  --ll-accent-soft: color-mix(in srgb, var(--ll-accent) 13%, transparent);
  --ll-good: var(--dsw-alias-state-success-primary, #22a06b);
  --ll-good-fg: #146c43;
  --ll-good-soft: color-mix(in srgb, var(--ll-good) 14%, transparent);
  --ll-fair: var(--dsw-alias-state-warn-primary, #d99b26);
  --ll-fair-fg: #8f5c00;
  --ll-fair-soft: color-mix(in srgb, var(--ll-fair) 16%, transparent);
  --ll-poor: var(--dsw-alias-state-error-primary, #d94848);
  --ll-poor-fg: #b42318;
  --ll-poor-soft: color-mix(in srgb, var(--ll-poor) 14%, transparent);
  --ll-surface: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base));
  --ll-surface-alt: var(--dsw-alias-card-fill, color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base)));
  --ll-border: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  --ll-border-strong: var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.3));
  --ll-spring: cubic-bezier(0.34, 1.32, 0.64, 1);
  --ll-ease: cubic-bezier(0.2, 0, 0, 1);
  --ll-r-pill: 9999px;
  --ll-r-xl: var(--dsw-radius-xl, 20px);
  --ll-r-lg: var(--dsw-radius-lg, 16px);
  --ll-r-md: var(--dsw-radius-md, 12px);
  --ll-r-sm: var(--dsw-radius-sm, 8px);

  container-type: inline-size;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 13.5px;
  line-height: 1.5;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 14px 24px;
  gap: 12px;
}

body[data-ds-dark-theme] .ll-root,
body[data-ds-dark-theme] .ll-settings {
  --ll-accent-fg: #8bb0ff;
  --ll-good-fg: #56d39c;
  --ll-fair-fg: #f0bc58;
  --ll-poor-fg: #ff8080;
}

.ll-root *, .ll-settings *, .ll-model-menu * {
  box-sizing: border-box;
}

/* Header toolbar */
.ll-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.ll-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
  justify-content: flex-end;
}

/* Expressive segmented pill toggle */
.ll-segmented {
  position: relative;
  display: inline-grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: var(--ll-r-pill);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  flex: none;
}

.ll-segmented-thumb {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 3px;
  width: calc(50% - 3px);
  border-radius: var(--ll-r-pill);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border-strong);
  box-shadow: var(--dsw-elevation-panel, 0 2px 6px rgba(0, 0, 0, 0.08));
  transition: transform 280ms var(--ll-spring);
  pointer-events: none;
}

.ll-segmented[data-mode='text'] .ll-segmented-thumb {
  transform: translateX(100%);
}

.ll-seg-btn {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 68px;
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: var(--ll-r-pill);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: color 180ms var(--ll-ease);
}

.ll-seg-btn[aria-pressed='true'] {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

.ll-seg-btn:focus-visible,
.ll-icon-btn:focus-visible,
.ll-btn:focus-visible,
.ll-mic-btn:focus-visible,
.ll-accordion-head:focus-visible,
.ll-word-chip:focus-visible,
.ll-phoneme-chip:focus-visible,
.ll-model-trigger:focus-visible,
.ll-tab-btn:focus-visible {
  outline: 2px solid var(--ll-accent);
  outline-offset: 2px;
}

.ll-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: var(--ll-r-pill);
  border: 0.5px solid var(--ll-border);
  background: var(--ll-surface-alt);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  flex: none;
  transition: background 160ms var(--ll-ease), color 160ms var(--ll-ease), transform 180ms var(--ll-spring);
}

.ll-icon-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.ll-icon-btn:active:not(:disabled) {
  transform: scale(0.94);
}

/* Model Picker */
.ll-model-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 196px;
  min-width: 0;
  height: 34px;
  padding: 0 11px 0 12px;
  border-radius: var(--ll-r-pill);
  border: 0.5px solid var(--ll-border);
  background: var(--ll-surface-alt);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 160ms var(--ll-ease), border-color 160ms var(--ll-ease);
}

.ll-model-trigger:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--ll-border-strong);
}

.ll-model-trigger-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.ll-model-trigger-effort {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-weight: 400;
  flex: none;
}

.ll-model-menu {
  position: fixed;
  z-index: 1200;
  width: min(292px, calc(100vw - 24px));
  max-height: min(380px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  border-radius: var(--ll-r-lg);
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base));
  border: 0.5px solid var(--ll-border-strong);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  animation: ll-pop-in 180ms var(--ll-spring);
}

.ll-model-search-wrap {
  padding: 8px 10px;
  border-bottom: 0.5px solid var(--ll-border);
}

.ll-model-search {
  width: 100%;
  border: 0;
  outline: none;
  background: var(--ll-surface-alt);
  color: var(--dsw-alias-label-primary);
  border-radius: var(--ll-r-sm);
  padding: 7px 10px;
  font: inherit;
  font-size: 12.5px;
}

.ll-model-list {
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ll-model-group-label {
  padding: 6px 8px 3px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-tertiary);
  letter-spacing: 0.02em;
}

.ll-model-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--ll-r-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  transition: background 140ms var(--ll-ease);
}

.ll-model-item:hover,
.ll-model-item[data-highlighted='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
}

.ll-model-item[aria-checked='true'] {
  background: var(--ll-accent-soft);
  color: var(--ll-accent);
  font-weight: 600;
}

.ll-model-empty {
  padding: 18px 12px;
  text-align: center;
  font-size: 12.5px;
  color: var(--dsw-alias-label-tertiary);
}

.ll-model-efforts {
  border-top: 0.5px solid var(--ll-border);
  padding: 8px 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ll-effort-chip {
  border: 0.5px solid var(--ll-border);
  border-radius: var(--ll-r-pill);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  padding: 3px 9px;
  cursor: pointer;
  transition: background 140ms var(--ll-ease), color 140ms var(--ll-ease), border-color 140ms var(--ll-ease);
}

.ll-effort-chip[aria-pressed='true'] {
  background: var(--ll-accent);
  border-color: var(--ll-accent);
  color: #fff;
}

/* Primary input stage card */
.ll-stage-card {
  border-radius: var(--ll-r-xl);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  padding: 18px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: border-color 200ms var(--ll-ease), box-shadow 200ms var(--ll-ease);
}

.ll-stage-card[data-recording='true'] {
  border-color: color-mix(in srgb, var(--ll-poor) 45%, transparent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--ll-poor) 10%, transparent);
}

/* Voice capture */
.ll-voice-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 12px 0 6px;
  gap: 14px;
}

.ll-mic-ring {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 96px;
}

.ll-mic-pulse {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--ll-accent-soft);
  opacity: 0;
  transform: scale(0.9);
  pointer-events: none;
  transition: opacity 220ms var(--ll-ease), transform 220ms var(--ll-ease);
}

.ll-mic-ring[data-recording='true'] .ll-mic-pulse {
  background: var(--ll-poor-soft);
  opacity: 1;
  animation: ll-pulse 1.5s ease-out infinite;
}

.ll-mic-btn {
  position: relative;
  z-index: 1;
  width: 72px;
  height: 72px;
  border: 0;
  border-radius: 50%;
  background: var(--ll-accent);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 8px 22px color-mix(in srgb, var(--ll-accent) 34%, transparent);
  transition:
    border-radius 320ms var(--ll-spring),
    transform 240ms var(--ll-spring),
    background 220ms var(--ll-ease),
    box-shadow 220ms var(--ll-ease);
}

.ll-mic-btn:hover:not(:disabled) {
  transform: scale(1.05);
}

.ll-mic-btn:active:not(:disabled) {
  transform: scale(0.94);
}

.ll-mic-btn[data-recording='true'] {
  border-radius: 26%;
  background: var(--ll-poor);
  box-shadow: 0 8px 22px color-mix(in srgb, var(--ll-poor) 32%, transparent);
}

.ll-mic-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.ll-waveform {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
}

.ll-wave-bar {
  width: 4px;
  height: 6px;
  border-radius: var(--ll-r-pill);
  background: var(--ll-accent);
  transition: height 90ms ease-out, background 200ms var(--ll-ease);
}

.ll-waveform[data-recording='true'] .ll-wave-bar {
  background: var(--ll-poor);
}

.ll-voice-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
}

.ll-timer {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

/* Text composer */
.ll-textarea {
  width: 100%;
  min-height: 92px;
  max-height: 220px;
  resize: vertical;
  border: 0.5px solid var(--ll-border);
  border-radius: var(--ll-r-lg);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  padding: 12px 14px;
  font: inherit;
  font-size: 13.5px;
  line-height: 1.55;
  outline: none;
  transition: border-color 180ms var(--ll-ease), box-shadow 180ms var(--ll-ease);
}

.ll-textarea:focus {
  border-color: var(--ll-accent);
  box-shadow: 0 0 0 3px var(--ll-accent-soft);
}

.ll-textarea::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

.ll-text-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ll-hint {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
}

/* Buttons */
.ll-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: var(--ll-r-pill);
  border: 0.5px solid var(--ll-border-strong);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 160ms var(--ll-ease), transform 180ms var(--ll-spring), border-color 160ms var(--ll-ease);
}

.ll-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}

.ll-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.ll-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ll-btn-primary {
  background: var(--ll-accent);
  border-color: var(--ll-accent);
  color: #fff;
}

.ll-btn-primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ll-accent) 88%, #000);
}

.ll-btn-tonal {
  background: var(--ll-accent-soft);
  border-color: transparent;
  color: var(--ll-accent);
}

.ll-btn-tonal:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ll-accent) 22%, transparent);
}

.ll-btn-danger {
  color: var(--ll-poor);
  border-color: color-mix(in srgb, var(--ll-poor) 35%, transparent);
}

.ll-btn-sm {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

/* Status & notices */
.ll-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--ll-r-md);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
  animation: ll-fade-up 220ms var(--ll-ease);
}

.ll-notice[data-tone='good'] {
  background: var(--ll-good-soft);
  border-color: color-mix(in srgb, var(--ll-good) 32%, transparent);
  color: var(--dsw-alias-label-primary);
}

.ll-notice[data-tone='warn'] {
  background: var(--ll-fair-soft);
  border-color: color-mix(in srgb, var(--ll-fair) 36%, transparent);
  color: var(--dsw-alias-label-primary);
}

.ll-notice[data-tone='error'] {
  background: var(--ll-poor-soft);
  border-color: color-mix(in srgb, var(--ll-poor) 36%, transparent);
  color: var(--dsw-alias-label-primary);
}

.ll-progress {
  position: relative;
  height: 4px;
  width: 100%;
  border-radius: var(--ll-r-pill);
  background: var(--ll-accent-soft);
  overflow: hidden;
}

.ll-progress-bar {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 40%;
  border-radius: var(--ll-r-pill);
  background: var(--ll-accent);
  animation: ll-indeterminate 1.25s var(--ll-ease) infinite;
}

/* Setup callout */
.ll-setup-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: var(--ll-r-lg);
  background: var(--ll-accent-soft);
  border: 0.5px solid color-mix(in srgb, var(--ll-accent) 26%, transparent);
}

.ll-setup-title {
  font-weight: 600;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
}

.ll-setup-desc {
  margin: 0;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
}

.ll-actions-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Collapsible accordion card */
.ll-accordion {
  border-radius: var(--ll-r-xl);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  overflow: hidden;
  transition: border-color 180ms var(--ll-ease);
}

.ll-accordion[data-open='true'] {
  border-color: var(--ll-border-strong);
}

.ll-accordion-head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 150ms var(--ll-ease);
}

.ll-accordion-head:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}

.ll-accordion-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 auto;
}

.ll-accordion-title-wrap {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.ll-accordion-title {
  font-weight: 600;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ll-accordion-sub {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ll-accordion-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.ll-chevron {
  display: inline-flex;
  color: var(--dsw-alias-label-tertiary);
  transition: transform 260ms var(--ll-spring);
}

.ll-accordion[data-open='true'] .ll-chevron {
  transform: rotate(180deg);
}

.ll-accordion-body-wrap {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 300ms var(--ll-spring);
}

.ll-accordion[data-open='true'] .ll-accordion-body-wrap {
  grid-template-rows: 1fr;
}

.ll-accordion-body-inner {
  overflow: hidden;
}

.ll-accordion-body {
  padding: 2px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-top: 0.5px solid var(--ll-border);
}

/* Badges & pills */
.ll-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--ll-r-pill);
  font-size: 11px;
  font-weight: 600;
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.ll-pill[data-band='good'] {
  background: var(--ll-good-soft);
  color: var(--ll-good-fg);
}

.ll-pill[data-band='fair'] {
  background: var(--ll-fair-soft);
  color: var(--ll-fair-fg);
}

.ll-pill[data-band='poor'] {
  background: var(--ll-poor-soft);
  color: var(--ll-poor-fg);
}

.ll-pill[data-band='accent'] {
  background: var(--ll-accent-soft);
  color: var(--ll-accent-fg);
}

/* Score ring */
.ll-score-ring-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}

.ll-score-ring-value {
  position: absolute;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

/* Polish report */
.ll-section-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-tertiary);
  letter-spacing: 0.03em;
  margin-top: 10px;
}

.ll-diff-box {
  padding: 10px 12px;
  border-radius: var(--ll-r-md);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border);
  line-height: 1.7;
  word-break: break-word;
}

.ll-diff-del {
  background: var(--ll-poor-soft);
  color: var(--ll-poor-fg);
  text-decoration: line-through;
  border-radius: 4px;
  padding: 0 2px;
}

.ll-diff-ins {
  background: var(--ll-good-soft);
  color: var(--ll-good-fg);
  border-radius: 4px;
  padding: 0 2px;
  font-weight: 500;
}

.ll-anno-card {
  padding: 9px 11px;
  border-radius: var(--ll-r-md);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.ll-anno-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ll-anno-change {
  font-size: 12.5px;
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}

.ll-anno-exp {
  margin: 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

/* Pronunciation executive header */
.ll-pron-exec {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-top: 10px;
}

.ll-pron-metrics {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 12px;
}

.ll-metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ll-metric-top {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}

.ll-metric-val {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}

.ll-metric-track {
  height: 6px;
  border-radius: var(--ll-r-pill);
  background: var(--dsw-alias-interactive-bg-hover);
  overflow: hidden;
}

.ll-metric-fill {
  height: 100%;
  border-radius: var(--ll-r-pill);
  transition: width 500ms var(--ll-spring);
}

.ll-metric-fill[data-band='good'] { background: var(--ll-good); }
.ll-metric-fill[data-band='fair'] { background: var(--ll-fair); }
.ll-metric-fill[data-band='poor'] { background: var(--ll-poor); }

/* Interactive word transcript */
.ll-legend {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.ll-legend-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 4px;
}

.ll-word-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px;
  border-radius: var(--ll-r-md);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border);
}

.ll-word-chip {
  position: relative;
  border: 0.5px solid transparent;
  border-radius: var(--ll-r-sm);
  padding: 3px 7px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  background: var(--ll-surface-alt);
  color: var(--dsw-alias-label-primary);
  transition: transform 150ms var(--ll-spring), border-color 150ms var(--ll-ease);
}

.ll-word-chip[data-band='good'] {
  background: var(--ll-good-soft);
  color: var(--ll-good-fg);
}

.ll-word-chip[data-band='fair'] {
  background: var(--ll-fair-soft);
  color: var(--ll-fair-fg);
}

.ll-word-chip[data-band='poor'] {
  background: var(--ll-poor-soft);
  color: var(--ll-poor-fg);
}

.ll-word-chip[data-error='Omission'] {
  text-decoration: line-through;
  border-style: dashed;
  border-color: var(--dsw-alias-label-tertiary);
  opacity: 0.72;
}

.ll-word-chip[data-error='Insertion'] {
  border-style: dotted;
  border-color: var(--ll-accent);
}

.ll-word-chip[data-selected='true'] {
  border-color: var(--dsw-alias-label-primary);
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

.ll-word-prosody-dot {
  position: absolute;
  bottom: -2.5px;
  left: 50%;
  transform: translateX(-50%);
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ll-fair);
  box-shadow: 0 0 0 1.5px var(--dsw-alias-bg-base);
}

/* Drill-down drawer */
.ll-drilldown {
  padding: 11px 12px;
  border-radius: var(--ll-r-md);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border-strong);
  display: flex;
  flex-direction: column;
  gap: 8px;
  animation: ll-fade-up 200ms var(--ll-ease);
}

.ll-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.ll-phoneme-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: var(--ll-r-sm);
  border: 0.5px solid var(--ll-border);
  background: var(--ll-surface-alt);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  cursor: pointer;
}

.ll-phoneme-chip[data-band='good'] { background: var(--ll-good-soft); color: var(--ll-good-fg); border-color: transparent; }
.ll-phoneme-chip[data-band='fair'] { background: var(--ll-fair-soft); color: var(--ll-fair-fg); border-color: transparent; }
.ll-phoneme-chip[data-band='poor'] { background: var(--ll-poor-soft); color: var(--ll-poor-fg); border-color: transparent; }
.ll-phoneme-chip[data-selected='true'] { border-color: var(--dsw-alias-label-primary); }

/* Shadowing card */
.ll-shadow-card {
  border-radius: var(--ll-r-xl);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ll-shadow-card .ll-accordion {
  background: var(--dsw-alias-bg-base);
}

.ll-shadow-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.ll-shadow-text {
  margin: 0;
  padding: 12px 14px;
  border-radius: var(--ll-r-lg);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border);
  font-size: 15px;
  line-height: 1.65;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.ll-rate-group {
  display: inline-flex;
  border-radius: var(--ll-r-pill);
  border: 0.5px solid var(--ll-border);
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
}

.ll-rate-btn {
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  padding: 4px 8px;
  cursor: pointer;
}

.ll-rate-btn[aria-pressed='true'] {
  background: var(--ll-accent-soft);
  color: var(--ll-accent);
  font-weight: 600;
}

.ll-attempt-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* Settings page */
.ll-settings {
  --ll-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --ll-accent-fg: color-mix(in srgb, var(--ll-accent) 82%, #000);
  --ll-accent-soft: color-mix(in srgb, var(--ll-accent) 13%, transparent);
  --ll-good: var(--dsw-alias-state-success-primary, #22a06b);
  --ll-good-fg: #146c43;
  --ll-good-soft: color-mix(in srgb, var(--ll-good) 14%, transparent);
  --ll-fair: var(--dsw-alias-state-warn-primary, #d99b26);
  --ll-fair-fg: #8f5c00;
  --ll-fair-soft: color-mix(in srgb, var(--ll-fair) 16%, transparent);
  --ll-poor: var(--dsw-alias-state-error-primary, #d94848);
  --ll-poor-fg: #b42318;
  --ll-poor-soft: color-mix(in srgb, var(--ll-poor) 14%, transparent);
  --ll-surface-alt: var(--dsw-alias-card-fill, color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base)));
  --ll-border: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  --ll-border-strong: var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.3));
  --ll-spring: cubic-bezier(0.34, 1.32, 0.64, 1);
  --ll-ease: cubic-bezier(0.2, 0, 0, 1);
  --ll-r-pill: 9999px;
  --ll-r-xl: var(--dsw-radius-xl, 20px);
  --ll-r-lg: var(--dsw-radius-lg, 16px);
  --ll-r-md: var(--dsw-radius-md, 12px);
  --ll-r-sm: var(--dsw-radius-sm, 8px);

  color: var(--dsw-alias-label-primary);
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 0 24px;
  font-size: 13.5px;
  max-width: 720px;
}

.ll-settings-header h2 {
  margin: 0 0 4px;
  font-size: 19px;
  font-weight: 600;
}

.ll-settings-header p {
  margin: 0;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

.ll-tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--ll-border);
  overflow-x: auto;
}

.ll-tab-btn {
  position: relative;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  padding: 10px 14px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 160ms var(--ll-ease);
}

.ll-tab-btn[aria-selected='true'] {
  color: var(--ll-accent);
  font-weight: 600;
}

.ll-tab-btn[aria-selected='true']::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2.5px;
  border-radius: var(--ll-r-pill);
  background: var(--ll-accent);
}

.ll-settings-card {
  border-radius: var(--ll-r-xl);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ll-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ll-field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ll-field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.ll-field-hint {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  margin: 0;
}

.ll-input, .ll-select {
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border-radius: var(--ll-r-md);
  border: 0.5px solid var(--ll-border-strong);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  outline: none;
  transition: border-color 160ms var(--ll-ease), box-shadow 160ms var(--ll-ease);
}

.ll-input:focus, .ll-select:focus {
  border-color: var(--ll-accent);
  box-shadow: 0 0 0 3px var(--ll-accent-soft);
}

.ll-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

@container (max-width: 500px) {
  .ll-pron-metrics {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .ll-grid-2 {
    grid-template-columns: 1fr;
  }
}

.ll-switch {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: var(--ll-r-pill);
  border: 0;
  background: var(--dsw-alias-interactive-bg-active);
  cursor: pointer;
  flex: none;
  transition: background 200ms var(--ll-ease);
}

.ll-switch[aria-checked='true'] {
  background: var(--ll-accent);
}

.ll-switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  transition: transform 240ms var(--ll-spring);
}

.ll-switch[aria-checked='true']::after {
  transform: translateX(18px);
}

.ll-settings-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

/* v0.2.0 — Multi-provider cards, local service manager, prompt variables & translate dual view */
.ll-divider {
  height: 0.5px;
  background: var(--ll-border);
  margin: 2px 0;
}

.ll-provider-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 560px) {
  .ll-provider-grid {
    grid-template-columns: 1fr;
  }
}

.ll-provider-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 11px 12px;
  border-radius: var(--ll-r-lg);
  border: 1px solid var(--ll-border);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: border-color 180ms var(--ll-ease), background 180ms var(--ll-ease), transform 180ms var(--ll-spring);
}

.ll-provider-card:hover {
  border-color: var(--ll-border-strong);
  background: var(--dsw-alias-interactive-bg-hover);
}

.ll-provider-card[data-active='true'] {
  border-color: var(--ll-accent);
  background: var(--ll-accent-soft);
}

.ll-provider-card:focus-visible {
  outline: 2px solid var(--ll-accent);
  outline-offset: 2px;
}

.ll-provider-card-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
}

.ll-provider-card-meta {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}

.ll-provider-caps {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.ll-cap-tag {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: var(--ll-r-pill);
  background: var(--ll-surface-alt);
  color: var(--dsw-alias-label-secondary);
  border: 0.5px solid var(--ll-border);
}

.ll-svc-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: var(--ll-r-lg);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border);
}

.ll-env-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ll-log-console {
  margin: 0;
  max-height: 180px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--ll-r-md);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--dsw-alias-label-primary);
}

.ll-range {
  width: 100%;
  accent-color: var(--ll-accent);
  cursor: pointer;
}

.ll-var-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.ll-var-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: var(--ll-r-pill);
  border: 0.5px solid var(--ll-border-strong);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: background 150ms var(--ll-ease), border-color 150ms var(--ll-ease);
}

.ll-var-chip:hover {
  background: var(--ll-accent-soft);
  border-color: var(--ll-accent);
}

.ll-var-chip code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--ll-accent-fg);
}

.ll-preview-box {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--ll-r-md);
  background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--ll-border);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--dsw-alias-label-secondary);
}

.ll-text-meta {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ll-target-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--ll-r-pill);
  border: 0.5px solid var(--ll-border-strong);
  background: var(--ll-accent-soft);
  color: var(--ll-accent-fg);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 150ms var(--ll-ease), transform 160ms var(--ll-spring);
}

.ll-target-pill:hover {
  filter: brightness(0.96);
}

.ll-target-popover {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 40;
  width: min(260px, calc(100vw - 40px));
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: var(--ll-r-lg);
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base));
  border: 0.5px solid var(--ll-border-strong);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 28px rgba(0, 0, 0, 0.18));
  animation: ll-pop-in 160ms var(--ll-spring);
}

.ll-translate-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
}

@container (min-width: 500px) {
  .ll-translate-grid {
    grid-template-columns: 1fr 1fr;
  }
}

.ll-translate-pane {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: var(--ll-r-md);
  background: var(--ll-surface-alt);
  border: 0.5px solid var(--ll-border);
  font-size: 13px;
  line-height: 1.55;
}

.ll-translate-pane[data-target='true'] {
  background: var(--ll-good-soft);
  border-color: color-mix(in srgb, var(--ll-good) 35%, transparent);
}

.ll-translate-pane-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}

/* Mobile touch ergonomics */
@media (pointer: coarse) {
  .ll-textarea, .ll-input, .ll-select, .ll-model-search {
    font-size: 16px;
  }
  .ll-btn, .ll-seg-btn, .ll-icon-btn, .ll-model-trigger {
    min-height: 40px;
  }
  .ll-icon-btn {
    width: 40px;
  }
  .ll-word-chip {
    padding: 6px 9px;
  }
}

@keyframes ll-pulse {
  0% { transform: scale(0.88); opacity: 0.9; }
  100% { transform: scale(1.42); opacity: 0; }
}

@keyframes ll-indeterminate {
  0% { left: -40%; }
  100% { left: 100%; }
}

@keyframes ll-fade-up {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes ll-pop-in {
  from { opacity: 0; transform: scale(0.96) translateY(-4px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  body[data-ds-dark-theme] .ll-root,
body[data-ds-dark-theme] .ll-settings {
  --ll-accent-fg: #8bb0ff;
  --ll-good-fg: #56d39c;
  --ll-fair-fg: #f0bc58;
  --ll-poor-fg: #ff8080;
}

.ll-root *, .ll-settings *, .ll-model-menu * {
    animation-duration: 1ms !important;
    transition-duration: 1ms !important;
  }
}
`

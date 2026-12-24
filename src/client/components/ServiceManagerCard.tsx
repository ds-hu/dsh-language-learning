import { useCallback, useEffect, useRef, useState } from 'react'
import { SPEECH_PROVIDER_META } from '../../shared/defaults.ts'
import type {
  LocalServiceStatus,
  ManagedServiceId,
  RuntimeEnvironmentStatus,
} from '../../shared/types.ts'
import {
  fetchServicesStatus,
  startManagedService,
  stopManagedService,
  streamInstallService,
  uninstallManagedService,
} from '../api.ts'
import type { TranslateFn } from '../locales.ts'

export interface ServiceManagerCardProps {
  serviceId: ManagedServiceId
  pythonPath: string
  allLanguages?: boolean
  onPythonPathChange: (next: string) => void
  onServiceRunning?: (url: string) => void
  lang?: 'zh' | 'en'
  t: TranslateFn
}

function stateBand(state: LocalServiceStatus['state']): 'good' | 'fair' | 'poor' | undefined {
  if (state === 'running') return 'good'
  if (state === 'starting') return 'fair'
  if (state === 'error') return 'poor'
  return undefined
}

export function ServiceManagerCard({
  serviceId,
  pythonPath,
  allLanguages,
  onPythonPathChange,
  onServiceRunning,
  lang = 'zh',
  t,
}: ServiceManagerCardProps) {
  const [env, setEnv] = useState<RuntimeEnvironmentStatus | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [busyAction, setBusyAction] = useState<'install' | 'start' | 'stop' | 'uninstall' | null>(null)
  const [confirmUninstall, setConfirmUninstall] = useState(false)
  const [installLogs, setInstallLogs] = useState<string[]>([])
  const [showLogs, setShowLogs] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const loadStatus = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await fetchServicesStatus(signal)
      setEnv(next)
      setUnavailable(false)
    } catch {
      setUnavailable(true)
    }
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    void loadStatus(ctrl.signal)
    return () => {
      ctrl.abort()
      abortRef.current?.abort()
    }
  }, [loadStatus])

  const svc = env?.services.find(s => s.id === serviceId)
  const meta = SPEECH_PROVIDER_META[serviceId]

  const handleInstall = async (): Promise<void> => {
    setBusyAction('install')
    setErrorMsg(null)
    setInstallLogs([])
    setShowLogs(true)
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      await streamInstallService(
        { serviceId, allLanguages },
        (event) => {
          if (event.type === 'log') {
            setInstallLogs(prev => [...prev.slice(-119), event.line])
          } else if (event.type === 'done') {
            setEnv(event.status)
          } else if (event.type === 'error') {
            setErrorMsg(event.message)
          }
        },
        ctrl.signal,
      )
    } catch (error) {
      if (!ctrl.signal.aborted) {
        setErrorMsg(error instanceof Error ? error.message : String(error))
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleStart = async (): Promise<void> => {
    setBusyAction('start')
    setErrorMsg(null)
    setShowLogs(true)
    try {
      const res = await startManagedService(serviceId)
      setEnv(res.status)
      if (res.service.state === 'running') {
        onServiceRunning?.(res.service.url)
      } else if (res.service.lastError) {
        setErrorMsg(res.service.lastError)
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error))
    } finally {
      setBusyAction(null)
    }
  }

  const handleStop = async (): Promise<void> => {
    setBusyAction('stop')
    setErrorMsg(null)
    try {
      const res = await stopManagedService(serviceId)
      setEnv(res.status)
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error))
    } finally {
      setBusyAction(null)
    }
  }

  const handleUninstall = async (): Promise<void> => {
    setBusyAction('uninstall')
    setConfirmUninstall(false)
    setErrorMsg(null)
    try {
      const res = await uninstallManagedService(serviceId)
      setEnv(res.status)
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error))
    } finally {
      setBusyAction(null)
    }
  }

  const copyInstallCmd = (): void => {
    if (typeof navigator !== 'undefined' && navigator.clipboard && meta.installHint) {
      void navigator.clipboard.writeText(meta.installHint).catch(() => undefined)
    }
  }

  const logsToDisplay = installLogs.length > 0 ? installLogs : (svc?.logs ?? [])

  return (
    <div className="ll-svc-box">
      <div className="ll-field-row">
        <div className="ll-field-label">{t('settings.svc.title')}</div>
        <button
          type="button"
          className="ll-btn ll-btn-sm"
          disabled={busyAction !== null}
          onClick={() => void loadStatus()}
        >
          {t('settings.svc.refresh')}
        </button>
      </div>

      {unavailable ? (
        <div className="ll-hint">{t('settings.svc.unavailable')}</div>
      ) : (
        <>
          <div className="ll-env-strip">
            <span className="ll-pill" data-band={env?.pythonFound ? 'good' : 'poor'}>
              {t('settings.svc.envPython')}: {env?.pythonFound ? (env.pythonVersion ?? 'OK') : t('settings.svc.missing')}
            </span>
            <span className="ll-pill" data-band={env?.ffmpegFound ? 'good' : 'fair'}>
              {t('settings.svc.envFfmpeg')}: {env?.ffmpegFound ? 'OK' : t('settings.svc.missing')}
            </span>
            <span className="ll-pill" data-band={env?.espeakFound ? 'good' : undefined}>
              {t('settings.svc.envEspeak')}: {env?.espeakFound ? 'OK' : t('settings.svc.missing')}
            </span>
            {svc ? (
              <span className="ll-pill" data-band={svc.installed ? 'good' : 'fair'}>
                {svc.installed ? `${t('settings.svc.installed')}${svc.version ? ` v${svc.version}` : ''}` : t('settings.svc.notInstalled')}
              </span>
            ) : null}
            {svc ? (
              <span className="ll-pill" data-band={stateBand(svc.state)}>
                {t(`settings.svc.${svc.state}`)}
                {svc.state === 'running' ? ` · ${svc.managed ? t('settings.svc.managed') : t('settings.svc.external')}` : ''}
              </span>
            ) : null}
          </div>

          <div className="ll-field">
            <label className="ll-field-label" htmlFor="ll-python-path">{t('settings.svc.pythonPath')}</label>
            <input
              id="ll-python-path"
              type="text"
              className="ll-input"
              placeholder={t('settings.svc.pythonPathPlaceholder')}
              value={pythonPath}
              onChange={e => onPythonPathChange(e.target.value)}
            />
          </div>

          <div className="ll-actions-row">
            <button
              type="button"
              className="ll-btn ll-btn-tonal ll-btn-sm"
              disabled={busyAction !== null || !env?.pythonFound}
              onClick={() => void handleInstall()}
            >
              {busyAction === 'install'
                ? t('settings.svc.installing')
                : svc?.installed
                  ? t('settings.svc.reinstall')
                  : t('settings.svc.install')}
            </button>

            {svc?.installed && svc.state !== 'running' ? (
              <button
                type="button"
                className="ll-btn ll-btn-primary ll-btn-sm"
                disabled={busyAction !== null}
                onClick={() => void handleStart()}
              >
                {busyAction === 'start' ? t('settings.svc.starting') : t('settings.svc.start')}
              </button>
            ) : null}

            {svc?.state === 'running' && svc.managed ? (
              <button
                type="button"
                className="ll-btn ll-btn-danger ll-btn-sm"
                disabled={busyAction !== null}
                onClick={() => void handleStop()}
              >
                {t('settings.svc.stop')}
              </button>
            ) : null}

            {svc?.installed ? (
              confirmUninstall ? (
                <>
                  <button
                    type="button"
                    className="ll-btn ll-btn-danger ll-btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleUninstall()}
                  >
                    {t('settings.svc.uninstallConfirm')}
                  </button>
                  <button
                    type="button"
                    className="ll-btn ll-btn-sm"
                    onClick={() => setConfirmUninstall(false)}
                  >
                    {t('action.cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="ll-btn ll-btn-sm"
                  disabled={busyAction !== null}
                  onClick={() => setConfirmUninstall(true)}
                >
                  {t('settings.svc.uninstall')}
                </button>
              )
            ) : null}

            {meta.installHint ? (
              <button type="button" className="ll-btn ll-btn-sm" onClick={copyInstallCmd}>
                {t('settings.svc.copyCmd')}
              </button>
            ) : null}

            {logsToDisplay.length > 0 ? (
              <button type="button" className="ll-btn ll-btn-sm" onClick={() => setShowLogs(v => !v)}>
                {t('settings.svc.logs')} ({logsToDisplay.length})
              </button>
            ) : null}
          </div>

          {env?.dataDir ? (
            <div className="ll-hint">
              {t('settings.svc.dataDir')}: <code>{svc?.venvPath ?? env.dataDir}</code> · {lang === 'zh' ? meta.modelSizeZh : meta.modelSizeEn}
            </div>
          ) : null}

          {errorMsg ? (
            <div className="ll-notice" data-tone="error"><span>{errorMsg}</span></div>
          ) : null}

          {showLogs && logsToDisplay.length > 0 ? (
            <pre className="ll-log-console">{logsToDisplay.join('\n')}</pre>
          ) : null}
        </>
      )}
    </div>
  )
}

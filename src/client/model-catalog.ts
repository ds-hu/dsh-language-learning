export interface CatalogReasoningEffort {
  id: string
  name: string
  description?: string
}

export interface CatalogModel {
  id: string
  name: string
  description?: string
  reasoning?: {
    efforts: readonly CatalogReasoningEffort[]
    defaultEffort?: string
  }
}

export interface CatalogProviderGroup {
  id: string
  name: string
  models: readonly CatalogModel[]
}

export interface ModelCatalogSnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error'
  groups: readonly CatalogProviderGroup[]
  error: string | null
}

interface RemoteModelsLike {
  models?: {
    catalog(): Promise<
      | { ok: true; value: { groups: readonly CatalogProviderGroup[] } }
      | { ok: false; error: { code: string; message: string } }
    >
  }
  $on?: (event: string, listener: () => void) => () => void
}

export class ClientModelCatalog {
  private state: ModelCatalogSnapshot = { status: 'idle', groups: [], error: null }
  private readonly listeners = new Set<() => void>()
  private inflight: Promise<void> | undefined
  private readonly remote: RemoteModelsLike

  constructor(remote: RemoteModelsLike) {
    this.remote = remote
  }

  getSnapshot(): ModelCatalogSnapshot {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private emit(next: ModelCatalogSnapshot): void {
    this.state = next
    for (const fn of this.listeners) {
      try {
        fn()
      } catch {
        // Isolate subscriber errors.
      }
    }
  }

  load(force = false): Promise<void> {
    if (!force && this.state.status === 'ready') return Promise.resolve()
    if (this.inflight) return this.inflight
    const modelsApi = this.remote.models
    if (!modelsApi) {
      this.emit({ status: 'error', groups: [], error: 'Model catalog remote unavailable' })
      return Promise.resolve()
    }
    this.emit({ ...this.state, status: 'loading', error: null })
    const op = modelsApi.catalog()
      .then((res) => {
        if (!res.ok) {
          this.emit({ status: 'error', groups: this.state.groups, error: `${res.error.code}: ${res.error.message}` })
          return
        }
        const sorted = [...res.value.groups].sort((a, b) => {
          const rank = (id: string) => (id === 'deepseek-account' ? 0 : id === 'deepseek-official' ? 1 : 2)
          return rank(a.id) - rank(b.id)
        })
        this.emit({ status: 'ready', groups: sorted, error: null })
      })
      .catch((error: unknown) => {
        this.emit({
          status: 'error',
          groups: this.state.groups,
          error: error instanceof Error ? error.message : String(error),
        })
      })
      .finally(() => {
        if (this.inflight === op) this.inflight = undefined
      })
    this.inflight = op
    return op
  }
}

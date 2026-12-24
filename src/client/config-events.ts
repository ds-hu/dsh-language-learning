type ConfigChangeListener = () => void

const listeners = new Set<ConfigChangeListener>()

export function subscribeConfigUpdated(listener: ConfigChangeListener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function notifyConfigUpdated(): void {
  for (const listener of listeners) {
    try {
      listener()
    } catch {
      // Isolate subscriber errors.
    }
  }
}

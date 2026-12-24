import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG } from '../src/shared/defaults.ts'
import { HostConfigStore, type CredentialApiKeyRecord } from '../src/host/config-store.ts'

test('HostConfigStore persists non-secret config via configEditor and keeps key isolated in credentials', async () => {
  let savedEntry: Record<string, unknown> = { ...DEFAULT_CONFIG }
  let storedRecord: CredentialApiKeyRecord | undefined

  const store = new HostConfigStore({
    getConfig: () => savedEntry as unknown as typeof DEFAULT_CONFIG,
    setLocalFallback: (next) => { savedEntry = { ...next } },
    getEntry: () => ({ id: 'language-learning' }),
    getConfigEditor: () => ({
      async edit(_entry, updater) {
        savedEntry = updater(savedEntry)
      },
    }),
    getCredentials: () => ({
      async readRecord() { return storedRecord },
      async describeRecord() {
        return storedRecord
          ? { configured: true, kind: 'api-key', masked: 'abc••••xyz', writable: true }
          : { configured: false, writable: true }
      },
      async modifyRecord(_key, mutate) {
        storedRecord = await mutate(storedRecord)
        return storedRecord
      },
      async deleteRecord() {
        storedRecord = undefined
      },
    }),
  })

  const saveKeyRes = await store.saveAzureKey('super-secret-azure-key-12345')
  assert.equal(saveKeyRes.ok, true)
  const status = await store.getCredentialStatus()
  assert.equal(status.configured, true)
  assert.equal(status.masked, 'abc••••xyz')
  assert.ok(!JSON.stringify(status).includes('super-secret-azure-key-12345'))
  assert.equal(await store.readAzureKey(), 'super-secret-azure-key-12345')

  const updateRes = await store.updateConfig({ azureRegion: 'eastasia', composerInsertMode: 'replace' })
  assert.equal(updateRes.ok, true)
  assert.equal(store.currentConfig().azureRegion, 'eastasia')
  assert.equal(store.currentConfig().composerInsertMode, 'replace')

  await store.clearAzureKey()
  assert.equal((await store.getCredentialStatus()).configured, false)
})

test('HostConfigStore reports readonly cleanly when configEditor is absent', async () => {
  const store = new HostConfigStore({
    getConfig: () => DEFAULT_CONFIG,
    getEntry: () => undefined,
    getConfigEditor: () => undefined,
    getCredentials: () => undefined,
  })
  assert.equal(store.isConfigWritable(), false)
  const res = await store.updateConfig({ azureRegion: 'westus2' })
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.code, 'config_readonly')
})

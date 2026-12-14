import { create } from 'zustand'
import type { ScConnectionCheck, ScConnectionConfig, ScConnectionState } from '../../shared/scConnection'
import { useUi } from './ui'

type ConnectionStore = {
  state?: ScConnectionState
  busy: boolean
  revision: number
  result?: ScConnectionCheck
  checkedAt?: number
  error?: string
}

export const useScConnection = create<ConnectionStore>(() => ({ busy: false, revision: 0 }))

export async function loadScConnection() {
  const { revision, busy } = useScConnection.getState()
  if (busy) return
  const state = await window.api.invoke('sc:connection').catch(() => undefined)
  if (state && useScConnection.getState().revision === revision && !useScConnection.getState().busy) useScConnection.setState({ state })
}

export async function setScConnection(config?: ScConnectionConfig) {
  if (useScConnection.getState().busy) return
  useScConnection.setState({ busy: true, error: undefined, result: undefined })
  try {
    if (config) {
      const state = await window.api.invoke('sc:connection', config)
      useScConnection.setState({ state })
    }
    const result = await window.api.invoke('sc:checkConnection')
    useScConnection.setState((s) => ({ result, checkedAt: Date.now(), revision: s.revision + 1 }))
    if (config && result.catalog && result.audio) useUi.getState().toast('SoundCloud подключён')
    if (config && (!result.catalog || (!result.audio && result.audioTested !== false))) {
      useUi.getState().toast(result.catalog ? 'Поиск работает, но звук не загрузился' : 'SoundCloud не ответил. Проверь подключение', { label: 'Настроить', run: openScSettings })
    }
  } catch (e) {
    const error = (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    useScConnection.setState({ error })
    useUi.getState().toast(error)
  } finally { useScConnection.setState({ busy: false }) }
}

export function openScSettings() {
  useUi.setState({ soundCloudSettings: true })
  useUi.getState().go('settings')
}

import { useEffect, useState } from 'react'
import type { Track } from '../../shared/types'
import { useSettings } from '../store/settings'
import { useUi } from '../store/ui'

import { commentAt, type C } from './commentAt'
const cache = new Map<string, C[]>()
const pending = new Map<string, Promise<C[]>>()

/** Комментарии SoundCloud по ходу трека — всплывают над волной, как на сайте. Выключаются в настройках. */
export function ScComments({ track, pos }: { track: Track; pos: number }) {
  const on = useSettings((s) => s.settings?.scComments ?? true)
  const idle = useUi((s) => s.idlePlayback !== null)
  const [result, setResult] = useState<{ trackId: string; comments: C[] }>()
  useEffect(() => {
    if (!on || idle || track.src !== 'sc' || cache.has(track.id)) return
    let alive = true
    let request = pending.get(track.id)
    if (!request) {
      request = window.api.invoke('sc:comments', track).then((comments) => {
        const list = comments ?? []
        cache.set(track.id, list)
        return list
      }).finally(() => pending.delete(track.id))
      pending.set(track.id, request)
    }
    void request.then((comments) => { if (alive) setResult({ trackId: track.id, comments }) }).catch(() => {})
    return () => { alive = false }
  }, [track, on, idle])
  if (!on || track.src !== 'sc') return null
  const list = result?.trackId === track.id ? result.comments : cache.get(track.id) ?? []
  const c = commentAt(list, pos)
  return (
    <div className="sccom nodrag" aria-live="polite">
      {c && <div className="bubble" key={c.at + c.user}><b>{c.user}</b>{c.text}</div>}
    </div>
  )
}

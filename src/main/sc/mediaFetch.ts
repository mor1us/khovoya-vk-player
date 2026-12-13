import { net, type Session } from 'electron'
import { Readable } from 'node:stream'

/** В Electron 33 fetch с ручным редиректом отменяет запрос. Берём Location из события net.request. */
export function scMediaFetch(session: Session, url: string, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    init?.signal?.throwIfAborted()
    const request = net.request({ url, session, method: init?.method, redirect: 'manual', credentials: 'omit' })
    let stream: Readable | undefined
    const abort = () => {
      stream?.destroy(new Error('Запрос отменён'))
      request.abort()
      reject(init?.signal?.reason)
    }
    init?.signal?.addEventListener('abort', abort, { once: true })
    request.once('close', () => init?.signal?.removeEventListener('abort', abort))
    for (const [name, value] of new Headers(init?.headers)) request.setHeader(name, value)
    request.once('error', reject)
    request.once('redirect', (status, _method, location) => {
      resolve(new Response(null, { status, headers: { Location: location } }))
      request.abort()
    })
    request.once('response', (incoming) => {
      try {
        const headers = new Headers()
        for (const [name, value] of Object.entries(incoming.headers)) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
        const status = incoming.statusCode
        const noBody = init?.method === 'HEAD' || status === 204 || status === 205 || status === 304
        stream = incoming as unknown as Readable
        if (noBody) stream.resume()
        const body = noBody ? null : Readable.toWeb(stream) as ReadableStream<Uint8Array>
        resolve(new Response(body, { status, headers }))
      } catch (e) { request.abort(); reject(e) }
    })
    request.end()
  })
}

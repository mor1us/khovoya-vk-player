import { create } from 'zustand'
import type { Track, WaveMode, WaveProfile } from '../../shared/types'
import { applyReaction, decayArtists, emptyProfile, reactionFor, seedsFor, undoDislike, type Reaction } from '../wave/profile'
import { blend, pickBatch, uniqueByKey, waitForWavePair } from '../wave/picker'
import { cryptoRandom, fisherYates } from '../player/shuffle'
import { useLibrary } from './library'
import { useSc } from './sc'
import { applyTune, artistLangMap, matchLangs, modeFor, normalizeTune, tuneBoost, tuneQueries, type WaveTune } from '../wave/tune'
import { player } from './playerInstance'
import { useUi } from './ui'
import { trackKey } from '../../shared/match'
import { readJson, writeJson } from './json'
import { useStats } from './stats'
import { useLocalArtists } from './localArtists'
import { useArtistSubscriptions, type ArtistService } from './artistSubscriptions'
import { isPhone } from '../ui/layout'
import { artistKey } from '../wave/profile'
import type { PlayerDeps, PlayerState } from './player'

export type WaveKind = 'vk' | 'sc' | 'both'

type Wave = {
  mode: WaveMode
  tune: WaveTune
  setTune(t: WaveTune): void
  profile: WaveProfile
  loading: boolean
  /** Какая из Волн сейчас собирается: ВК, SoundCloud или обе вперемешку. */
  loadingKind: WaveKind | null
  startKind(kind: WaveKind): Promise<void>
  setMode(m: WaveMode): void
  load(): Promise<void>
  start(mode?: WaveMode): Promise<void>
  react(t: Track, r: Reaction): void
  like(t: Track): Promise<void>
  /** Сердечко в плеере: лайк ↔ снять лайк. */
  toggleLike(t: Track): Promise<string>
  isLiked(t: Track): boolean
  dislike(t: Track): Promise<void>
  undislike(t: Track): void
}

const recent = (): string[] => readJson<string[]>('recent', [])
const recentKeys = (): string[] => readJson<string[]>('recentKeys', [])

function followedNames(source: ArtistService): string[] {
  if (isPhone()) return useLocalArtists.getState().artists.filter((artist) => artist.source === source).map((artist) => artist.name)
  const account = source === 'vk' ? useUi.getState().session?.userId : useSc.getState().me?.id
  if (!account) return []
  const subscriptions = useArtistSubscriptions.getState()
  const current = subscriptions[source]
  void subscriptions.load(source, account).catch(() => {})
  return current?.account === account ? (current.artists ?? []).map((artist) => artist.name) : []
}

function saveProfile(profile: WaveProfile) {
  useWave.setState({ profile })
  void window.api.invoke('wave:set', profile).catch(() => {})
}

function removeSeed(t: Track) {
  const profile = useWave.getState().profile
  if (!profile.seeds.includes(t.id)) return
  saveProfile({ ...profile, seeds: profile.seeds.filter((id) => id !== t.id) })
}

const readTune = (): WaveTune => normalizeTune(readJson<unknown>('waveTune', null))
const startTune = readTune()

/** Сколько очков даёт источник: персональные подборки ВК и свежее у любимых артистов ценнее общего поиска. */
const SRC = { daily: 4, fresh: 3, recSeed: 3, rec: 2, mood: 1, mine: 0 } as const

/** Треки персональных подборок ВК («Для вас», «Открытия», «Новинки», «Плейлисты дня») — держим 30 минут. */
let algo: { at: number; blocks: NonNullable<ReturnType<typeof useLibrary.getState>['forYou']>; tracks: Track[] } | null = null
async function algoTracks(): Promise<Track[]> {
  await useLibrary.getState().loadForYou()
  const blocks = useLibrary.getState().forYou
  if (!blocks) return []
  if (algo?.blocks === blocks && Date.now() - algo.at < 30 * 60_000) return algo.tracks
  const pls = blocks.flatMap((b) => b.playlists)
    .filter((p) => /для вас|открыти|новинк|плейлист\s*дня/i.test(p.title)).slice(0, 8)
  const res = await Promise.allSettled(pls.map((p) => window.api.invoke('vk:playlistTracks', p)))
  if (blocks !== useLibrary.getState().forYou) return []
  const tracks = res.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  if (res.every((r) => r.status === 'fulfilled')) algo = { at: Date.now(), blocks, tracks }
  return tracks
}

/** Любимые артисты: по реакциям в Волне, а если их мало — по «Моей музыке». */
function topArtists(profile: WaveProfile, mine: Track[], n: number): string[] {
  const fromWave = Object.entries(profile.artists).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).map(([a]) => a)
  const cnt = new Map<string, number>()
  for (const t of mine.slice(0, 500)) cnt.set(t.artist, (cnt.get(t.artist) ?? 0) + 1)
  const fromMine = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a.toLowerCase())
  return [...new Set([...fromWave, ...fromMine])].slice(0, n)
}

/** found — сколько ВК нашёл нового, не считая подмешанной своей музыки. */
type Pool = { cands: Track[]; source: Map<string, number>; moodHits: Set<string>; found: number; artists: Map<string, boolean> }

/**
 * Кандидаты Волны ВК. Источники:
 *  1) персональные подборки ВК (Для вас, Открытия, Новинки, Плейлисты дня),
 *  2) рекомендации ВК — общие и «похожее на» твои лайки (под выбранный язык),
 *  3) свежие треки твоих любимых артистов (сначала новые),
 *  4) поиск по настроению,
 *  5) твоя музыка — только для «Знакомого» и для микса.
 */
async function vkPool(profile: WaveProfile, tune: WaveTune, mode: WaveMode): Promise<Pool> {
  const mine = await useLibrary.getState().loadMine()
  const mineArtists = artistLangMap(mine)
  const byId = new Map(mine.map((t) => [t.id, t]))
  const lang = tune.lang
  // зёрна для «похожего»: твои лайки, а при выбранном языке — только подходящие под него
  let seeds = seedsFor(profile, cryptoRandom).filter((id) => !id.startsWith('sc_'))
  if (lang.length) {
    seeds = seeds.filter((id) => { const t = byId.get(id); return !t || matchLangs(t, lang, mineArtists) })
    if (seeds.length < 3) {
      const fit = mine.slice(0, 400).filter((t) => matchLangs(t, lang, mineArtists))
      for (let i = 0; i < 4 && fit.length; i++) seeds.push(fit.splice(Math.floor(cryptoRandom() * fit.length), 1)[0].id)
    }
  }
  const cur = player.getState().current
  if (cur && cur.src !== 'sc' && !seeds.includes(cur.id) && (!lang.length || matchLangs(cur, lang, mineArtists))) seeds.unshift(cur.id)
  // любимые артисты под выбранный язык — у них берём свежее
  const followed = followedNames('vk')
  let top = [...new Set([...followed, ...topArtists(profile, mine, 12)])].slice(0, 12)
  const words = lang.filter((l) => l !== 'none')
  if (words.length) top = top.filter((a) => { const ru = mineArtists.get(a); return ru === undefined || words.some((w) => (w === 'ru') === ru) })
  const qs = tuneQueries(tune, top)
  const list = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : null)
  const [general, bySeed, daily, searched] = await Promise.all([
    window.api.invoke('vk:recommendations', undefined, 100).catch(() => [] as Track[]),
    Promise.allSettled(seeds.slice(0, 5).map((s) => window.api.invoke('vk:recommendations', s, 40))),
    algoTracks().catch(() => [] as Track[]),
    Promise.allSettled(qs.map((x) => window.api.invoke('vk:search', x.q, 0, x.byDate).then((r) => ({ x, tracks: r.tracks.slice(0, x.byDate ? 15 : 30) }))))
  ])
  const source = new Map<string, number>()
  const moodHits = new Set<string>()
  const cands: Track[] = []
  const add = (ts: Track[], q: number) => { for (const t of ts) { cands.push(t); source.set(t.id, Math.max(source.get(t.id) ?? -9, q)) } }
  add(daily, SRC.daily)
  add(bySeed.flatMap((r) => list(r) ?? []), SRC.recSeed)
  add(general, SRC.rec)
  for (const r of searched) {
    const v = list(r); if (!v) continue
    const isArtist = top.includes(v.x.q)
    add(v.tracks, isArtist ? SRC.fresh : SRC.mood)
    if (!isArtist) v.tracks.forEach((t) => moodHits.add(t.id))
  }
  if (!cands.length) { // рекомендации ВК недоступны — свежее у любимых артистов
    const s = await Promise.allSettled(top.slice(0, 4).map((a) => window.api.invoke('vk:search', a, 0, true)))
    add(s.flatMap((r) => list(r)?.tracks.slice(0, 15) ?? []), SRC.fresh)
  }
  const found = cands.length // что ВК нашёл нового — до того, как подмешали твою музыку
  if (mode !== 'new') { // своя музыка: для микса — случайная выборка, чтобы не тянуть одно старьё
    const own = mode === 'fav' ? mine : fisherYates(mine, cryptoRandom).slice(0, 300)
    add(own, SRC.mine)
  }
  return { cands, source, moodHits, found, artists: artistLangMap([...mine, ...cands]) }
}

const FALLBACK_SC = ['phonk', 'lofi hip hop', 'indie', 'hyperpop', 'drill', 'chill beats', 'russian rap', 'slowed reverb']

/** Кандидаты SoundCloud: похожие на твои лайки SC и текущий трек, любимые артисты, настройки Волны. */
async function scCandidates(profile: WaveProfile, tune: WaveTune): Promise<{ cands: Track[]; extra: Set<string>; likes: Track[]; found: number }> {
  const likes = await useSc.getState().load()
  const cur = player.getState().current
  const seeds = fisherYates(likes, cryptoRandom).slice(0, 4)
  if (cur?.src === 'sc' && !seeds.some((t) => t.id === cur.id)) seeds.unshift(cur)
  const followed = followedNames('sc')
  let top = [...new Set([...followed, ...Object.entries(profile.artists).sort((a, b) => b[1] - a[1]).map(([a]) => a)])].slice(0, 8)
  if (!top.length) { // новичок: берём артистов из «Моей музыки»
    const cnt = new Map<string, number>()
    for (const t of useLibrary.getState().mine.slice(0, 300)) cnt.set(t.artist, (cnt.get(t.artist) ?? 0) + 1)
    top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([a]) => a)
  }
  const qs = tuneQueries(tune, [])
  const [rel, byArtist, byTune] = await Promise.all([
    Promise.allSettled(seeds.map((t) => window.api.invoke('sc:related', t))),
    Promise.allSettled((top.length ? top : fisherYates(FALLBACK_SC, cryptoRandom).slice(0, 3)).map((a) => window.api.invoke('sc:search', a))),
    Promise.allSettled(qs.map((x) => window.api.invoke('sc:search', x.q)))
  ])
  const ok = (r: PromiseSettledResult<Track[]>[]) => r.flatMap((x) => (x.status === 'fulfilled' ? x.value : []))
  const tuned = ok(byTune)
  const found = [...tuned, ...ok(rel), ...ok(byArtist)]
  return { cands: [...found, ...likes], extra: new Set(tuned.map((t) => t.id)), likes, found: found.length }
}

async function scBatch(mode: WaveMode, profile: WaveProfile, size = 20, tune: WaveTune = useWave.getState().tune): Promise<Track[]> {
  const { cands, extra, likes, found } = await scCandidates(profile, tune)
  // SoundCloud промолчал (нет связи, устарел вход) — лучше ничего, чем пачка собственных лайков
  if (!found && mode !== 'fav') return []
  const queued = new Set(player.getState().queue?.list().map((t) => t.id) ?? [])
  const now = Date.now()
  const artists = artistLangMap(cands)
  const pool = applyTune(cands.filter((t) => !queued.has(t.id) && t.duration < 15 * 60), tune, now, size, artists)
  const source = new Map(cands.map((t) => [t.id, extra.has(t.id) ? 1 : 2]))
  const followedArtists = new Set(followedNames('sc').map(artistKey))
  return pickBatch({ candidates: pool, mine: new Set(likes.map((t) => t.id)), mineKeys: likes.map(trackKey), mode, profile, recent: recent(), recentKeys: recentKeys(), now, rnd: cryptoRandom, size, followedArtists, boost: (t) => tuneBoost(t, tune, { now, moodHits: extra, source }) })
}

async function collect(kind: WaveKind, size: number): Promise<Track[]> {
  const w = useWave.getState()
  if (kind === 'sc') return scBatch(w.mode, w.profile, size)
  if (kind === 'both') {
    // просим у каждой стороны целую пачку и режем после сплетения: если одна промолчала, вторая закроет всю Волну
    const [v, c] = await waitForWavePair([batch(w.mode, w.profile, size * 2), scBatch(w.mode, w.profile, size * 2)], size)
    return uniqueByKey(blend(v, c, cryptoRandom), trackKey).slice(0, size)
  }
  return batch(w.mode, w.profile, size)
}

export const kindOf = (source: string): WaveKind => (source === 'wave:sc' ? 'sc' : source === 'wave:both' ? 'both' : 'vk')

async function batch(mode: WaveMode, profile: WaveProfile, size = 20, tune: WaveTune = useWave.getState().tune): Promise<Track[]> {
  const pool = await vkPool(profile, tune, mode)
  // ВК не дал ничего нового — Волна из твоей же музыки это не Волна, лучше честно сказать «пусто»
  if (!pool.found && mode !== 'fav') return []
  // «Моя музыка» читается только после vkPool: он сам её дожидается, а до того список пустой
  const mineTracks = useLibrary.getState().mine
  const mine = new Set(mineTracks.map((t) => t.id))
  const queued = new Set(player.getState().queue?.list().map((t) => t.id) ?? [])
  const now = Date.now()
  const cand = applyTune(pool.cands.filter((t) => !queued.has(t.id) && t.duration < 15 * 60), tune, now, size, pool.artists)
  const followedArtists = new Set(followedNames('vk').map(artistKey))
  return pickBatch({ candidates: cand, mine, mineKeys: mineTracks.map(trackKey), mode, profile, recent: recent(), recentKeys: recentKeys(), now, rnd: cryptoRandom, size, followedArtists, boost: (t) => tuneBoost(t, tune, { now, moodHits: pool.moodHits, source: pool.source }) })
}

export const useWave = create<Wave>((set, get) => ({
  mode: modeFor(startTune),
  tune: startTune,
  setTune(t) { writeJson('waveTune', t); set({ tune: t, mode: modeFor(t) }) },
  profile: emptyProfile(),
  loading: false,
  loadingKind: null,
  async startKind(kind) {
    if (kind === 'vk') return get().start()
    set({ loadingKind: kind })
    try {
        const b = await collect(kind, 20)
      if (!b.length) {
        const st = await window.api.invoke('sc:status').catch(() => ({ ok: true } as { ok: boolean; message?: string }))
        throw new Error(!st.ok && st.message ? st.message : kind === 'sc' ? 'SoundCloud сейчас ничего не отдал. Попробуй ещё раз чуть позже' : 'Не получилось собрать Волну')
      }
        useStats.getState().fromWave(b.map((track) => track.id))
      await player.getState().playList(b, b[0].id, `wave:${kind}`)
    } finally { set({ loadingKind: null }) }
  },
  setMode(m) { set({ mode: m }) },
  async load() {
    try {
      // вкус стареет и просто от времени: если месяц не слушал, веса приходят уже ослабшими
      const p = (await window.api.invoke('wave:get')) ?? emptyProfile()
      const now = Date.now()
      set({ profile: { ...p, artists: decayArtists(p.artists ?? {}, p.at ?? 0, now), at: now } })
    } catch { /* пустой профиль */ }
  },
  async start(mode) {
    const m = mode ?? get().mode
    set({ loading: true, loadingKind: 'vk' })
    try {
      const b = await batch(m, get().profile)
      if (!b.length) throw new Error('Не получилось собрать Волну. Попробуй ещё раз чуть позже')
      useStats.getState().fromWave(b.map((t) => t.id))
      await player.getState().playList(b, b[0].id, `wave:${m}`)
    } finally { set({ loading: false, loadingKind: null }) }
  },
  react(t, r) {
    if (r === 'finished' || r === 'earlySkip' || r === 'midSkip') useStats.getState().reacted(t.id, r === 'finished' ? 'done' : 'skip')
    const profile = applyReaction(get().profile, t, r, Date.now())
    saveProfile(profile)
  },
  async like(t) {
    if (t.src === 'sc') {
      if (!useSc.getState().isLiked(t.id) && await useSc.getState().toggle(t)) get().react(t, 'like')
      return
    }
    if (!useLibrary.getState().isMine(t.id)) {
      await window.api.invoke('vk:add', t)
      useLibrary.getState().setMine([t, ...useLibrary.getState().mine])
      get().react(t, 'like')
    }
  },
  isLiked(t) { return t.src === 'sc' ? useSc.getState().isLiked(t.id) : useLibrary.getState().isMine(t.id) },
  async toggleLike(t) {
    const lib = useLibrary.getState()
    if (t.src === 'sc') { // в ВК не добавить — лайк живёт в «Моё · SoundCloud»
      const on = await useSc.getState().toggle(t)
      if (on) get().react(t, 'like')
      else removeSeed(t)
      return on ? 'Добавлено в «Моё · SoundCloud»' : 'Убрано из «Моё · SoundCloud»'
    }
    if (lib.isMine(t.id)) {
      await window.api.invoke('vk:remove', t)
      lib.setMine(lib.mine.filter((x) => x.id !== t.id))
      removeSeed(t)
      return 'Убрано из твоей музыки'
    }
    await get().like(t)
    return 'Добавлено в твою музыку'
  },
  async dislike(t) {
    get().react(t, 'dislike')
    player.getState().removeOtherCopies(t)
    if (player.getState().current?.id === t.id) await player.getState().next()
  },
  undislike(t) {
    const profile = undoDislike(get().profile, t)
    saveProfile(profile)
  }
}))

/** Подключение Волны к плееру: реакции при смене трека и подгрузка, когда очередь кончается. */
export function bindWave(loadBatch = (kind: WaveKind) => collect(kind, 20), playback: Pick<typeof player, 'getState'> = player) {
  const inFlight = new WeakSet<NonNullable<PlayerState['queue']>>()
  const onTrackChange: NonNullable<PlayerDeps['onTrackChange']> = (prev, _next, info) => {
    if (!prev || !info.source.startsWith('wave:')) return
    if (useWave.getState().profile.banned.includes(prev.id) || (useWave.getState().profile.bannedKeys ?? []).includes(trackKey(prev))) return
    // В свёрнутом окне музыка играет сама — это не выбор, вес артисту за это не идёт
    const r = reactionFor(prev, { ...info, background: useUi.getState().background })
    if (r) useWave.getState().react(prev, r)
  }
  return {
    onTrackChange,
    async onQueueLow(remaining: number) {
      const { source, queue } = playback.getState()
      if (!queue || !source.startsWith('wave:') || remaining > 5 || inFlight.has(queue)) return
      inFlight.add(queue)
      try {
        const tracks = await loadBatch(kindOf(source))
        const current = playback.getState()
        if (current.queue === queue && tracks.length) {
          current.append(tracks)
          useStats.getState().fromWave(tracks.map((track) => track.id))
        }
      } catch {
        void window.api.invoke('app:log', `волна: не удалось пополнить очередь (${kindOf(source)})`).catch(() => {})
      } finally { inFlight.delete(queue) }
    }
  }
}


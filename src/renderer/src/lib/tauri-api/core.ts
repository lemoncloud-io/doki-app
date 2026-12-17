// Tauri 판 어댑터 공용 — 백엔드 판별·이벤트 구독·부팅 값. 렌더러에서 @tauri-apps/api 를 부르는 곳은 이 폴더뿐이다.
import { listen } from '@tauri-apps/api/event'
import type { BootState } from '../../../../shared/ipc/bindings'

declare global {
  interface Window {
    /** Tauri 판 창을 만들 때 Rust 가 심는 첫 페인트 값(src-tauri state.rs boot_script) */
    __DOKI_BOOT__?: BootState
  }
}

/** Tauri webview 안인가 — 시험(jsdom)·일반 브라우저에는 없다 */
export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/** 이름마다 창이 뜨자마자 붙인 듣기 — 첫 구독 전에 온 푸시는 held 에 모은다(listenEarly) */
type Hub = { held: unknown[] | null; listeners: Set<(payload: unknown) => void> }
const hubs = new Map<string, Hub>()
/** 첫 구독을 기다리며 모아 두는 상한 — 아무도 구독하지 않는 푸시가 쌓이지 않게 오래된 것부터 버린다 */
const HELD_MAX = 100

/**
 * 창이 뜨자마자 푸시를 듣기 시작한다(install.ts) — 어댑터 몸통은 첫 화면 묶음 밖이라 그 구독은 몸통이 온 뒤에야 붙는다.
 * 그 사이 온 푸시(창을 연 직후의 AI 실행 요청·보관함 변경)를 잃지 않게 모아 두었다가 그 이름의 첫 구독에 넘긴다.
 * 그 뒤로는 이 듣기가 구독들에 나눠 준다
 */
export const listenEarly = (events: readonly string[]): void => {
  for (const event of events) {
    if (hubs.has(event)) continue
    const hub: Hub = { held: [], listeners: new Set() }
    hubs.set(event, hub)
    listen(event, (e) => {
      if (hub.held === null) {
        for (const listener of hub.listeners) listener(e.payload)
        return
      }
      hub.held.push(e.payload)
      if (hub.held.length > HELD_MAX) hub.held.shift()
    }).catch((err: unknown) => console.error(`[tauri-api] listen ${event} failed`, err))
  }
}

/**
 * main 푸시 구독 — AppApi 의 on* 는 해제 함수를 바로 돌려줘야 한다. Tauri listen 은 비동기라
 * 등록이 끝나기 전에 해제되면 등록되는 즉시 푼다
 */
export const subscribe = <T>(event: string, listener: (payload: T) => void): (() => void) => {
  const hub = hubs.get(event)
  if (hub !== undefined) {
    const take = listener as (payload: unknown) => void
    hub.listeners.add(take)
    // 첫 구독이 모아 둔 푸시를 받아 간다 — 그 뒤로는 모으지 않는다
    if (hub.held !== null) {
      const held = hub.held
      hub.held = null
      for (const payload of held) take(payload)
    }
    return () => {
      hub.listeners.delete(take)
    }
  }
  let stopped = false
  let unlisten: (() => void) | undefined
  listen<T>(event, (e) => {
    if (!stopped) listener(e.payload)
  })
    .then((fn) => {
      if (stopped) fn()
      else unlisten = fn
    })
    .catch((e: unknown) => console.error(`[tauri-api] listen ${event} failed`, e))
  return () => {
    stopped = true
    unlisten?.()
  }
}

export const bootState = (): BootState | undefined => window.__DOKI_BOOT__

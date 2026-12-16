// 창이 뜨자마자 붙인 듣기 — 어댑터 몸통이 오기 전에 온 푸시를 그 이름의 첫 구독에 넘긴다
import { describe, expect, it, vi } from 'vitest'

type Handler = (e: { payload: unknown }) => void
const handlers = new Map<string, Handler>()
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (event: string, handler: Handler) => {
    handlers.set(event, handler)
    return () => handlers.delete(event)
  }
}))

const { listenEarly, subscribe } = await import('./core')

const emit = (event: string, payload: unknown): void => handlers.get(event)?.({ payload })
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('listenEarly', () => {
  it('첫 구독 전에 온 푸시를 순서대로 넘기고, 그 뒤로는 구독들에 바로 준다', async () => {
    listenEarly(['launch:event'])
    await tick()
    emit('launch:event', 'a')
    emit('launch:event', 'b')
    const first: unknown[] = []
    const second: unknown[] = []
    const offFirst = subscribe('launch:event', (p) => first.push(p))
    subscribe('launch:event', (p) => second.push(p))
    expect(first).toEqual(['a', 'b'])
    expect(second).toEqual([])
    emit('launch:event', 'c')
    expect(first).toEqual(['a', 'b', 'c'])
    expect(second).toEqual(['c'])
    offFirst()
    emit('launch:event', 'd')
    expect(first).toEqual(['a', 'b', 'c'])
    expect(second).toEqual(['c', 'd'])
  })

  it('아무도 구독하지 않는 푸시는 상한만큼만 모은다 — 오래된 것부터 버린다', async () => {
    listenEarly(['wiki:changed'])
    await tick()
    for (let i = 0; i < 150; i++) emit('wiki:changed', i)
    const got: unknown[] = []
    subscribe('wiki:changed', (p) => got.push(p))
    expect(got).toHaveLength(100)
    expect(got[0]).toBe(50)
  })
})

// @vitest-environment jsdom
// window.api 의 겉 — 어댑터 몸통을 받기 전에 부른 것도 받은 뒤 그대로 잇는다. 부팅 값은 기다리지 않는다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppApi } from '../../../../shared/ipc-contract'
import { createLazyApi, withDictionary } from './lazy-api'

const deferred = <T>(): {
  promise: Promise<T>
  resolve: (v: T) => void
  reject: (e: Error) => void
} => {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createLazyApi', () => {
  it('부팅 값은 몸통을 받기 전에도 바로 답한다', () => {
    const api = createLazyApi(() => new Promise<AppApi>(() => undefined))
    expect(api.initialTheme()).toBe('light')
    expect(api.initialLanguage()).toBe('ko')
  })

  it('받기 전에 부른 메서드는 받은 뒤 같은 인자로 부르고 결과를 돌려준다', async () => {
    const body = deferred<AppApi>()
    const api = createLazyApi(() => body.promise)
    const readDoc = vi.fn(async (rel: string) => `body of ${rel}`)
    const result = (api as unknown as { readDoc: (rel: string) => Promise<string> }).readDoc('a.md')
    body.resolve({ readDoc } as unknown as AppApi)
    await expect(result).resolves.toBe('body of a.md')
    expect(readDoc).toHaveBeenCalledWith('a.md')
  })

  it('구독은 해제 함수를 바로 돌려주고 받은 뒤 구독한다 — 받기 전에 해제하면 구독하지 않는다', async () => {
    const body = deferred<AppApi>()
    const api = createLazyApi(() => body.promise)
    const off = vi.fn()
    const onWikiChanged = vi.fn(() => off)
    const kept = api.onWikiChanged(() => undefined)
    const dropped = api.onWikiChanged(() => undefined)
    expect(typeof kept).toBe('function')
    dropped()
    body.resolve({ onWikiChanged } as unknown as AppApi)
    await tick()
    expect(onWikiChanged).toHaveBeenCalledTimes(1)
    kept()
    expect(off).toHaveBeenCalledTimes(1)
  })

  it('몸통을 못 받으면 부른 쪽이 거절을 받고, 다음 부름이 다시 받는다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const getAppInfo = vi.fn(async () => ({ version: '1' }))
    const load = vi
      .fn<() => Promise<AppApi>>()
      .mockRejectedValueOnce(new Error('chunk gone'))
      .mockResolvedValue({ getAppInfo } as unknown as AppApi)
    const api = createLazyApi(load)
    await expect(api.getAppInfo()).rejects.toThrow('chunk gone')
    await expect(api.getAppInfo()).resolves.toEqual({ version: '1' })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('await window.api 가 then 을 찾지 않는다', () => {
    const api = createLazyApi(() => new Promise<AppApi>(() => undefined))
    expect((api as unknown as { then?: unknown }).then).toBeUndefined()
  })

  it('사전의 나머지 영역을 못 받아도 몸통은 잇는다 — 첫 화면의 부름이 막히지 않는다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const getAppInfo = vi.fn(async () => ({ version: '1' }))
    const api = createLazyApi(
      withDictionary(
        async () => ({ getAppInfo }) as unknown as AppApi,
        () => Promise.reject(new Error('dictionary gone'))
      )
    )
    await expect(api.getAppInfo()).resolves.toEqual({ version: '1' })
  })

  it('사전을 받는 중이면 몸통을 쓰기 전에 기다린다', async () => {
    const dictionary = deferred<void>()
    const getAppInfo = vi.fn(async () => ({ version: '1' }))
    const api = createLazyApi(
      withDictionary(
        async () => ({ getAppInfo }) as unknown as AppApi,
        () => dictionary.promise
      )
    )
    const result = api.getAppInfo()
    await tick()
    expect(getAppInfo).not.toHaveBeenCalled()
    dictionary.resolve()
    await expect(result).resolves.toEqual({ version: '1' })
  })
})

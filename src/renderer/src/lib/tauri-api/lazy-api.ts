// window.api 의 겉 — 어댑터 몸통(도메인 어댑터·실패 종류 → 사전 문장, ./index)은 첫 화면 묶음 밖에서 받는다.
// 창이 뜨자마자 받기 시작하고, 받기 전에 부른 메서드는 받은 뒤 그대로 부른다:
// - promise 를 돌려주는 메서드 — 받은 뒤 부른 결과를 돌려준다. 몸통을 못 받으면 그 오류로 거절하고, 다음 부름이 다시 받는다
// - 구독(on*) — 해제 함수는 바로 돌려주고 받은 뒤 구독한다(받기 전에 해제하면 구독하지 않는다)
// - 부팅 값(initialTheme·initialLanguage) — 받기를 기다리지 않고 바로 답한다(boot-api.ts)
import type { AppApi } from '../../../../shared/ipc-contract'
import { bootApi } from './boot-api'

type Method = (...args: unknown[]) => unknown

/**
 * 몸통과 사전의 나머지 영역을 같이 기다린다 — 어댑터가 실패를 사전 문장으로 바꿀 때 그 영역을 읽는다.
 * 사전을 못 받아도 몸통은 잇는다: 보관함 읽기·설정 같은 부름은 사전 없이 돈다. 그때 사전을 쓰는 실패 문장만 흐트러지고,
 * 사전은 처음 쓸 때 받는 화면(lazyPart)이 다시 받는다
 */
export const withDictionary =
  (load: () => Promise<AppApi>, dictionary: () => Promise<void>) => (): Promise<AppApi> =>
    Promise.all([
      load(),
      dictionary().catch((e: unknown) =>
        console.warn('[tauri-api] adapters run without the rest of the dictionary', e)
      )
    ]).then(([api]) => api)

export const createLazyApi = (load: () => Promise<AppApi>): AppApi => {
  let api: AppApi | null = null
  let loading: Promise<AppApi> | null = null
  const receive = (): Promise<AppApi> => {
    loading ??= load().then(
      (loaded) => (api = loaded),
      (e: unknown) => {
        loading = null
        throw e
      }
    )
    return loading
  }
  const method = (loaded: AppApi, key: string): Method =>
    (loaded as unknown as Record<string, Method>)[key]!

  const subscribeLater =
    (key: string) =>
    (...args: unknown[]): (() => void) => {
      let off: (() => void) | null = null
      let gone = false
      receive().then(
        (loaded) => {
          if (!gone) off = method(loaded, key)(...args) as () => void
        },
        // 못 받은 구독은 다시 붙이지 않는다 — 몸통을 못 받으면 같은 창에서 다른 부름도 실패하고, 다시 열면 새로 받는다.
        // 몸통이 오기 전에 난 이벤트도 다시 보내지 않는다(예전 구독도 Tauri listen 이 붙기 전 이벤트는 받지 못했다)
        (e: unknown) => console.error(`[tauri-api] could not subscribe ${key}`, e)
      )
      return () => {
        gone = true
        off?.()
      }
    }
  // 받기 전에 부른 결과는 다음 태스크에서 정착시킨다(몇 ms) — 몸통 import 뒤 마이크로태스크 사슬에서 정착한 약속을
  // 웹뷰 밖에서 기다리는 쪽(CDP awaitPromise — 시험 도구의 evaluate)이 "수거됨"으로 잃는다(2026-12-16 실측: 8/8 → 0/8).
  // 앱 안에서 기다리는 쪽에는 차이가 없다
  const callLater =
    (key: string) =>
    (...args: unknown[]): Promise<unknown> =>
      new Promise((resolve, reject) => {
        receive()
          .then((loaded) => method(loaded, key)(...args))
          .then(
            (value) => setTimeout(() => resolve(value)),
            (reason: unknown) => setTimeout(() => reject(reason))
          )
      })

  // 창이 뜨자마자 받기 시작한다 — 첫 부름을 기다리지 않는다. 못 받으면 부른 쪽이 거절을 받고 다음 부름이 다시 받는다
  receive().catch((e: unknown) => console.error('[tauri-api] could not load the adapters', e))

  const later = new Map<string, Method>()
  return new Proxy({} as AppApi, {
    get: (_, key) => {
      // await window.api 가 then 을 찾지 않게
      if (typeof key !== 'string' || key === 'then') return undefined
      if (key in bootApi) return bootApi[key as keyof typeof bootApi]
      if (api !== null) return method(api, key)
      let wrapped = later.get(key)
      if (wrapped === undefined) {
        wrapped = key.startsWith('on') ? subscribeLater(key) : callLater(key)
        later.set(key, wrapped)
      }
      return wrapped
    }
  })
}

// window.api 를 채운다 — main.tsx 가 무엇보다 먼저 import 한다. 렌더러의 백엔드는 Tauri 하나다.
// 어댑터 몸통(./index)은 첫 화면 묶음 밖이다 — 겉(lazy-api.ts)이 창이 뜨자마자 받기 시작하고 그 사이 부른 것을 잇는다.
// 어댑터는 실패를 사전 문장으로 바꾸므로 사전의 나머지 영역(lib/i18n.ts dictionaryReady)도 기다린다(withDictionary).
// 몸통이 오기 전에 온 푸시는 잃지 않게 지금 듣기 시작한다(core.ts listenEarly)
import { dictionaryReady } from '../i18n'
import { listenEarly } from './core'
import { APP_EVENTS } from './events'
import { createLazyApi, withDictionary } from './lazy-api'

listenEarly(Object.values(APP_EVENTS))

window.api = createLazyApi(
  withDictionary(() => import('./index').then((m) => m.createTauriApi()), dictionaryReady)
)

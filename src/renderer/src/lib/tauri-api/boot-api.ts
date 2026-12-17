// 어댑터 몸통을 받기 전에도 바로 답해야 하는 메서드 — main.tsx 가 첫 페인트 전에 부른다(테마·언어 깜빡임 방지).
// 부팅 값은 Rust 가 창을 만들 때 심은 window.__DOKI_BOOT__ 에서 읽는다(core.ts bootState)
import type { AppApi } from '../../../../shared/ipc-contract'
import { normalizeLanguage } from '../../../../shared/language'
import { bootState } from './core'

export const bootApi = {
  initialTheme: () => (bootState()?.theme === 'dark' ? 'dark' : 'light'),
  initialLanguage: () => normalizeLanguage(bootState()?.language)
} satisfies Pick<AppApi, 'initialTheme' | 'initialLanguage'>

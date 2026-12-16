// 화면 문구 사전 — 렌더러(어댑터 포함)와 shared 헬퍼가 쓴다. 문구는 문자열이거나 인자를 받는 함수다(조사·복수는 함수 안에서).
// 고르는 쪽: renderer `lib/i18n.ts`(useT·getT) — 어댑터가 Rust 의 실패 종류를 이 사전 문장으로 바꾼다. shared 의 헬퍼는 부르는 시점에 currentT().
import type { Language } from '../language'
import type { ko } from './ko'
import { bootKo } from './ko/boot'
import type { koRest } from './ko/rest'

export type Messages = typeof ko

// 한국어는 첫 화면 영역(ko/boot.ts)만 처음부터 싣고 나머지 영역(ko/rest.ts)은 첫 페인트 뒤 addKoRest 로 합친다
// (renderer `lib/i18n.ts` dictionaryReady — 처음 쓸 때 받는 화면은 그리기 전에 기다린다). 다른 언어는 쓸 때 통째로 받아
// 넣는다(showLanguage). 시험은 test-setup.ts 가 다 싣는다.
// 합치기 전 한국어 사전은 rest 영역이 비어 있다 — 첫 화면 코드는 boot 영역만 읽는다(scripts/i18n-boot-check.mjs)
const koDictionary = bootKo as Messages
const dictionaries: Partial<Record<Language, Messages>> = { ko: koDictionary }

/**
 * 영역을 이름 순서로 다시 넣는다 — 한국어는 나머지 영역을 뒤에 합쳐 순서가 영어와 달라지므로, 두 사전 모두 이 순서로 둔다
 * (사전을 펼쳐 견주는 쪽이 같은 순서를 본다). 같은 객체 안에서 바꾼다
 */
const sortAreas = (dictionary: Record<string, unknown>): void => {
  const areas = Object.entries(dictionary).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [area] of areas) delete dictionary[area]
  for (const [area, value] of areas) dictionary[area] = value
}

/** 한국어 사전의 나머지 영역을 합친다 — 같은 객체에 넣어 이미 쥔 사전(useT)도 바로 읽는다 */
export const addKoRest = (rest: typeof koRest): void => {
  Object.assign(koDictionary, rest)
  sortAreas(koDictionary)
}

export const addMessages = (lang: Language, dictionary: Messages): void => {
  sortAreas(dictionary)
  dictionaries[lang] = dictionary
}

export const hasMessages = (lang: Language): boolean => dictionaries[lang] !== undefined

export const messages = (lang: Language): Messages => dictionaries[lang] ?? koDictionary

// 이 프로세스(main 또는 창 하나)의 현재 언어 — main 은 setMainLanguage, renderer 는 applyLanguage 가 바꾼다.
// shared 헬퍼가 인자로 언어를 받지 않아도 같은 프로세스의 화면 언어를 따르게 한다.
let current: Language = 'ko'

export const setCurrentLanguage = (lang: Language): void => {
  current = lang
}

export const currentLanguage = (): Language => current

export const currentT = (): Messages => messages(current)

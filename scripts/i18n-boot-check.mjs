#!/usr/bin/env node
// 첫 화면 묶음(dist-web 의 entry chunk)이 한국어 사전의 나머지 영역(src/shared/i18n/ko/rest.ts)을 읽지 않는지 본다 —
// 나머지 영역은 첫 페인트 뒤에 받으므로, 첫 화면 코드가 읽으면 화면이 빈 영역을 만나 깨진다.
// 압축 뒤에도 속성 이름은 남는다. 사전 영역은 늘 사전 뿌리에서 바로 읽는다(`t.home.x`·`getT().home` — 구조 분해로 꺼내지
// 않는다) — 그래서 문자열을 지운 코드에서 `<변수>.영역`·`<호출>().영역` 만 찾는다(`t.views.home` 처럼 다른 영역 안의
// 같은 이름은 세지 않는다). 다른 객체의 같은 이름이 잡히면 그 영역을 boot.ts 로 옮기면 될 뿐 안전한 쪽이다.
// 한계: 사전을 다른 객체의 속성으로 들고 다니며 읽는 것(`props.t.home`)은 못 잡는다 — 사전은 useT·getT·currentT 로 바로 읽는다.
// pnpm build:web 뒤에 돈다.
// ui-hangul-ignore: 빌드 검사 스크립트 주석
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'dist-web'
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const entry = html.match(/<script[^>]+src="\.?\/?(assets\/[^"]+\.js)"/)?.[1]
if (!entry) {
  console.error(
    'i18n-boot-check: no entry script in dist-web/index.html — run pnpm build:web first'
  )
  process.exit(1)
}
// 문자열 안의 점(`"second-brain.tour.seen"`)은 코드가 아니다 — 따옴표 문자열과 ${} 없는 템플릿 문자열을 비운다
const code = readFileSync(join(dist, entry), 'utf8')
  .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""')
  .replace(/`(?:[^`\\$]|\\.|\$(?!\{))*`/g, '""')
const rest = readFileSync('src/shared/i18n/ko/rest.ts', 'utf8')
const areas = [...rest.matchAll(/^import \{ (\w+) \} from/gm)].map((m) => m[1])
if (areas.length === 0) {
  console.error('i18n-boot-check: read no areas from src/shared/i18n/ko/rest.ts')
  process.exit(1)
}
const seen = areas.filter((area) =>
  new RegExp(`(?:(?<![.\\w$])[A-Za-z_$][\\w$]*|\\))\\.${area}\\b`).test(code)
)
if (seen.length > 0) {
  console.error(
    `i18n-boot-check: the entry chunk reads rest areas — move them to src/shared/i18n/ko/boot.ts: ${seen.join(', ')}`
  )
  process.exit(1)
}
console.log(`i18n-boot-check: ok (${areas.length} rest areas absent from ${entry})`)

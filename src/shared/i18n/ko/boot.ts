// 한국어 사전 중 첫 화면 묶음이 싣는 영역 — 첫 화면 코드(셸·채팅 칸·트리)가 읽는 것.
// 나머지 영역은 rest.ts 이고 첫 페인트 뒤에 받는다(renderer lib/i18n.ts dictionaryReady). 첫 화면 코드가 새 영역을 읽으면
// 여기로 옮긴다(appearance 는 새로 읽은 i18n 모듈이 곧바로 읽는 시험 — lib/i18n.dom.test.tsx — 때문에 여기 둔다) — 빌드 뒤 `node scripts/i18n-boot-check.mjs` 가 첫 묶음에 rest 영역 이름이 보이면 실패한다.
import { appearance } from './appearance'
import { chat } from './chat'
import { chatActions } from './chat-actions'
import { chatView } from './chat-view'
import { commands } from './commands'
import { common } from './common'
import { diagnostics } from './diagnostics'
import { doc } from './doc'
import { engineFailure } from './engine-failure'
import { engineLog } from './engine-log'
import { errors } from './errors'
import { files } from './files'
import { github } from './github'
import { install } from './install'
import { launch } from './launch'
import { library } from './library'
import { mcp } from './mcp'
import { preview } from './preview'
import { shell } from './shell'
import { sources } from './sources'
import { start } from './start'
import { sync } from './sync'
import { tools } from './tools'
import { update } from './update'
import { views } from './views'
import { web } from './web'

export const bootKo = {
  appearance,
  chat,
  chatActions,
  chatView,
  commands,
  common,
  diagnostics,
  doc,
  engineFailure,
  engineLog,
  errors,
  files,
  github,
  install,
  launch,
  library,
  mcp,
  preview,
  shell,
  sources,
  start,
  sync,
  tools,
  update,
  views,
  web
}

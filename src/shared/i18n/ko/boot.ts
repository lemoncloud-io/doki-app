// 한국어 사전 중 첫 화면 묶음이 싣는 영역 — 첫 화면 코드(셸·채팅 칸·트리·IPC 어댑터)가 읽는 것.
// 나머지 영역은 rest.ts 이고 첫 페인트 뒤에 받는다(renderer lib/i18n.ts dictionaryReady). 첫 화면 코드가 새 영역을 읽으면
// 여기로 옮긴다(appearance 는 새로 읽은 i18n 모듈이 곧바로 읽는 시험 — lib/i18n.dom.test.tsx — 때문에 여기 둔다) — 빌드 뒤 `node scripts/i18n-boot-check.mjs` 가 첫 묶음에 rest 영역 이름이 보이면 실패한다.
import { appearance } from './appearance'
import { chat } from './chat'
import { chatActions } from './chat-actions'
import { chatService } from './chat-service'
import { chatSession } from './chat-session'
import { chatView } from './chat-view'
import { clipMain } from './clip-main'
import { commands } from './commands'
import { common } from './common'
import { diagnostics } from './diagnostics'
import { doc } from './doc'
import { engineFailure } from './engine-failure'
import { engineLog } from './engine-log'
import { engineMain } from './engine-main'
import { errors } from './errors'
import { files } from './files'
import { github } from './github'
import { githubMain } from './github-main'
import { ingestMain } from './ingest-main'
import { install } from './install'
import { launch } from './launch'
import { library } from './library'
import { lintMain } from './lint-main'
import { mainErrors } from './main-errors'
import { mcp } from './mcp'
import { noteRun } from './note-run'
import { prReview } from './pr-review'
import { preview } from './preview'
import { review } from './review'
import { reviewMain } from './review-main'
import { shell } from './shell'
import { sources } from './sources'
import { start } from './start'
import { sync } from './sync'
import { syncMain } from './sync-main'
import { tools } from './tools'
import { update } from './update'
import { vaultMain } from './vault-main'
import { vaultSettings } from './vault-settings'
import { views } from './views'
import { web } from './web'
import { wiki } from './wiki'
import { wikiMain } from './wiki-main'

export const bootKo = {
  appearance,
  chat,
  chatActions,
  chatService,
  chatSession,
  chatView,
  clipMain,
  commands,
  common,
  diagnostics,
  doc,
  engineFailure,
  engineLog,
  engineMain,
  errors,
  files,
  github,
  githubMain,
  ingestMain,
  install,
  launch,
  library,
  lintMain,
  mainErrors,
  mcp,
  noteRun,
  prReview,
  preview,
  review,
  reviewMain,
  shell,
  sources,
  start,
  sync,
  syncMain,
  tools,
  update,
  vaultMain,
  vaultSettings,
  views,
  web,
  wiki,
  wikiMain
}

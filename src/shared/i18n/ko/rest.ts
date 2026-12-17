// 한국어 사전 중 첫 화면 묶음 밖 영역 — 처음 쓸 때 받는 화면(lazyPart)과 IPC 어댑터 몸통(lib/tauri-api/install.ts)만 읽는다 — 둘 다 이것을 같이 기다린다. 첫 페인트 뒤에 받아 합친다
// (renderer lib/i18n.ts dictionaryReady). 첫 화면 코드가 읽어야 하면 boot.ts 로 옮긴다.
import { bases } from './bases'
import { blank } from './blank'
import { chatService } from './chat-service'
import { chatSession } from './chat-session'
import { clipMain } from './clip-main'
import { engineConnect } from './engine-connect'
import { engineMain } from './engine-main'
import { githubMain } from './github-main'
import { graph } from './graph'
import { guide } from './guide'
import { home } from './home'
import { ingestMain } from './ingest-main'
import { knowledge } from './knowledge'
import { lintMain } from './lint-main'
import { lintView } from './lint-view'
import { mainErrors } from './main-errors'
import { noteRun } from './note-run'
import { onboarding } from './onboarding'
import { prReview } from './pr-review'
import { review } from './review'
import { reviewMain } from './review-main'
import { settings } from './settings'
import { sourceView } from './source-view'
import { syncMain } from './sync-main'
import { teamRepo } from './team-repo'
import { tour } from './tour'
import { vaultMain } from './vault-main'
import { vaultSettings } from './vault-settings'
import { vaultSetup } from './vault-setup'
import { vaultTemplates } from './vault-templates'
import { verifyDefect } from './verify-defect'
import { wiki } from './wiki'
import { wikiDoc } from './wiki-doc'
import { wikiMain } from './wiki-main'
import { wikiPanes } from './wiki-panes'

export const koRest = {
  bases,
  blank,
  chatService,
  chatSession,
  clipMain,
  engineConnect,
  engineMain,
  githubMain,
  graph,
  guide,
  home,
  ingestMain,
  knowledge,
  lintMain,
  lintView,
  mainErrors,
  noteRun,
  onboarding,
  prReview,
  review,
  reviewMain,
  settings,
  sourceView,
  syncMain,
  teamRepo,
  tour,
  vaultMain,
  vaultSettings,
  vaultSetup,
  vaultTemplates,
  verifyDefect,
  wiki,
  wikiDoc,
  wikiMain,
  wikiPanes
}

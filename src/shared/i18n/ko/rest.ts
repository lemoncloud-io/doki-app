// 한국어 사전 중 첫 화면 묶음 밖 영역 — 처음 쓸 때 받는 화면(lazyPart)만 읽는다. 첫 페인트 뒤에 받아 합친다
// (renderer lib/i18n.ts dictionaryReady). 첫 화면 코드가 읽어야 하면 boot.ts 로 옮긴다.
import { bases } from './bases'
import { blank } from './blank'
import { engineConnect } from './engine-connect'
import { graph } from './graph'
import { guide } from './guide'
import { home } from './home'
import { knowledge } from './knowledge'
import { lintView } from './lint-view'
import { onboarding } from './onboarding'
import { settings } from './settings'
import { sourceView } from './source-view'
import { teamRepo } from './team-repo'
import { tour } from './tour'
import { vaultSetup } from './vault-setup'
import { vaultTemplates } from './vault-templates'
import { verifyDefect } from './verify-defect'
import { wikiDoc } from './wiki-doc'
import { wikiPanes } from './wiki-panes'

export const koRest = {
  bases,
  blank,
  engineConnect,
  graph,
  guide,
  home,
  knowledge,
  lintView,
  onboarding,
  settings,
  sourceView,
  teamRepo,
  tour,
  vaultSetup,
  vaultTemplates,
  verifyDefect,
  wikiDoc,
  wikiPanes
}

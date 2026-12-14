// 오늘 노트 바로 열기 — 볼트 뼈대가 정한 `areas/daily/YYYY-MM-DD.md`(VAULT_RULES.md)를 연다.
// 없으면 `templates/daily-note.md` 로 만든다(없으면 날짜 제목만). 새 노트와 같은 길이다 — 파일을 만들고,
// 글은 `writeWikiPage` 로 저장해 `edit:` 커밋이 된다. 새 IPC 는 없다.
import { fillTemplate } from '../../../shared/wiki/insert-template'
import type { WorkbenchState } from '../store/workbench'

const DAILY_DIR = 'areas/daily'
const TEMPLATE = 'templates/daily-note.md'

const pad = (n: number): string => String(n).padStart(2, '0')

/** 로컬 날짜 — `fillTemplate` 의 {{date}} 와 같은 규칙 */
export const todayName = (now: Date): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

export const todayRel = (now: Date): string => `${DAILY_DIR}/${todayName(now)}.md`

/** `areas/daily` 가 없는 보관함(기존 마크다운 폴더)이면 폴더를 먼저 만든다 */
const createInDaily = async (name: string): ReturnType<typeof window.api.createVaultNote> => {
  const first = await window.api.createVaultNote(DAILY_DIR, name)
  if (!('error' in first)) return first
  const areas = await window.api.createVaultFolder('', 'areas')
  const base = 'error' in areas ? 'areas' : areas.rel
  const daily = await window.api.createVaultFolder(base, 'daily')
  if ('error' in daily) return first
  return window.api.createVaultNote(daily.rel, name)
}

export const openTodayNote = async (
  s: Pick<WorkbenchState, 'openFile' | 'refreshTree'>,
  now: Date = new Date()
): Promise<{ rel: string } | { error: string }> => {
  const name = todayName(now)
  const rel = todayRel(now)
  const have = await window.api.readWikiPage(rel)
  // 비어 있는 노트는 지난번에 저장이 막혀 남은 것이다 — 양식을 다시 채운다
  if (!('error' in have) && have.text.trim() !== '') {
    s.openFile(rel)
    return { rel }
  }

  const made = 'error' in have ? await createInDaily(name) : { rel }
  if ('error' in made) return made
  const tpl = await window.api.readWikiPage(TEMPLATE)
  const text = 'error' in tpl ? `# ${name}\n` : fillTemplate(tpl.text, { title: name, now })
  const fresh = 'error' in have ? await window.api.readWikiPage(made.rel) : have
  const saved =
    'error' in fresh ? fresh : await window.api.writeWikiPage(made.rel, text, fresh.hash)
  await s.refreshTree()
  // 저장이 막혀도 연다 — 편집기가 막힌 까닭을 보이고, 다음 부름이 빈 노트를 다시 채운다
  s.openFile(made.rel)
  return 'error' in saved ? saved : { rel: made.rel }
}

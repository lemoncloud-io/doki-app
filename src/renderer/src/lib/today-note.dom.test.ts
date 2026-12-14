// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { openTodayNote } from './today-note'

const NOW = new Date(2026, 11, 14, 9, 30)
const TEMPLATE = '---\ndate: "{{date}}"\ntype: daily\n---\n\n# {{date}}\n'

type Api = Record<string, ReturnType<typeof vi.fn>>
const install = (files: Record<string, string>, folders: string[]): Api => {
  const api: Api = {
    readWikiPage: vi.fn(async (rel: string) =>
      rel in files ? { text: files[rel], hash: 'h:' + files[rel].length } : { error: 'missing' }
    ),
    createVaultNote: vi.fn(async (folder: string, name: string) => {
      if (!folders.includes(folder)) return { error: 'no-folder' }
      files[`${folder}/${name}.md`] = ''
      return { rel: `${folder}/${name}.md` }
    }),
    createVaultFolder: vi.fn(async (parent: string, name: string) => {
      const rel = parent === '' ? name : `${parent}/${name}`
      folders.push(rel)
      return { rel }
    }),
    writeWikiPage: vi.fn(async (rel: string, text: string) => {
      files[rel] = text
      return { ok: true, hash: 'x' }
    })
  }
  ;(window as unknown as { api: Api }).api = api
  return api
}

const state = (): {
  openFile: Mock<(rel: string, newTab?: boolean) => void>
  refreshTree: Mock<() => Promise<void>>
} => ({
  openFile: vi.fn<(rel: string, newTab?: boolean) => void>(),
  refreshTree: vi.fn<() => Promise<void>>(async () => {})
})

describe('오늘 노트', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('table-stakes: 오늘 노트 바로 열기 — 없으면 템플릿으로 만들어 연다', async () => {
    const files = { 'templates/daily-note.md': TEMPLATE }
    const api = install(files, ['areas/daily'])
    const s = state()
    const out = await openTodayNote(s, NOW)
    expect(out).toEqual({ rel: 'areas/daily/2026-12-14.md' })
    expect(api.createVaultNote).toHaveBeenCalledWith('areas/daily', '2026-12-14')
    expect(files['areas/daily/2026-12-14.md']).toContain('date: "2026-12-14"')
    expect(files['areas/daily/2026-12-14.md']).toContain('# 2026-12-14')
    expect(s.openFile).toHaveBeenCalledWith('areas/daily/2026-12-14.md')
  })

  it('table-stakes: 오늘 노트 바로 열기 — 이미 있으면 덮지 않고 그대로 연다', async () => {
    const files = { 'areas/daily/2026-12-14.md': '내 글' }
    const api = install(files, ['areas/daily'])
    const s = state()
    await openTodayNote(s, NOW)
    expect(api.createVaultNote).not.toHaveBeenCalled()
    expect(api.writeWikiPage).not.toHaveBeenCalled()
    expect(files['areas/daily/2026-12-14.md']).toBe('내 글')
    expect(s.openFile).toHaveBeenCalledWith('areas/daily/2026-12-14.md')
  })

  it('table-stakes: 오늘 노트 바로 열기 — 템플릿이 없으면 날짜 제목만 있는 노트를 만든다', async () => {
    const files: Record<string, string> = {}
    install(files, ['areas/daily'])
    const s = state()
    const out = await openTodayNote(s, NOW)
    expect(out).toEqual({ rel: 'areas/daily/2026-12-14.md' })
    expect(files['areas/daily/2026-12-14.md']).toBe('# 2026-12-14\n')
  })

  it('table-stakes: 오늘 노트 바로 열기 — 저장이 막혀 빈 노트가 남아도 다음에 양식을 채운다', async () => {
    const files = { 'templates/daily-note.md': TEMPLATE } as Record<string, string>
    const api = install(files, ['areas/daily'])
    api.writeWikiPage.mockResolvedValueOnce({ error: 'locked' })
    const s = state()
    expect(await openTodayNote(s, NOW)).toEqual({ error: 'locked' })
    expect(files['areas/daily/2026-12-14.md']).toBe('')
    expect(await openTodayNote(s, NOW)).toEqual({ rel: 'areas/daily/2026-12-14.md' })
    expect(files['areas/daily/2026-12-14.md']).toContain('# 2026-12-14')
    expect(api.createVaultNote).toHaveBeenCalledTimes(1)
  })

  it('table-stakes: 오늘 노트 바로 열기 — areas/daily 폴더가 없으면 만들고 이어 간다', async () => {
    const files: Record<string, string> = {}
    const folders: string[] = []
    install(files, folders)
    const s = state()
    const out = await openTodayNote(s, NOW)
    expect(out).toEqual({ rel: 'areas/daily/2026-12-14.md' })
    expect(folders).toEqual(['areas', 'areas/daily'])
    expect(s.openFile).toHaveBeenCalledWith('areas/daily/2026-12-14.md')
  })
})

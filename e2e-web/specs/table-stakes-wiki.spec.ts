import { expect, test } from '@playwright/test'
import { expectClean, goTo, openApp, openDoc } from './helpers'

// 이미 있는 위키 기능 셋(태그 목록·백링크·문서 기록)이 화면에서 끝까지 이어지는지 본다.
// 이름은 `table-stakes: ` 로 시작한다 — 점수표가 이 문자열로 찾는다.

const KEEP = 'wiki/keep-page.md'

test('table-stakes: 태그 목록', async ({ page }) => {
  const watched = await openApp(page, 'ready', { query: 'tableStakes' })
  await goTo(page, 'tags')
  const row = page.getByTestId('tag-row:e2e-tag')
  await expect(row).toContainText('2')
  await row.click()
  await expect(page.getByTestId('search-hit:wiki/tagged-a.md')).toBeVisible()
  await expect(page.getByTestId('search-hit:wiki/tagged-b.md')).toBeVisible()
  await expectClean(page, watched)
})

test('table-stakes: 백링크', async ({ page }) => {
  const watched = await openApp(page, 'ready')
  await openDoc(page, KEEP)
  const links = page.getByTestId('wiki-backlink')
  // wiki/INDEX.md 가 [[keep-page]] 로 가리킨다
  await expect(links).toHaveCount(1)
  await expect(links).toHaveText('INDEX')
  await links.click()
  await expect(page.getByTestId('wiki-backlinks')).toBeVisible()
  await expect(page.getByTestId('wiki-backlink')).toHaveCount(0)
  await expectClean(page, watched)
})

test('table-stakes: 문서 기록·복원', async ({ page }) => {
  const watched = await openApp(page, 'ready', { query: 'tableStakes' })
  await openDoc(page, KEEP)
  await page.getByTestId('doc-menu').click()
  await page.getByRole('menu').getByTestId('doc-menu-history').click()
  await expect(page.getByTestId('history-pane')).toBeVisible()
  await expect(page.getByTestId('history-version:0')).toBeVisible()
  await page.getByTestId('history-version:1').click()
  await expect(page.getByTestId('history-diff')).toBeVisible()
  await page.getByTestId('history-restore').click()
  // 되돌리면 비교 화면이 닫히고 글이 그 버전이 된다
  await expect(page.getByRole('article')).toContainText('첫 버전 글')
  await expect(page.getByTestId('history-diff')).toHaveCount(0)
  await expectClean(page, watched)
})

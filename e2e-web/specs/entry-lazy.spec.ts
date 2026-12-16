// 첫 화면 묶음 밖에서 처음 쓸 때 받는 조각 — 앱을 막 연 상태에서 첫 누름에 뜬다(두 번 누를 필요 없음).
import { expect, test } from '@playwright/test'
import { expectClean, openApp } from './helpers'

test('막 연 앱에서 트리 오른쪽 클릭 메뉴와 ⌘K 팔레트가 첫 누름에 뜬다', async ({ page }) => {
  const watched = await openApp(page, 'ready')
  const row = page.getByRole('treeitem').first()
  await expect(row).toBeVisible()
  await row.click({ button: 'right' })
  await expect(page.getByTestId('tree-menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('tree-menu')).toBeHidden()

  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByTestId('palette')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('palette')).toBeHidden()
  await expectClean(page, watched)
})

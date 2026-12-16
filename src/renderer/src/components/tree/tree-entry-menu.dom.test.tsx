// @vitest-environment jsdom
// 트리 오른쪽 클릭 메뉴 — 몸통은 첫 화면 묶음 밖에서 오른쪽 클릭에 받는다.
// 받는 사이 행이 다시 마운트되지 않고(같은 DOM 노드·초점), 누른 자리에 메뉴가 뜬다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { TreeEntryMenu } from './tree-entry-menu'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roots: Root[] = []

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

const mount = (onTrash = vi.fn()): HTMLElement => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)
  act(() =>
    root.render(
      <TreeEntryMenu dir={false} onRename={vi.fn()} onNewNote={vi.fn()} onTrash={onTrash}>
        <div role="treeitem" tabIndex={0} data-testid="row">
          a.md
        </div>
      </TreeEntryMenu>
    )
  )
  return container.querySelector<HTMLElement>('[data-testid="row"]')!
}

const rightClick = async (row: HTMLElement): Promise<void> => {
  await act(async () => {
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 60 }))
  })
}

const waitFor = async (testId: string): Promise<HTMLElement> => {
  for (let i = 0; i < 50; i++) {
    const found = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
    if (found) return found
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }
  throw new Error(`${testId} did not appear`)
}

describe('트리 오른쪽 클릭 메뉴', () => {
  it('첫 오른쪽 클릭에 메뉴가 뜨고, 행은 같은 노드로 남아 초점을 잃지 않는다', async () => {
    const onTrash = vi.fn()
    const row = mount(onTrash)
    act(() => row.focus())
    await rightClick(row)
    const menu = await waitFor('tree-menu')
    expect(menu).not.toBeNull()
    expect(document.querySelector('[data-testid="row"]')).toBe(row)
    act(() => document.querySelector<HTMLElement>('[data-testid="tree-menu-trash"]')!.click())
    expect(onTrash).toHaveBeenCalledTimes(1)
  })
})

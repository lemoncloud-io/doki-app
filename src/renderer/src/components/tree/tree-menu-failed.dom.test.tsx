// @vitest-environment jsdom
// 트리 메뉴 몸통을 못 받으면(업데이트로 파일이 바뀐 직후·디스크 오류) 말없이 사라지지 않는다 —
// 누른 자리에 다시 불러오기 단추가 서고, 행은 그대로다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { TreeEntryMenu } from './tree-entry-menu'

vi.mock('./tree-entry-menu-body', () => {
  throw new Error('chunk gone')
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roots: Root[] = []

beforeEach(() => {
  // 못 받은 일은 앱 기록으로 간다 — 시험에서는 받아 둘 곳만
  window.api = { reportError: vi.fn(async () => undefined) } as unknown as typeof window.api
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('못 받은 트리 메뉴', () => {
  it('누른 자리에 다시 불러오기 단추가 서고 행은 남는다, Esc 로 접는다', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    roots.push(root)
    act(() =>
      root.render(
        <TreeEntryMenu dir={false} onRename={vi.fn()} onNewNote={vi.fn()} onTrash={vi.fn()}>
          <div role="treeitem" tabIndex={0} data-testid="row">
            a.md
          </div>
        </TreeEntryMenu>
      )
    )
    const row = container.querySelector<HTMLElement>('[data-testid="row"]')!
    await act(async () => {
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 10 }))
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    const retry = document.querySelector<HTMLElement>('[data-testid="part-retry"]')
    expect(retry).not.toBeNull()
    expect(document.activeElement).toBe(retry)
    expect(document.querySelector('[data-testid="row"]')).toBe(row)
    act(() => {
      retry!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('[data-testid="part-retry"]')).toBeNull()
  })
})

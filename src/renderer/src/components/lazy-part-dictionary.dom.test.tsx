// @vitest-environment jsdom
// 처음 쓸 때 받는 화면은 한국어 사전의 나머지 영역도 같이 기다린다 — 화면 조각이 먼저 와도 빈 영역을 읽지 않는다.
// 나머지 영역을 못 받으면 못 받음(다시 불러오기) 화면으로 떨어진다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const Ready = (): React.JSX.Element => <p data-testid="part">ready</p>

let settle: { resolve: () => void; reject: (e: Error) => void } | null = null
vi.mock('../lib/i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/i18n')>()),
  dictionaryReady: () =>
    new Promise<void>((resolve, reject) => {
      settle = { resolve, reject }
    })
}))

const { lazyPart } = await import('./lazy-part')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roots: Root[] = []
const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
}

beforeEach(() => {
  settle = null
  window.api = { reportError: vi.fn(async () => undefined) } as unknown as typeof window.api
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

const mount = (node: React.ReactNode): HTMLElement => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)
  act(() => root.render(node))
  return container
}

describe('지연 화면과 사전의 나머지 영역', () => {
  it('화면 조각이 먼저 와도 사전이 올 때까지 그리지 않는다', async () => {
    const Part = lazyPart(
      async () => Ready,
      () => <p data-testid="waiting" />
    )
    const container = mount(<Part />)
    await flush()
    expect(container.querySelector('[data-testid="part"]')).toBeNull()
    expect(container.querySelector('[data-testid="waiting"]')).not.toBeNull()
    await act(async () => settle?.resolve())
    await flush()
    expect(container.querySelector('[data-testid="part"]')).not.toBeNull()
  })

  it('사전을 못 받으면 못 받음 화면으로 떨어진다', async () => {
    const Part = lazyPart(
      async () => Ready,
      () => null,
      ({ onRetry }) => (
        <button type="button" data-testid="failed" onClick={onRetry}>
          retry
        </button>
      )
    )
    const container = mount(<Part />)
    await flush()
    await act(async () => settle?.reject(new Error('chunk gone')))
    await flush()
    expect(container.querySelector('[data-testid="failed"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="part"]')).toBeNull()
  })
})

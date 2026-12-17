// 트리 항목의 오른쪽 클릭 메뉴 몸통 — 첫 화면 묶음 밖(tree-entry-menu.tsx 가 오른쪽 클릭에 받는다). 이름 바꾸기·새 노트·지우기.
// 메뉴는 누른 자리에 뜬다 — 행을 감싸지 않으므로(행은 첫 화면 묶음에서 그대로 그린다) 누른 자리의 빈 점을 기준으로 연다.
import { useRef } from 'react'
import { DropdownMenu } from 'radix-ui'
import { Columns2, FilePlus, Pencil, Trash2 } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { COLLISION_PADDING, DANGER, ICON, ITEM, Keys, MENU, SEPARATOR } from '../layout/menu-style'

const isMac = navigator.userAgent.includes('Mac')

const ROW = `${ITEM} ${ICON}`

/** 메뉴를 연 자리 — 오른쪽 클릭(또는 메뉴 키·Shift+F10)의 화면 좌표와 그 행 */
export type TreeMenuAt = { x: number; y: number; row: HTMLElement }

export type TreeEntryMenuActions = {
  dir: boolean
  onRename: () => void
  onNewNote: () => void
  /** 마크다운 문서만 — 오른쪽 칸에 연다 */
  onOpenSplit?: () => void
  onTrash: () => void
}

export const TreeEntryMenuBody = ({
  at,
  onClose,
  dir,
  onRename,
  onNewNote,
  onOpenSplit,
  onTrash
}: TreeEntryMenuActions & { at: TreeMenuAt; onClose: () => void }): React.JSX.Element => {
  const t = useT()
  // 고른 것이 이름 칸을 여는가(바꾸기·새로 만들기) — 닫힐 때 안다.
  // Radix 의 초점 복귀는 이름 칸의 다음-프레임 잡기보다 늦게 와서, 막 열린 칸을 낚아채 버린다.
  // 그 외(열기·지우기 대화상자)는 행으로 돌려준다 — 키보드 나무 탐색이 끊기지 않게
  const willEdit = useRef(false)
  return (
    <DropdownMenu.Root open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenu.Trigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed size-0"
          style={{ left: at.x, top: at.y }}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          data-testid="tree-menu"
          side="bottom"
          align="start"
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (!willEdit.current) at.row.focus()
          }}
          collisionPadding={COLLISION_PADDING}
          className={MENU}
        >
          <DropdownMenu.Item
            className={ROW}
            data-testid="tree-menu-rename"
            onSelect={() => {
              willEdit.current = true
              onRename()
            }}
          >
            <Pencil aria-hidden /> {t.files.rename}
            <Keys keys="F2" />
          </DropdownMenu.Item>
          {onOpenSplit && (
            <DropdownMenu.Item className={ROW} data-testid="tree-menu-split" onSelect={onOpenSplit}>
              <Columns2 aria-hidden /> {t.files.openRight}
            </DropdownMenu.Item>
          )}
          {dir && (
            <DropdownMenu.Item
              className={ROW}
              data-testid="tree-menu-new-note"
              onSelect={() => {
                willEdit.current = true
                onNewNote()
              }}
            >
              <FilePlus aria-hidden /> {t.files.newNoteHere}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className={SEPARATOR} />
          <DropdownMenu.Item
            className={`${ROW} ${DANGER}`}
            data-testid="tree-menu-trash"
            onSelect={onTrash}
          >
            <Trash2 aria-hidden /> {t.files.trash}
            <Keys keys={isMac ? '⌘⌫' : 'Delete'} />
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

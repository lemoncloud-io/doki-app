// 트리 항목의 오른쪽 클릭 메뉴와 휴지통 확인 — 이름 바꾸기·새 노트·지우기.
// 키보드로도 같다: F2 이름 바꾸기, Delete(맥은 ⌘⌫) 휴지통, 메뉴 키·Shift+F10 이 이 메뉴를 연다(브라우저가 contextmenu 로 보낸다).
// 메뉴 몸통(radix 메뉴·떠 있는 자리 계산)은 첫 화면 묶음 밖 tree-entry-menu-body.tsx 에 있고 오른쪽 클릭에 받는다.
// 행은 감싸지 않고 contextmenu 만 붙인다 — 몸통이 오기 전후로 행의 모양이 같아 행이 다시 마운트되지 않는다(초점·이름 칸이 남는다).
// 휴지통 확인은 시험이 바로 열리기를 보므로 이 파일(첫 화면 묶음)에 둔다.
import { Children, cloneElement, useState, type ReactElement } from 'react'
import { lazyPart, type PartFailure } from '../lazy-part'
import { RetryPartButton } from '../retry-part-button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '../ui/alert-dialog'
import { fileTitle } from '../../lib/vault-path'
import { useT } from '../../lib/i18n'
import type { TreeEntryMenuActions, TreeMenuAt } from './tree-entry-menu-body'

type BodyProps = TreeEntryMenuActions & { at: TreeMenuAt; onClose: () => void }

/** 못 받았을 때 — 누른 자리에 다시 불러오기 단추. 말없이 사라지지 않는다. 다른 데를 누르거나 Esc 면 접는다 */
const MenuFailed = ({ at, onClose, onRetry }: BodyProps & PartFailure): React.JSX.Element => (
  <div
    className="fixed z-50 rounded-md border border-hairline bg-elevated p-1 shadow-overlay"
    style={{ left: at.x, top: at.y }}
    onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) onClose()
    }}
    onKeyDown={(e) => {
      if (e.key === 'Escape') onClose()
    }}
  >
    <RetryPartButton onRetry={onRetry} autoFocus />
  </div>
)

const MenuBody = lazyPart<BodyProps>(
  () => import('./tree-entry-menu-body').then((m) => m.TreeEntryMenuBody),
  () => null,
  MenuFailed
)

export const TreeEntryMenu = ({
  children,
  ...actions
}: TreeEntryMenuActions & {
  children: ReactElement<React.HTMLAttributes<HTMLElement>>
}): React.JSX.Element => {
  const [at, setAt] = useState<TreeMenuAt | null>(null)
  const row = Children.only(children)
  return (
    <>
      {cloneElement(row, {
        onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
          row.props.onContextMenu?.(e)
          if (e.defaultPrevented) return
          e.preventDefault()
          setAt({ x: e.clientX, y: e.clientY, row: e.currentTarget })
        }
      })}
      {at !== null && <MenuBody {...actions} at={at} onClose={() => setAt(null)} />}
    </>
  )
}

/** 지우기 전 한 번 묻는다 — 휴지통에서 되살릴 수 있다는 것까지 말해야 겁먹지 않고 누른다 */
export const TrashDialog = ({
  target,
  onConfirm,
  onClose
}: {
  target: { rel: string; dir: boolean } | null
  onConfirm: (rel: string) => void
  onClose: () => void
}): React.JSX.Element => {
  const t = useT()
  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent data-testid="tree-trash-dialog">
        <AlertDialogTitle>
          {target ? t.files.trashTitle(fileTitle(target.rel)) : ''}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {target?.dir ? t.files.trashFolder : ''}
          {t.files.trashDetail}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.files.keep}</AlertDialogCancel>
          <AlertDialogAction
            data-testid="tree-trash-confirm"
            onClick={() => target && onConfirm(target.rel)}
          >
            {t.files.trashConfirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

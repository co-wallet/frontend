import { IonCheckbox } from '@ionic/react'
import type { ComponentProps, ReactNode } from 'react'
import type { Transaction } from '@/api/transactions'
import type { Currency } from '@/api/currencies'
import { useAuthStore } from '@/store/authStore'
import { TransactionItem, TransactionListItem } from '@/components/TransactionItem'

export type DraftOperationKind = 'create' | 'update' | 'delete' | 'duplicate' | 'review'
const labels: Record<DraftOperationKind, string> = {
  create: 'Добавление', update: 'Изменение', delete: 'Удаление', duplicate: 'Дубль', review: 'Нужно уточнить',
}
interface DraftOperationRowProps extends Omit<ComponentProps<typeof TransactionListItem>, 'children'> {
  previousNativeAmount?: ReactNode
  record?: Transaction
  currencies?: Currency[]
  accountId?: string
  variant: DraftOperationKind
  selection?: { checked: boolean; disabled: boolean; change: (checked: boolean) => void }
  className?: string
  annotation?: string
  children?: ReactNode
}

export function DraftOperationRow({ variant, selection, className = '', annotation, children, record, currencies, accountId, ...item }: DraftOperationRowProps) {
  const defaultCurrency = useAuthStore(s => s.user?.defaultCurrency ?? 'USD')
  const accessibleLabel = item.accessibleLabel ?? [item.title, item.meta, item.amount, labels[variant], annotation].filter(Boolean).join('. ')
  return <div className={`bank-draft__row draft-operation draft-operation--${variant} ${className}`}>
    {selection && <OperationCheckbox title={item.title} selection={selection} />}
    <div className="draft-operation__body">
      {record ? <TransactionItem tx={record} category={item.category} defaultCurrency={defaultCurrency} currencies={currencies}
        selectedAccountIds={accountSelection(accountId)} accessibleLabel={accessibleLabel} onEdit={item.onOpen ? () => item.onOpen?.() : undefined} swipeActions={false}
        previousNativeAmount={item.previousNativeAmount} previousAmount={item.previousAmount} beforeAmount={item.beforeAmount} showTags={false} />
        : <TransactionListItem {...item} accessibleLabel={accessibleLabel} />}
      {children && <div className="draft-operation__details">{children}</div>}
    </div>
  </div>
}

function OperationCheckbox({ selection, title }: { selection: NonNullable<DraftOperationRowProps['selection']>; title: string }) {
  return <div className="bank-draft__selection"><IonCheckbox aria-label={`Выбрать операцию: ${title}`}
    checked={selection.checked} disabled={selection.disabled} onIonChange={event => {
      const checked = event.detail.checked
      event.target.checked = selection.checked
      if (!selection.disabled) selection.change(checked)
    }} /></div>
}

function accountSelection(id?: string) { return id ? [id] : undefined }

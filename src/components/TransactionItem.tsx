import type { ReactNode } from 'react'
import {
  IonIcon,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonNote,
  IonRouterLink,
} from '@ionic/react'
import {
  createOutline,
  peopleOutline,
  swapHorizontalOutline,
  trashOutline,
} from 'ionicons/icons'

import type { Account } from '@/api/accounts'
import type { Category } from '@/api/categories'
import type { Currency } from '@/api/currencies'
import type { Transaction, TransactionType } from '@/api/transactions'
import {
  CategoryIcon,
  UNCATEGORIZED_CATEGORY_ICON,
} from '@/components/CategoryIcon'
import {
  formatTransactionAmount,
  isSharedTransaction,
  TRANSACTION_TYPE_LABELS,
  transactionDefaultCurrencyAmount,
  transactionUserAmount,
} from '@/lib/transactionList'

import './TransactionItem.css'

interface TransactionItemProps {
  tx: Transaction
  account?: Account
  toAccount?: Account
  category?: Category
  currentUserId?: string
  defaultCurrency: string
  currencies?: Currency[]
  selectedAccountIds?: string[]
  tagHref?: (id: string) => string
  onEdit: (id: string) => void
  onDelete?: (id: string) => void
  showTags?: boolean
  swipeActions?: boolean
}

export function TransactionItem({
  tx,
  account,
  toAccount,
  category,
  currentUserId,
  defaultCurrency,
  currencies,
  selectedAccountIds,
  onEdit,
  onDelete,
  tagHref,
  showTags = true,
  swipeActions = true,
}: TransactionItemProps) {
  const description = tx.description?.trim()
  const categoryName = category?.name ?? 'Без категории'
  const counterpartyUsername = tx.type === 'transfer'
    ? (!toAccount && tx.toAccountOwnerUsername) || (!account && tx.accountOwnerUsername)
    : undefined
  const titleBase = description
    || (tx.type === 'transfer' ? TRANSACTION_TYPE_LABELS.transfer : categoryName)
  const title = `${titleBase}${counterpartyUsername ? ` @${counterpartyUsername}` : ''}`
  const accountLabel = tx.type === 'transfer'
    ? `${account?.name ?? tx.accountName ?? 'Счёт'} → ${toAccount?.name ?? tx.toAccountName ?? 'Счёт'}`
    : account?.name ?? tx.accountName ?? 'Счёт'
  const meta = description && tx.type !== 'transfer'
    ? `${categoryName} · ${accountLabel}`
    : accountLabel
  const displayAmount = tx.readOnly ? tx.toAmount ?? tx.amount : tx.amount
  const userAmount = tx.readOnly ? displayAmount : transactionUserAmount(tx, account, currentUserId)
  const amount = tx.readOnly
    ? formatTransactionAmount(tx.toAmount ?? tx.amount, tx.toCurrency || tx.currency, 'income')
    : formatTransactionAmount(displayAmount, tx.currency, tx.type)
  const shared = isSharedTransaction(tx, account, currentUserId)
  const convertedAmount = transactionDefaultCurrencyAmount(
    tx,
    undefined,
    undefined,
    defaultCurrency,
    currencies,
  )
  const convertedUserAmount = transactionDefaultCurrencyAmount(
    tx,
    account,
    currentUserId,
    defaultCurrency,
    currencies,
  )
  const showConvertedAmount = !tx.readOnly && convertedAmount != null && tx.currency !== defaultCurrency
  const destinationCurrency = tx.toCurrency || toAccount?.currency
  const destinationAmount = tx.type === 'transfer' && !tx.readOnly
    && destinationCurrency && destinationCurrency !== tx.currency && tx.toAmount != null
    ? formatTransactionAmount(tx.toAmount, destinationCurrency, 'transfer')
    : null
  const sourceSelected = selectedAccountIds?.includes(tx.accountId) ?? true
  const destinationSelected = tx.toAccountId != null
    && (selectedAccountIds?.includes(tx.toAccountId) ?? true)
  const preferDestination = destinationSelected && !sourceSelected
    || sourceSelected === destinationSelected && destinationCurrency === defaultCurrency
  const preferConverted = sourceSelected === destinationSelected
    && tx.currency !== defaultCurrency && destinationCurrency !== defaultCurrency
    && convertedAmount != null
  const transferAmounts = destinationAmount ? (
    preferConverted
      ? [formatTransactionAmount(convertedAmount!, defaultCurrency, 'transfer'), amount, destinationAmount]
      : preferDestination ? [destinationAmount, amount] : [amount, destinationAmount]
  ) : null
  const primaryAmount = transferAmounts?.[0]
    ?? (showConvertedAmount
      ? formatTransactionAmount(convertedAmount, defaultCurrency, tx.type)
      : amount)
  const secondaryAmounts = transferAmounts?.slice(1) ?? (showConvertedAmount ? [amount] : [])
  const userShareAmount = formatTransactionAmount(
    showConvertedAmount && convertedUserAmount != null ? convertedUserAmount : userAmount,
    showConvertedAmount && convertedUserAmount != null ? defaultCurrency : tx.currency,
    tx.type,
  )
  const item = (
      <TransactionListItem
        type={tx.type}
        category={category}
        title={title}
        meta={meta}
        amount={primaryAmount}
        accessibleLabel={`${title}. ${meta}. ${TRANSACTION_TYPE_LABELS[tx.type]} ${displayAmount} ${tx.currency}${shared ? `. Доля пользователя ${userAmount} ${tx.currency}` : ''}${destinationAmount ? `. На счёт ${destinationAmount}` : ''}`}
        onOpen={() => onEdit(tx.id)}
        amountDetails={<>
          {shared && (
            <span className="transaction-item__amount-meta">
              <IonIcon icon={peopleOutline} aria-hidden="true" />
              {userShareAmount}
            </span>
          )}
          {secondaryAmounts.map((secondaryAmount) => (
            <span key={secondaryAmount} className="transaction-item__amount-meta">{secondaryAmount}</span>
          ))}
          {!tx.readOnly && tx.type !== 'transfer' && tx.currency !== defaultCurrency && convertedAmount == null && (
            <span className="transaction-item__amount-meta">
              Нет курса для пересчёта в {defaultCurrency}
            </span>
          )}
        </>}
      >
          {showTags && !!tx.tags?.length && (
            <p className="transaction-item__tags">
              {tx.tags.map((tag) => tagHref ? (
                <IonRouterLink
                  key={tag.id}
                  routerLink={tagHref(tag.id)}
                  routerDirection="forward"
                  onClick={(event) => event.stopPropagation()}
                  aria-label={`Транзакции с тегом ${tag.name}`}
                >
                  #{tag.name}
                </IonRouterLink>
              ) : <span key={tag.id}>#{tag.name}</span>)}
            </p>
          )}
      </TransactionListItem>
  )

  if (!swipeActions) return item

  return (
    <IonItemSliding>
      {item}

      {!tx.readOnly && onDelete && <IonItemOptions side="end">
        <IonItemOption
          color="primary"
          onClick={() => onEdit(tx.id)}
          aria-label={`Изменить: ${title}`}
        >
          <IonIcon slot="start" icon={createOutline} />
          Изменить
        </IonItemOption>
        <IonItemOption
          color="danger"
          onClick={() => onDelete(tx.id)}
          aria-label={`Удалить: ${title}`}
        >
          <IonIcon slot="start" icon={trashOutline} />
          Удалить
        </IonItemOption>
      </IonItemOptions>}
    </IonItemSliding>
  )
}

function TransactionListIcon({ type, category }: { type?: TransactionType; category?: Category }) {
  if (type === 'transfer') {
    return <div slot="start" className="transaction-item__icon transaction-item__icon--transfer">
      <IonIcon icon={swapHorizontalOutline} aria-hidden="true" />
    </div>
  }
  return <span slot="start" className="transaction-item__category-icon">
    <CategoryIcon value={category ? category.icon : UNCATEGORIZED_CATEGORY_ICON} type={category?.type ?? (type === 'income' ? 'income' : 'expense')}
      size={40} ariaLabel={category ? undefined : 'Без категории'} />
  </span>
}

export function TransactionListItem({ type, category, title, meta, amount, amountDetails, beforeAmount, children, accessibleLabel, onOpen }: {
  type?: TransactionType
  category?: Category
  title: string
  meta: string
  amount?: string
  amountDetails?: ReactNode
  beforeAmount?: ReactNode
  children?: ReactNode
  accessibleLabel?: string
  onOpen?: () => void
}) {
  return <IonItem detail={false} lines="full" className="transaction-item" onClick={onOpen}>
    {onOpen && <button type="button" className="transaction-item__open" aria-label={accessibleLabel} />}
    <TransactionListIcon type={type} category={category} />
    <IonLabel className="transaction-item__label">
      <h2>{title}</h2>
      <p className={type === 'transfer' ? 'transaction-item__transfer-accounts' : undefined}>{meta}</p>
      {children}
    </IonLabel>
    {beforeAmount && <div slot="end" className="transaction-item__before-amount" onClick={event => event.stopPropagation()}>
      {beforeAmount}
    </div>}
    {amount && <IonNote slot="end" className="transaction-item__amounts">
      <span className={`transaction-item__amount transaction-item__amount--${type}`}>{amount}</span>
      {amountDetails}
    </IonNote>}
  </IonItem>
}

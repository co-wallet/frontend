import { IonSkeletonText } from '@ionic/react'
import { formatCurrencyAmount } from '@/lib/transactionList'
import './SummaryStrip.css'

export interface SummaryStripItem {
  kind: 'balance' | 'expense' | 'income'
  amount: number
  label: string
  active: boolean
  onSelect: () => void
  loading?: boolean
  error?: boolean
  title?: string
}

export function SummaryStrip({ items, currency, label }: {
  items: SummaryStripItem[]
  currency: string
  label: string
}) {
  return (
    <section className="summary-strip" aria-label={label}>
      {items.map((item) => {
        const amount = formatCurrencyAmount(item.amount, currency, 2)
        return (
          <button
            key={item.kind}
            type="button"
            className={`summary-strip__item${item.active ? ` summary-strip__item--active summary-strip__item--${item.kind}` : ''}`}
            aria-label={item.label}
            aria-pressed={item.active}
            title={item.title}
            onClick={item.onSelect}
          >
            {item.loading ? (
              <IonSkeletonText animated className="summary-strip__skeleton" />
            ) : item.error ? (
              <strong className="summary-strip__amount">—</strong>
            ) : (
              <strong className={`summary-strip__amount summary-strip__amount--${item.kind}`} title={amount}>
                {amount}
              </strong>
            )}
          </button>
        )
      })}
    </section>
  )
}

export function SummaryStripValues({ items, label }: {
  items: { kind: SummaryStripItem['kind']; label: string; amount: string }[]
  label: string
}) {
  return <dl className="summary-strip summary-strip--values" aria-label={label} aria-live="polite">
    {items.map(item => <div key={item.kind} className="summary-strip__item">
      <dt>{item.label}</dt>
      <dd className={`summary-strip__amount summary-strip__amount--${item.kind}`}>{item.amount}</dd>
    </div>)}
  </dl>
}

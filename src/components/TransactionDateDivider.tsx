import { IonItemDivider, IonLabel, IonNote } from '@ionic/react'
import { formatCurrencyAmount } from '@/lib/transactionList'
import './TransactionDateDivider.css'

export function TransactionDateDivider({ label, total, currency }: { label: string; total: number | null; currency: string }) {
  return <IonItemDivider sticky className="transactions-date-divider">
    <IonLabel role="heading" aria-level={2}>
      <span className="transactions-date-divider__date">{label}</span>
    </IonLabel>
    {total != null && <IonNote slot="end"
      className={`transactions-date-divider__total ${total < 0 ? 'is-expense' : total > 0 ? 'is-income' : ''}`}>
      {formatCurrencyAmount(total, currency, 2)}
    </IonNote>}
  </IonItemDivider>
}

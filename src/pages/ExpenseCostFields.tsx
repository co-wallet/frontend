import { IonButton, IonInput, IonItem, IonNote } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import { previewExpenseCost, type ExpenseCostDetails, type ExpenseCostInput } from '@/api/expenseCost'
import { ExpenseCostEvidence } from '@/components/ExpenseCostEvidence'
import { filterDecimalInput, parseDecimal } from '@/lib/decimal'
import { formatExactMoney } from '@/lib/transactionAmounts'

const cents = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function ExpenseCostResult({ cost }: { cost: ExpenseCostDetails }) {
  const amount = cost.storageBaseAmount
  return <>
    <p role="status">{amount == null ? 'Не удалось полностью рассчитать стоимость по истории.' : <>
      По истории пополнений · <strong title={formatExactMoney(amount, cost.baseCurrency)}>{cents.format(amount)} {cost.baseCurrency}</strong>
    </>}</p>
    <ExpenseCostEvidence cost={cost} />
  </>
}

interface Props {
  input: ExpenseCostInput
  userId?: string
  baseCurrency: string
  manualAmount: string
  onManualAmountChange: (value: string) => void
}

export function ExpenseCostFields({ input, userId, baseCurrency, manualAmount, onManualAmountChange }: Props) {
  const enabled = input.amount > 0 && !!input.date
  const preview = useQuery({
    queryKey: ['expense-cost-preview', userId, baseCurrency, input],
    queryFn: ({ signal }) => previewExpenseCost(input, signal),
    enabled,
    retry: false,
  })
  return <>
    {enabled && <IonItem lines="none">
      <div className="expense-cost-form" aria-busy={!!preview.isFetching}>
        {preview.isFetching && <p role="status">Рассчитываем стоимость по истории…</p>}
        {preview.isError && <p role="status">Не удалось загрузить расчёт. Сервер повторит его при сохранении.
          <IonButton size="small" fill="clear" onClick={() => void preview.refetch()}>Повторить</IonButton>
        </p>}
        {preview.data && <ExpenseCostResult cost={preview.data} />}
      </div>
    </IonItem>}
    <IonItem>
      <IonInput
        label={`Сумма в ${baseCurrency}`}
        labelPlacement="stacked"
        type="text"
        inputMode="decimal"
        value={manualAmount}
        placeholder="Необязательно"
        onIonInput={(event) => onManualAmountChange(filterDecimalInput(event.detail.value ?? ''))}
      />
    </IonItem>
    <IonNote className="entity-form-note">
      {parseDecimal(manualAmount) > 0
        ? 'Используется ручная сумма. Очистите поле, чтобы вернуть автоматический расчёт.'
        : 'Укажите сумму, если хотите заменить расчёт вручную.'}
    </IonNote>
  </>
}

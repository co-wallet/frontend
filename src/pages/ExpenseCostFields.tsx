import { IonInput, IonItem } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import { previewExpenseCost, type ExpenseCostInput } from '@/api/expenseCost'
import { filterDecimalInput } from '@/lib/decimal'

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
  const automaticAmount = enabled ? preview.data?.storageBaseAmount : undefined
  return <IonItem>
      <IonInput
        label={`Сумма в ${baseCurrency}`}
        labelPlacement="stacked"
        type="text"
        inputMode="decimal"
        value={manualAmount || (automaticAmount == null ? '' : String(automaticAmount))}
        placeholder="Необязательно"
        onIonInput={(event) => onManualAmountChange(filterDecimalInput(event.detail.value ?? ''))}
      />
  </IonItem>
}

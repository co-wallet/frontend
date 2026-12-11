import { IonInput, IonItem } from '@ionic/react'

interface TransactionDescriptionInputProps {
  value: string
  onChange: (value: string) => void
  maxLength?: number
}

export function TransactionDescriptionInput({
  value,
  onChange,
  maxLength,
}: TransactionDescriptionInputProps) {
  return (
    <IonItem>
      <IonInput
        label="Описание"
        labelPlacement="stacked"
        type="text"
        value={value}
        maxlength={maxLength}
        placeholder="Необязательно"
        autocapitalize="sentences"
        onIonInput={(event) => onChange(event.detail.value ?? '')}
      />
    </IonItem>
  )
}

import { IonInput, IonItem } from '@ionic/react'

interface TransactionDescriptionInputProps {
  value: string
  onChange: (value: string) => void
  maxLength?: number
  invalid?: boolean
}

export function TransactionDescriptionInput({
  value,
  onChange,
  maxLength,
  invalid,
}: TransactionDescriptionInputProps) {
  return (
    <IonItem>
      <IonInput
        className={invalid ? 'ion-invalid ion-touched' : undefined}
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

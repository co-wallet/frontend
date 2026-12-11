import { useState, type FormEvent } from 'react'
import { IonButton, IonCheckbox, IonInput, IonItem, IonList, IonModal, IonSelect, IonSelectOption } from '@ionic/react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { accountsApi, type Account } from '@/api/accounts'
import type { BankDraftRowEdit } from '@/api/transactionDrafts'
import type { Transaction, TransactionType } from '@/api/transactions'
import { AppContent } from '@/components/layout/AppContent'
import { EntityFormHeader } from '@/components/EntityForm'
import { filterDecimalInput, parseDecimal } from '@/lib/decimal'
import { TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import type { BankDraftRow } from './BankDraftReview'

interface FormValues {
  accountId: string
  type: TransactionType | ''
  date: string
  amount: string
  description: string
  toAccountId: string
  toAmount: string
  includePossibleDuplicate: boolean
}

const blankValues: FormValues = {
  accountId: '', type: '', date: '', amount: '', description: '', toAccountId: '', toAmount: '', includePossibleDuplicate: false,
}

function statementValues(row: BankDraftRow): FormValues {
  return {
    ...blankValues, type: row.reasons.includes('sign_mismatch') ? '' : row.type ?? '', date: (row.date ?? '').slice(0, 10),
    accountId: row.accountId ?? '', toAccountId: row.toAccountId ?? '', toAmount: String(row.toAmount ?? ''),
    amount: row.signedAmount == null ? '' : String(Math.abs(row.signedAmount)), description: row.description ?? '',
  }
}

function transactionValues(tx: Transaction): FormValues {
  return {
    ...blankValues, accountId: tx.accountId, type: tx.type, date: tx.date.slice(0, 10), amount: String(tx.amount),
    description: tx.description ?? '', toAccountId: tx.toAccountId ?? '', toAmount: String(tx.toAmount ?? ''),
  }
}

function startingValues(row?: BankDraftRow, tx?: Transaction | null) {
  if (!tx) return row ? statementValues(row) : blankValues
  return { ...transactionValues(tx), includePossibleDuplicate: !!row?.matches.length }
}

function replacement(values: FormValues, type: TransactionType, source: Account, destination: Account | undefined): BankDraftRowEdit {
  const amount = parseDecimal(values.amount)
  const row: BankDraftRowEdit = {
    accountId: source.id, currency: source.currency, type, date: values.date,
    description: values.description, signedAmount: type === 'income' ? amount : -amount,
    includePossibleDuplicate: values.includePossibleDuplicate,
  }
  if (destination) {
    row.toAccountId = destination.id
    row.toCurrency = destination.currency
    if (destination.currency !== source.currency) row.toAmount = parseDecimal(values.toAmount)
  }
  return row
}

function AccountField({ label, accounts, value, change }: {
  label: string; accounts: Account[]; value: string; change: (value: string) => void
}) {
  return <IonItem>
    <IonSelect label={label} labelPlacement="stacked" placeholder="Выберите счёт" value={value}
      okText="Выбрать" cancelText="Отмена" onIonChange={event => change(event.detail.value)}>
      {accounts.map(account => <IonSelectOption key={account.id} value={account.id}>{account.name} · {account.currency}</IonSelectOption>)}
    </IonSelect>
  </IonItem>
}

function validTransfer(values: FormValues, source: Account, destination?: Account) {
  if (values.type !== 'transfer') return true
  if (!destination || destination.id === source.id) return false
  return destination.currency === source.currency || parseDecimal(values.toAmount) > 0
}

type UpdateField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => void

function readInput(event: { detail: { value?: string | null } }) {
  return event.detail.value ?? ''
}

function creditCurrency(source?: Account, destination?: Account) {
  return destination && destination.currency !== source?.currency ? destination.currency : undefined
}

function TransferFields({ values, accounts, update, creditCurrency }: {
  values: FormValues; accounts: Account[]; update: UpdateField; creditCurrency?: string;
}) {
  if (values.type !== 'transfer') return null
  return <>
    <AccountField label="Счёт зачисления" accounts={accounts} value={values.toAccountId} change={value => update('toAccountId', value)} />
    {creditCurrency && <IonItem><IonInput label={`Сумма зачисления · ${creditCurrency}`} labelPlacement="stacked"
      inputmode="decimal" value={values.toAmount} onIonInput={event => update('toAmount', filterDecimalInput(readInput(event)))} required /></IonItem>}
  </>
}

function BankDraftFields({ values, accounts, update, source, destination, hasMatches }: {
  values: FormValues; accounts: Account[]; update: UpdateField; source?: Account; destination?: Account; hasMatches: boolean;
}) {
  return <IonList>
    <AccountField label="Счёт" accounts={accounts} value={values.accountId} change={value => update('accountId', value)} />
    <IonItem>
      <IonSelect label="Тип операции" labelPlacement="stacked" placeholder="Выберите тип" value={values.type} okText="Выбрать" cancelText="Отмена"
        onIonChange={event => update('type', event.detail.value)}>
        {Object.entries(TRANSACTION_TYPE_LABELS).map(([type, label]) => <IonSelectOption key={type} value={type}>{label}</IonSelectOption>)}
      </IonSelect>
    </IonItem>
    <IonItem><IonInput label="Дата" labelPlacement="stacked" type="date" value={values.date}
      onIonInput={event => update('date', readInput(event))} required /></IonItem>
    <IonItem><IonInput label={source ? `Сумма · ${source.currency}` : 'Сумма'} labelPlacement="stacked" inputmode="decimal"
      value={values.amount} onIonInput={event => update('amount', filterDecimalInput(readInput(event)))} required /></IonItem>
    <TransferFields values={values} accounts={accounts} update={update}
      creditCurrency={creditCurrency(source, destination)} />
    <IonItem><IonInput label="Описание" labelPlacement="stacked" value={values.description} maxlength={2000}
      onIonInput={event => update('description', readInput(event))} /></IonItem>
    {hasMatches && <IonItem><IonCheckbox checked={values.includePossibleDuplicate}
      onIonChange={event => update('includePossibleDuplicate', event.detail.checked)}>Это отдельная операция</IonCheckbox></IonItem>}
  </IonList>
}

function AccountsStatus({ query }: { query: UseQueryResult<Account[]> }) {
  if (query.isPending) return <p role="status">Загружаем счета…</p>
  if (query.isError) return <div><p role="alert">Не удалось загрузить счета</p><IonButton onClick={() => void query.refetch()}>Повторить</IonButton></div>
  return null
}

function selectedAccount(accounts: Account[], id: string) {
  return accounts.find(account => account.id === id)
}

function validatedEdit(values: FormValues, source?: Account, destination?: Account) {
  if (!source || !values.type || !values.date || parseDecimal(values.amount) <= 0 || !validTransfer(values, source, destination)) return undefined
  return replacement(values, values.type, source, destination)
}

export function BankDraftEditor({ row, tx, userId, saving, open, close, dismiss, save, error }: {
  row?: BankDraftRow; tx?: Transaction | null; userId: string; saving: boolean; open: boolean; error?: string;
  close: () => void; dismiss: () => void; save: (value: BankDraftRowEdit) => void;
}) {
  const [values, setValues] = useState(() => startingValues(row, tx))
  const accountQuery = useQuery({ queryKey: ['accounts', userId, 'draft-edit'], queryFn: () => accountsApi.list() })
  const accounts = accountQuery.data ?? []
  const source = selectedAccount(accounts, values.accountId)
  const destination = values.type === 'transfer' ? selectedAccount(accounts, values.toAccountId) : undefined
  const edit = validatedEdit(values, source, destination)
  const ready = !!edit && !saving
  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues(previous => ({ ...previous, [key]: value }))
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (ready) save(edit)
  }

  return <IonModal isOpen={open} onDidDismiss={dismiss} canDismiss={!saving}>
    <EntityFormHeader title="Исправить строку" onCancel={close} onSubmit={submit} disabled={!ready} pending={saving} />
    <AppContent>
      <AccountsStatus query={accountQuery} />
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <BankDraftFields values={values} accounts={accounts} update={update} source={source} destination={destination} hasMatches={!!row?.matches.length} />
      </form>
    </AppContent>
  </IonModal>
}

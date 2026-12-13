import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { IonButton, IonInput, IonItem, IonLabel, IonList, IonModal, IonNote, IonSelect, IonSelectOption } from '@ionic/react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { accountsApi, type AccountMember } from '@/api/accounts'
import { categoriesApi, type CategoryType } from '@/api/categories'
import { currenciesApi } from '@/api/currencies'
import type { BankDraftRowEdit } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { AccountSelect } from '@/components/AccountSelect'
import { AppContent } from '@/components/layout/AppContent'
import { CategorySelect } from '@/components/CategorySelect'
import { EntityFormHeader } from '@/components/EntityForm'
import { TagInput } from '@/components/TagInput'
import { TransactionDescriptionInput } from '@/components/TransactionDescriptionInput'
import { filterDecimalInput, isValidDecimal, parseDecimal } from '@/lib/decimal'
import { transferSourceAccounts, transferDestinationAccounts } from '@/lib/transferAccounts'
import { needsDefaultCurrencyAmount } from '@/lib/transactionAmounts'
import { TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import { bankDraftAccountQueryKey, type BankDraftRow } from './BankDraftReview'
import {
  bankDraftFieldErrors, bankDraftPayload, bankDraftShares, defaultShareAmounts, initialBankDraftForm,
  type BankDraftAccount, type BankDraftForm, type UpdateField,
} from './bankDraftForm'

const invalidClass = (invalid: boolean) => invalid ? 'ion-invalid ion-touched' : undefined

function DecimalField({ label, value, onChange, invalid, places = 4, calculate }: {
  label: string; value: string; onChange: (value: string) => void; invalid: boolean; places?: number; calculate?: () => void;
}) {
  return <IonItem>
    <IonInput label={label} labelPlacement="stacked" inputmode="decimal" value={value} placeholder="0.00"
      className={invalidClass(invalid)} onIonInput={event => onChange(filterDecimalInput(event.detail.value ?? '', places))} />
    {calculate && <IonButton slot="end" fill="clear" onClick={calculate}>Пересчитать</IonButton>}
  </IonItem>
}

function RequiredFields({ values, accounts, destinations, source, destination, errors, update }: {
  values: BankDraftForm; accounts: BankDraftAccount[]; destinations: BankDraftAccount[]; source?: BankDraftAccount; destination?: BankDraftAccount; errors: ReturnType<typeof bankDraftFieldErrors>; update: UpdateField;
}) {
  return <>
    <AccountSelect label="Счёт" accounts={accounts} value={values.accountId} invalid={errors.accountId}
      onChange={value => update('accountId', value)} />
    <IonItem>
      <IonSelect label="Тип операции" labelPlacement="stacked" placeholder="Выберите тип" value={values.type} okText="Выбрать" cancelText="Отмена"
        className={invalidClass(errors.type)} onIonChange={event => update('type', event.detail.value)}>
        {Object.entries(TRANSACTION_TYPE_LABELS).map(([type, label]) => <IonSelectOption key={type} value={type}>{label}</IonSelectOption>)}
      </IonSelect>
    </IonItem>
    {values.type === 'transfer' && <AccountSelect label="Счёт зачисления" accounts={destinations}
      value={destination?.id ?? ''} invalid={errors.toAccountId} onChange={value => update('toAccountId', value)} />}
    <DecimalField label={source ? `Сумма · ${source.currency}` : 'Сумма'} value={values.amount}
      invalid={errors.amount} onChange={value => update('amount', value)} />
  </>
}

function useCurrencyConversion(amount: string, fromCurrency?: string, toCurrency?: string) {
  const codes = [...new Set([fromCurrency, toCurrency].filter((code): code is string => !!code))].sort()
  const currencies = useQuery({ queryKey: ['currencies', codes.join(',')], queryFn: () => currenciesApi.list(codes), enabled: codes.length === 2 }).data
  const fromRate = currencies?.find(currency => currency.code === fromCurrency)?.rateToUsd
  const toRate = currencies?.find(currency => currency.code === toCurrency)?.rateToUsd
  const total = parseDecimal(amount)
  return fromRate && toRate && total > 0 ? String(Math.round(total * toRate / fromRate * 100) / 100) : undefined
}

function CurrencyFields({ values, update, source, destination, credit, reportingCurrency, errors }: {
  values: BankDraftForm; update: UpdateField; source?: BankDraftAccount; destination?: BankDraftAccount; credit: boolean; reportingCurrency?: string;
  errors: ReturnType<typeof bankDraftFieldErrors>;
}) {
  const toCurrency = credit ? destination?.currency : reportingCurrency
  const converted = useCurrencyConversion(values.amount, source?.currency, toCurrency)
  return <>
    {credit && <DecimalField label={`Сумма зачисления · ${toCurrency}`} value={values.toAmount} invalid={errors.toAmount}
      onChange={value => update('toAmount', value)} calculate={converted ? () => update('toAmount', converted) : undefined} />}
    {reportingCurrency && <DecimalField label={`Сумма в ${reportingCurrency}`} value={values.defaultCurrencyAmount}
      invalid={errors.defaultCurrencyAmount} onChange={value => update('defaultCurrencyAmount', value)}
      calculate={converted ? () => update('defaultCurrencyAmount', converted) : undefined} />}
    {values.type && values.type !== 'transfer' && (reportingCurrency || values.exchangeRate) && <DecimalField
      label="Курс" value={values.exchangeRate} invalid={errors.exchangeRate} places={6}
      onChange={value => update('exchangeRate', value)} />}
  </>
}

function SharesFields({ members, values, invalid, currency, update }: {
  members: AccountMember[]; values: BankDraftForm; invalid: boolean; currency?: string; update: UpdateField;
}) {
  if (members.length < 2) return null
  const defaults = defaultShareAmounts(members, parseDecimal(values.amount))
  const shares = values.shares
  return <IonList aria-label="Распределение долей">
    <IonItem lines="none">
      <IonLabel>Распределение долей</IonLabel>
      <IonButton slot="end" fill="clear" size="small" onClick={() => update('shares', shares ? undefined : defaults)}>
        {shares ? 'Авто' : 'Настроить'}
      </IonButton>
    </IonItem>
    {members.map(member => shares
      ? <DecimalField key={member.userId} label={member.username} value={shares[member.userId] ?? ''}
        invalid={!isValidDecimal(shares[member.userId] ?? '')}
        onChange={value => update('shares', { ...shares, [member.userId]: value })} />
      : <IonItem key={member.userId}><IonLabel>{member.username}</IonLabel><IonNote slot="end">{defaults[member.userId]} {currency}</IonNote></IonItem>)}
    {invalid && <p className="entity-form-error" role="alert">Сумма долей должна совпадать с суммой операции.</p>}
  </IonList>
}

type LoadedBankDraft = ReturnType<typeof useBankDraftData>

function useBankDraftAccounts(values: BankDraftForm, userId: string) {
  const accountQuery = useQuery({ queryKey: bankDraftAccountQueryKey(userId), queryFn: () => accountsApi.list() })
  const accounts = accountQuery.data ?? []
  const externalQuery = useQuery({ queryKey: ['transfer-accounts', userId], queryFn: () => accountsApi.transferAccounts(),
    enabled: values.type === 'transfer' })
  const external = externalQuery.data ?? []
  const sources: BankDraftAccount[] = values.type === 'transfer' ? transferSourceAccounts(accounts, external) : accounts
  const destinations: BankDraftAccount[] = values.type === 'transfer' ? transferDestinationAccounts(accounts, external, values.accountId) : []
  const source = sources.find(account => account.id === values.accountId)
  const destination = destinations.find(account => account.id === values.toAccountId)
  return { accountQuery, externalQuery, accounts, external, sources, destinations, source, destination }
}

function useBankDraftData(values: BankDraftForm, userId: string) {
 const accountData = useBankDraftAccounts(values, userId)
 const { source } = accountData
  const categoryType: CategoryType = values.type === 'income' ? 'income' : 'expense'
  const categories = useQuery({ queryKey: ['categories', categoryType], queryFn: () => categoriesApi.list(categoryType),
    enabled: !!values.type && values.type !== 'transfer' })
  const membersQuery = useQuery({ queryKey: ['account-members', values.accountId], queryFn: () => accountsApi.getMembers(values.accountId),
    enabled: source?.accessMode === 'shared' })
  return { ...accountData, categories, categoryType, membersQuery, members: source?.accessMode === 'shared' ? membersQuery.data ?? [] : [] }
}

function FormLoadStatus({ query, label }: { query: UseQueryResult; label: string }) {
  if (query.isPending) return <p role="status">Загружаем {label}…</p>
  if (query.isError) return <div><p role="alert">Не удалось загрузить {label}</p><IonButton onClick={() => void query.refetch()}>Повторить</IonButton></div>
  return null
}

function checkedShares(members: AccountMember[], values: BankDraftForm) {
  const shares = bankDraftShares(members, values.shares)
  if (!shares) return { shares, sharesInvalid: false, shareFieldsInvalid: false }
  const sharesInvalid = Math.round(shares.reduce((total, share) => total + share.amount, 0) * 10_000)
    !== Math.round(parseDecimal(values.amount) * 10_000)
  const shareFieldsInvalid = members.some(member => !isValidDecimal(values.shares?.[member.userId] ?? ''))
  return { shares, sharesInvalid, shareFieldsInvalid }
}

function creditField(data: LoadedBankDraft, values: BankDraftForm, row?: BankDraftRow) {
  const { source, destination } = data
  if (!destination) return { credit: false, mismatched: false }
  if (destination.currency !== source?.currency) return { credit: true, mismatched: false }
  const credit = !!row?.reasons.some(reason => ['destination_amount_mismatch', 'destination_invalid_amount'].includes(reason))
  return { credit, mismatched: credit && parseDecimal(values.toAmount) !== parseDecimal(values.amount) }
}

function getFormStatus(data: LoadedBankDraft, values: BankDraftForm, row?: BankDraftRow) {
  const { source, destination, members, categories, membersQuery } = data
  const { credit, mismatched } = creditField(data, values, row)
  const errors = bankDraftFieldErrors(values, source, destination, credit)
  if (mismatched) errors.toAmount = true
  const categoryInvalid = values.type !== 'transfer' && !!values.categoryId
    && categories.data?.some(category => category.id === values.categoryId) === false
  const { shares, sharesInvalid, shareFieldsInvalid } = checkedShares(members, values)
  const invalid = [Object.values(errors).some(Boolean), categoryInvalid, sharesInvalid, shareFieldsInvalid,
    source?.accessMode === 'shared' && !membersQuery.data].some(Boolean)
  return { credit, errors, categoryInvalid, shares, sharesInvalid, ready: !invalid }
}

function accountChanged(next: BankDraftForm, previous: BankDraftForm, accounts: BankDraftAccount[]) {
  const currency = (id: string) => accounts.find(account => account.id === id)?.currency
  const currencyChanges = currency(next.accountId) !== currency(previous.accountId)
  return currencyChanges ? { ...next, shares: undefined, exchangeRate: '', defaultCurrencyAmount: '', toAmount: '' }
    : { ...next, shares: undefined }
}

function changeValue<K extends keyof BankDraftForm>(previous: BankDraftForm, key: K, value: BankDraftForm[K], accounts: BankDraftAccount[]) {
  const next = { ...previous, [key]: value }
  if (value === previous[key]) return previous
  if (key === 'type') return { ...next, categoryId: '', exchangeRate: '', defaultCurrencyAmount: '' }
  if (key === 'accountId') return accountChanged(next, previous, accounts)
  if (key === 'toAccountId' && previous.toAccountId && value !== previous.toAccountId) next.toAmount = ''
  return next
}

function BankDraftFormFields({ data, status, values, update, reportingCurrency, onPendingTag }: {
  data: LoadedBankDraft; status: ReturnType<typeof getFormStatus>; values: BankDraftForm; update: UpdateField;
  reportingCurrency?: string; onPendingTag: (tag: string) => void;
}) {
  const { sources, destinations, accountQuery, source, destination, categoryType, categories, members, membersQuery } = data
  return <>
    <IonList>
      <RequiredFields values={values} accounts={sources} destinations={destinations} source={source} destination={destination}
        errors={{ ...status.errors, accountId: !!accountQuery.data && status.errors.accountId }} update={update} />
      <CurrencyFields values={values} update={update} source={source} destination={destination} credit={status.credit}
        errors={status.errors} reportingCurrency={reportingCurrency} />
      {values.type && values.type !== 'transfer' && <>
        <CategorySelect categories={categories.data ?? []} type={categoryType} value={values.categoryId}
          invalid={status.categoryInvalid} onChange={value => update('categoryId', value)} />
        {categories.isError && <FormLoadStatus query={categories} label="категории" />}
      </>}
      <IonItem><IonInput label="Дата" labelPlacement="stacked" type="date" value={values.date}
        className={invalidClass(status.errors.date)} onIonInput={event => update('date', event.detail.value ?? '')} required /></IonItem>
      <TransactionDescriptionInput value={values.description} maxLength={2000} invalid={status.errors.description}
        onChange={value => update('description', value)} />

    </IonList>
    {!source?.ownerUsername && <div className="entity-form-tags">
      <IonLabel className="entity-form-field-label">Теги</IonLabel>
      <TagInput value={values.tags} onChange={value => update('tags', value)} onPendingChange={onPendingTag} />
    </div>}
    {source?.accessMode === 'shared' && <FormLoadStatus query={membersQuery} label="участников счёта" />}
    <SharesFields members={members} values={values} invalid={status.sharesInvalid} currency={source?.currency} update={update} />
  </>
}

export function BankDraftEditor({ row, tx, userId, saving, open, close, dismiss, save, error, details }: {
  row?: BankDraftRow; tx?: Transaction | null; userId: string; saving: boolean; open: boolean; error?: string;
  close: () => void; dismiss: () => void; save: (value: BankDraftRowEdit) => void;
  details?: ReactNode;
}) {
  const [values, setValues] = useState(() => initialBankDraftForm(row, tx))
  const pendingTag = useRef('')
  const userCurrency = useAuthStore(state => state.user?.defaultCurrency ?? 'USD')
  const data = useBankDraftData(values, userId)
  const { accountQuery, source, destination } = data
  const status = getFormStatus(data, values, row)
  const reportingCurrency = row?.defaultCurrency ?? tx?.defaultCurrency ?? userCurrency
  const showReporting = !!values.type && needsDefaultCurrencyAmount(values.type, source?.currency ?? '', reportingCurrency)
  const ready = status.ready && !saving

  function update<K extends keyof BankDraftForm>(key: K, value: BankDraftForm[K]) {
    setValues(previous => normalizeDraftAccounts(changeValue(previous, key, value, data.sources), data))
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (ready && values.type && source) save(bankDraftPayload(values, values.type, source, destination, reportingCurrency, status.shares, pendingTag.current))
  }

  return <IonModal isOpen={open} onDidDismiss={dismiss} canDismiss={!saving}>
    <EntityFormHeader title="Редактирование" onCancel={close} onSubmit={submit} disabled={!ready} pending={saving} />
    <AppContent className="transaction-form-content">
      <FormLoadStatus query={accountQuery} label="счета" />
      {values.type === 'transfer' && <FormLoadStatus query={data.externalQuery} label="чужие счета" />}
      {error && <p role="alert">{error}</p>}
      <form className="bank-draft-form" onSubmit={submit}>
        <BankDraftFormFields data={data} status={status} values={values} update={update}
          reportingCurrency={showReporting ? reportingCurrency : undefined} onPendingTag={value => { pendingTag.current = value }} />
      </form>
      {details}
    </AppContent>
  </IonModal>
}

function normalizeDraftAccounts(values: BankDraftForm, data: LoadedBankDraft): BankDraftForm {
 const sources = values.type === 'transfer' ? transferSourceAccounts(data.accounts, data.external) : data.accounts
 if (values.accountId && !sources.some(account => account.id === values.accountId)) return { ...values, accountId: '', toAccountId: '' }
 const destinations = values.type === 'transfer' ? transferDestinationAccounts(data.accounts, data.external, values.accountId) : []
 return { ...values, toAccountId: destinations.some(account => account.id === values.toAccountId) ? values.toAccountId : '' }
}

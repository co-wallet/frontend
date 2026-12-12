import { IonSelect, IonSelectOption } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { accountsApi } from '@/api/accounts'
import type { TransactionDraftBalance } from '@/api/transactionDrafts'
import { SummaryStripValues } from '@/components/SummaryStrip'
import { bankDraftAccountQueryKey, bankRowSelected, type BankDraftEntry } from './BankDraftReview'
import { draftMoney, draftMoneyFromUnits, draftMoneyUnits } from './draftMoney'

interface DraftAccount {
  id: string
  name?: string
  currency?: string
}

function rememberAccount(accounts: Map<string, DraftAccount>, id?: string, name?: string, currency?: string) {
  if (!id) return
  const known = accounts.get(id)
  accounts.set(id, { id, name: name || known?.name, currency: currency || known?.currency })
}

function bankDraftAccounts(entries: BankDraftEntry[]) {
  const accounts = new Map<string, DraftAccount>()
  for (const { facts } of entries) {
    rememberAccount(accounts, facts.accountId, facts.accountName, facts.currency)
    if (facts.type === 'transfer') rememberAccount(accounts, facts.toAccountId, facts.toAccountName, facts.toCurrency)
  }
  return [...accounts.values()]
}

function bankEntryAffectsAccount({ facts }: BankDraftEntry, accountId: string) {
  return facts.accountId === accountId || (facts.type === 'transfer' && facts.toAccountId === accountId)
}

export function useBankDraftScope(entries: BankDraftEntry[], open: boolean) {
  const [scope, setScope] = useState<string>()
  const accounts = open ? bankDraftAccounts(entries) : []
  const multiple = accounts.length > 1
  const account = multiple && scope === '' ? undefined : accounts.find(item => item.id === scope) ?? accounts[0]
  const accountEntries = account ? entries.filter(entry => bankEntryAffectsAccount(entry, account.id)) : []
  const visibleEntries = multiple && account ? accountEntries : entries
  return { accounts, multiple, account, accountEntries, visibleEntries, setScope }
}

export function BankDraftAccountPicker({ accounts, account, onChange }: {
  accounts: DraftAccount[]; account?: DraftAccount; onChange: (accountId: string) => void;
}) {
  return <IonSelect className="bank-draft__account-picker" label="Счёт" interface="popover"
    value={account?.id ?? ''} onIonChange={event => onChange(event.detail.value)}>
    <IonSelectOption value="">Все счета</IonSelectOption>
    {accounts.map(item => <IonSelectOption key={item.id} value={item.id}>
      {[item.name ?? 'Счёт', item.currency].filter(Boolean).join(' · ')}
    </IonSelectOption>)}
  </IonSelect>
}

const amountErrors = new Set(['invalid_amount', 'sign_mismatch'])

function flowAmount(entries: BankDraftEntry[], type: 'expense' | 'income', currency: string) {
  if (!currency) return '—'
  let units = 0n
  for (const { facts, row } of entries) {
    if (!facts.type) return '—'
    if (facts.type !== type) continue
    if (facts.currency !== currency || facts.signedAmount == null || row.reasons.some(reason => amountErrors.has(reason))) return '—'
    units += draftMoneyUnits(Math.abs(facts.signedAmount))
  }
  return draftMoneyFromUnits(units, currency)
}

function useAccountForecast(account: DraftAccount, balances: TransactionDraftBalance[], userId: string, hasSelectedRows: boolean) {
  const { data: accounts } = useQuery({ queryKey: bankDraftAccountQueryKey(userId), queryFn: () => accountsApi.list(), enabled: !hasSelectedRows })
  const projected = balances.find(balance => balance.accountId === account.id)
  if (projected) return { currency: projected.currency, amount: projected.projected }
  const current = hasSelectedRows ? undefined : accounts?.find(item => item.id === account.id)
  return { currency: current?.currency ?? account.currency ?? '', amount: current?.balance?.totalNative }
}

export function BankDraftAccountSummary({ account, entries, balances, userId }: {
  account: DraftAccount; entries: BankDraftEntry[]; balances: TransactionDraftBalance[]; userId: string;
}) {
  const selected = entries.filter(({ row }) => bankRowSelected(row))
  const { currency, amount } = useAccountForecast(account, balances, userId, selected.length > 0)
  const flows = selected.filter(({ facts }) => facts.accountId === account.id)
  return <SummaryStripValues label={`Сводка · ${account.name ?? 'Счёт'}`} items={[
    { kind: 'balance', label: 'После импорта', amount: amount == null ? '—' : draftMoney(amount, currency) },
    { kind: 'expense', label: 'Расходы', amount: flowAmount(flows, 'expense', currency) },
    { kind: 'income', label: 'Доходы', amount: flowAmount(flows, 'income', currency) },
  ]} />
}

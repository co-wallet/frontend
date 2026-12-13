import { IonSelect, IonSelectOption, useIonViewWillEnter } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { currenciesApi } from '@/api/currencies'
import { transactionAmountInCurrency } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import { accountsApi } from '@/api/accounts'
import type { TransactionDraftBalance } from '@/api/transactionDrafts'
import { SummaryStripValues } from '@/components/SummaryStrip'
import { bankDraftAccountQueryKey, bankRowSelected, bankSourceAmountIsInvalid, bankTransferCredit, bankTransferIsIncoming,
  type BankDraftEntry } from './BankDraftReview'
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
  return facts.accountId === accountId || bankTransferIsIncoming(facts, accountId)
}

export function useBankDraftScope(entries: BankDraftEntry[], open: boolean) {
  const [scope, setScope] = useState('')
  useIonViewWillEnter(() => setScope(''))
  const accounts = open ? bankDraftAccounts(entries) : []
  const multiple = accounts.length > 1
  const account = accounts.find(item => item.id === scope) ?? (multiple ? undefined : accounts[0])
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

const creditAmountErrors = new Set(['destination_invalid_currency', 'destination_invalid_amount', 'destination_amount_mismatch'])

function accountFlow({ facts, row }: BankDraftEntry, accountId: string) {
  const sourceInvalid = bankSourceAmountIsInvalid(row.reasons)
  if (bankTransferIsIncoming(facts, accountId)) {
    const creditInvalid = row.reasons.some(reason => creditAmountErrors.has(reason))
    return { ...bankTransferCredit(facts), type: 'income' as const, invalid: creditInvalid || (facts.toAmount == null && sourceInvalid) }
  }
  return {
    amount: facts.signedAmount, currency: facts.currency,
    type: facts.type === 'transfer' ? 'expense' as const : facts.type, invalid: sourceInvalid,
  }
}

function flowAmount(flows: ReturnType<typeof accountFlow>[], type: 'expense' | 'income', currency: string) {
  if (!currency) return '—'
  const relevant = flows.filter(flow => !flow.type || flow.type === type)
  const knownUnits = relevant.flatMap(flow => {
    if (!flow.type || flow.currency !== currency || flow.amount == null || flow.invalid) return []
    return [draftMoneyUnits(Math.abs(flow.amount))]
  })
  if (!knownUnits.length && relevant.length) return '—'
  return draftMoneyFromUnits(knownUnits.reduce((sum, units) => sum + units, 0n), currency)
}

function useAccountForecast(account: DraftAccount, balances: TransactionDraftBalance[], userId: string, hasSelectedRows: boolean) {
  const { data: accounts } = useQuery({ queryKey: bankDraftAccountQueryKey(userId), queryFn: () => accountsApi.list(), enabled: !hasSelectedRows })
  const projected = balances.find(balance => balance.accountId === account.id)
  if (projected) return { currency: projected.currency, amount: projected.projected }
  const current = hasSelectedRows ? undefined : accounts?.find(item => item.id === account.id)
  return { currency: current?.currency ?? account.currency ?? '', amount: current?.balance?.totalNative }
}

export function BankDraftAccountSummary(props: {
  account?: DraftAccount; entries: BankDraftEntry[]; balances: TransactionDraftBalance[]; userId: string; estimated: boolean;
}) {
  return props.account ? <SingleAccountSummary {...props} account={props.account} /> : <AllAccountsSummary {...props} />
}

function SingleAccountSummary({ account, entries, balances, userId, estimated }: {
  account: DraftAccount; entries: BankDraftEntry[]; balances: TransactionDraftBalance[]; userId: string; estimated: boolean;
}) {
  const selected = entries.filter(({ row }) => bankRowSelected(row))
  const { currency, amount } = useAccountForecast(account, balances, userId, selected.length > 0)
  const flows = selected.map(entry => accountFlow(entry, account.id))
  return <SummaryStripValues label={`Сводка · ${account.name ?? 'Счёт'}`} items={[
    { kind: 'balance', label: estimated ? 'Прогноз' : 'После применения', amount: amount == null ? '—' : draftMoney(amount, currency) },
    { kind: 'expense', label: 'Расходы', amount: flowAmount(flows, 'expense', currency) },
    { kind: 'income', label: 'Доходы', amount: flowAmount(flows, 'income', currency) },
  ]} />
}

function AllAccountsSummary({ entries, balances, estimated, userId }: {
  entries: BankDraftEntry[]; balances: TransactionDraftBalance[]; estimated: boolean; userId: string;
}) {
  const base = useAuthStore(s => s.user?.defaultCurrency ?? 'USD')
  const codes = [...new Set([base, ...balances.map(b => b.currency), ...entries.flatMap(e => [e.facts.currency, e.facts.toCurrency]).filter((code): code is string => !!code)])].sort()
  const { data: rates = [] } = useQuery({ queryKey: ['currencies', codes], queryFn: () => currenciesApi.list(codes), enabled: codes.length > 1, staleTime: 60_000 })
  const { data: accounts } = useQuery({ queryKey: bankDraftAccountQueryKey(userId), queryFn: () => accountsApi.list() })
  const owned = new Set((accounts ?? balances.map(b => ({ id: b.accountId }))).map(a => a.id))
  const flows = selectedFlows(entries, owned).map(item => convertFlow(item, base, rates))
  const projected = balances.map(b => transactionAmountInCurrency({ amount: Number(b.projected), currency: b.currency, defaultCurrency: null, defaultCurrencyAmount: null }, base, rates))
  return <SummaryStripValues label="Сводка · Все счета" items={[
    { kind: 'balance', label: estimated ? 'Прогноз' : 'После применения', amount: projected.length ? sumKnown(projected, base) : '—' },
    { kind: 'expense', label: 'Расходы', amount: sumFlows(flows, 'expense', base) },
    { kind: 'income', label: 'Доходы', amount: sumFlows(flows, 'income', base) },
  ]} />
}
function selectedFlows(entries: BankDraftEntry[], owned: Set<string>) {
  return entries.filter(({ row }) => bankRowSelected(row)).flatMap(entry => {
    const id = flowAccount(entry, owned)
    return id == null ? [] : [{ facts: entry.facts, flow: accountFlow(entry, id) }]
  })
}
function flowAccount({ facts }: BankDraftEntry, owned: Set<string>) {
  if (facts.type !== 'transfer') return facts.accountId ?? ''
  const source = owned.has(facts.accountId ?? '')
  const destination = owned.has(facts.toAccountId ?? '')
  if (source === destination) return
  return source ? facts.accountId : facts.toAccountId
}
function convertFlow({ facts, flow }: ReturnType<typeof selectedFlows>[number], base: string, rates: import('@/api/currencies').Currency[]) {
  const equivalent = facts.currency === flow.currency ? facts.defaultCurrencyAmount ?? null : null
  const amount = !flow.type || flow.amount == null || flow.invalid ? null : transactionAmountInCurrency({
    amount: Math.abs(flow.amount), currency: flow.currency ?? '', defaultCurrency: facts.defaultCurrency ?? null, defaultCurrencyAmount: equivalent,
  }, base, rates)
  return { type: flow.type, amount }
}
function sumFlows(flows: ReturnType<typeof convertFlow>[], type: 'income' | 'expense', base: string) {
  return sumKnown(flows.filter(flow => !flow.type || flow.type === type).map(flow => flow.amount), base)
}
function sumKnown(values: (number | null)[], currency: string) {
  if (values.some(value => value == null)) return '—'
  return draftMoneyFromUnits(values.reduce<bigint>((sum, value) => sum + draftMoneyUnits(value ?? 0), 0n), currency)
}

import { IonSelect, IonSelectOption, useIonViewWillEnter } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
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

export function BankDraftAccountSummary({ account, entries, balances, userId, estimated }: {
  account: DraftAccount; entries: BankDraftEntry[]; balances: TransactionDraftBalance[]; userId: string; estimated: boolean;
}) {
  const selected = entries.filter(({ row }) => bankRowSelected(row))
  const { currency, amount } = useAccountForecast(account, balances, userId, selected.length > 0)
  const flows = selected.map(entry => accountFlow(entry, account.id))
  return <SummaryStripValues label={`Сводка · ${account.name ?? 'Счёт'}`} items={[
    { kind: 'balance', label: estimated ? 'Прогноз' : 'После импорта', amount: amount == null ? '—' : draftMoney(amount, currency) },
    { kind: 'expense', label: 'Расходы', amount: flowAmount(flows, 'expense', currency) },
    { kind: 'income', label: 'Доходы', amount: flowAmount(flows, 'income', currency) },
  ]} />
}

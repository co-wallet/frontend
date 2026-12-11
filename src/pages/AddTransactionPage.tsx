import { EntityFormHeader, EntityFormSection, EntityFormSelect, EntityFormError } from '@/components/EntityForm'
import { AppContent } from '@/components/layout/AppContent'
import { useState, useEffect, useRef } from 'react'
import { useHistory, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  IonPage, IonSpinner, IonButton, IonLabel, IonSelectOption, IonItem, IonInput,
  IonText, IonNote, IonIcon,
} from '@ionic/react'
import { refreshOutline } from 'ionicons/icons'
import { transactionsApi, type CreateTransactionDto, type TransactionType } from '@/api/transactions'
import { accountsApi, type AccountMember } from '@/api/accounts'
import { categoriesApi } from '@/api/categories'
import { currenciesApi } from '@/api/currencies'
import { TagInput } from '@/components/TagInput'
import { transferSourceAccounts, transferDestinationAccounts } from '@/lib/transferAccounts'
import { AccountSelect } from '@/components/AccountSelect'
import { CategorySelect } from '@/components/CategorySelect'
import { TransactionDescriptionInput } from '@/components/TransactionDescriptionInput'
import { useAuthStore } from '@/store/authStore'
import { parseDecimal, filterDecimalInput, isValidDecimal } from '@/lib/decimal'
import { localDateISO } from '@/lib/date'
import { needsDefaultCurrencyAmount } from '@/lib/transactionAmounts'
import { ExpenseCostFields } from './ExpenseCostFields'
import {
  finishTransactionCreation,
  transactionCreationDefaults,
} from '@/lib/transactionNavigation'

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Расход' },
  { value: 'income', label: 'Доход' },
  { value: 'transfer', label: 'Перевод' },
]

function roundCents(v: number): number {
  return Math.round(v * 100) / 100
}

export function AddTransactionPage() {
  const history = useHistory()
  const location = useLocation<unknown>()
  const searchParams = new URLSearchParams(location.search)
  const creationDefaults = transactionCreationDefaults(searchParams)
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const userDefaultCurrency = user?.defaultCurrency ?? 'USD'

  const [type, setType] = useState<TransactionType>(creationDefaults.type ?? 'expense')
  const [accountId, setAccountId] = useState(creationDefaults.accountId ?? '')
  const [toAccountId, setToAccountId] = useState('')
  const externalAccountsQuery = useQuery({
    queryKey: ['transfer-accounts'],
    queryFn: () => accountsApi.transferAccounts(),
    enabled: type === 'transfer',
    retry: false,
  })
  const externalAccounts = type === 'transfer' ? externalAccountsQuery.data ?? [] : []

  const [amount, setAmount] = useState('')
  const [defaultCurrencyAmountStr, setDefaultCurrencyAmountStr] = useState('')
  const [manualExpenseAmount, setManualExpenseAmount] = useState('')
  const [toAmountStr, setToAmountStr] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(creationDefaults.date ?? localDateISO())
  const [tags, setTags] = useState<string[]>([])
  const pendingTagRef = useRef('')

  const [customShares, setCustomShares] = useState(false)
  const [shareAmounts, setShareAmounts] = useState<Record<string, string>>({})

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => accountsApi.list(),
  })

  const accountCurrencyCodes = accounts.map((a) => a.currency)
  const extraCodes = [...new Set([userDefaultCurrency, ...accountCurrencyCodes, ...externalAccounts.map((a) => a.currency)])]
  const { data: currencies = [] } = useQuery({
    queryKey: ['currencies', extraCodes.sort().join(',')],
    queryFn: () => currenciesApi.list(extraCodes),
    staleTime: 60_000,
  })

  const sourceAccounts = type === 'transfer' ? transferSourceAccounts(accounts, externalAccounts) : accounts
  const selectedAccount = sourceAccounts.find((a) => a.id === accountId)
  const incomingTransfer = type === 'transfer' && !!selectedAccount && !accounts.some((a) => a.id === accountId)
  const isShared = selectedAccount != null && 'accessMode' in selectedAccount && selectedAccount.accessMode === 'shared'

  const { data: members = [] } = useQuery<AccountMember[]>({
    queryKey: ['account-members', accountId],
    queryFn: () => accountsApi.getMembers(accountId),
    enabled: !!accountId && isShared,
  })

  const catType = type === 'income' ? 'income' : 'expense'
  const { data: categories = [] } = useQuery({
    queryKey: ['categories', catType],
    queryFn: () => categoriesApi.list(catType),
    enabled: type !== 'transfer',
  })

  useEffect(() => {
    if (!isShared || !members.length || customShares) return
    const total = parseDecimal(amount)
    if (total <= 0) return
    const newAmounts: Record<string, string> = {}
    let distributed = 0
    members.forEach((m, i) => {
      if (i < members.length - 1) {
        const share = roundCents(total * m.defaultShare)
        distributed += share
        newAmounts[m.userId] = String(share)
      } else {
        newAmounts[m.userId] = String(roundCents(total - distributed))
      }
    })
    setShareAmounts(newAmounts)
  }, [amount, members, isShared, customShares])

  useEffect(() => {
    setCustomShares(false)
    setShareAmounts({})
  }, [accountId])

  useEffect(() => {
    setCategoryId('')
  }, [type])

  const accountCurrency = selectedAccount?.currency ?? ''
  const destinationAccounts = transferDestinationAccounts(accounts, externalAccounts, accountId)
  const toAccount = destinationAccounts.find((a) => a.id === toAccountId && a.id !== accountId)
  const toAccountCurrency = toAccount?.currency ?? ''
  const isCrossCurrencyTransfer = type === 'transfer' && !!accountCurrency && !!toAccountCurrency && toAccountCurrency !== accountCurrency
  const needsDefaultCurrency = needsDefaultCurrencyAmount(
    type,
    accountCurrency,
    userDefaultCurrency,
  )
  const showExpenseCost = type === 'expense' && needsDefaultCurrency
  const showIncomeConversion = type === 'income' && needsDefaultCurrency

  useEffect(() => {
    if (!isCrossCurrencyTransfer) {
      setToAmountStr('')
      return
    }
    const total = parseDecimal(amount)
    if (total <= 0) {
      setToAmountStr('')
      return
    }
    const fromRate = currencies.find((c) => c.code === accountCurrency)?.rateToUsd ?? 0
    const toRate = currencies.find((c) => c.code === toAccountCurrency)?.rateToUsd ?? 0
    if (fromRate <= 0 || toRate <= 0) return
    setToAmountStr(String(roundCents(total * toRate / fromRate)))
  }, [amount, accountCurrency, toAccountCurrency, isCrossCurrencyTransfer, currencies])

  useEffect(() => {
    if (!showIncomeConversion) {
      setDefaultCurrencyAmountStr('')
      return
    }
    const total = parseDecimal(amount)
    if (total <= 0) {
      setDefaultCurrencyAmountStr('')
      return
    }
    const acctRate = currencies.find((c) => c.code === accountCurrency)?.rateToUsd ?? 0
    const defRate = currencies.find((c) => c.code === userDefaultCurrency)?.rateToUsd ?? 0
    if (acctRate <= 0 || defRate <= 0) return
    const converted = roundCents(total * defRate / acctRate)
    setDefaultCurrencyAmountStr(String(converted))
  }, [amount, accountCurrency, userDefaultCurrency, currencies, showIncomeConversion])

  const sharesSum = Object.values(shareAmounts).reduce((s, v) => s + parseDecimal(v), 0)
  const totalAmount = parseDecimal(amount)
  const amountValid = isValidDecimal(amount) && totalAmount > 0
  const sharesValid = !isShared || members.length <= 1 || Math.abs(sharesSum - totalAmount) <= 0.01
  const invalidManualAmount = showExpenseCost && !!manualExpenseAmount && !(parseDecimal(manualExpenseAmount) > 0)
  const invalidTransfer = type === 'transfer' && (!toAccount || (isCrossCurrencyTransfer && !(isValidDecimal(toAmountStr) && parseDecimal(toAmountStr) > 0)))
  const cannotSubmit = !amountValid || !sharesValid || !selectedAccount || !date || invalidManualAmount || invalidTransfer

  const createMutation = useMutation({
    mutationFn: transactionsApi.create,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['expense-cost-preview'] })
      qc.invalidateQueries({ queryKey: ['accounts'] })
      qc.invalidateQueries({ queryKey: ['analytics'] })
      qc.invalidateQueries({ queryKey: ['tags'] })
      finishTransactionCreation(history, location.state)
    },
  })

  function handleSubmit() {
    if (cannotSubmit) return

    const pendingTrimmed = pendingTagRef.current.trim().toLowerCase()
    const allTags = pendingTrimmed && !tags.includes(pendingTrimmed)
      ? [...tags, pendingTrimmed]
      : tags

    const txCurrency = selectedAccount?.currency ?? userDefaultCurrency
    const dcaValue = parseDecimal(showExpenseCost ? manualExpenseAmount : defaultCurrencyAmountStr)
    const dto: CreateTransactionDto = {
      accountId,
      type,
      amount: totalAmount,
      currency: txCurrency,
      date: date + 'T00:00:00Z',
      ...(type !== 'transfer' && categoryId ? { categoryId } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(type === 'transfer' && toAccountId ? { toAccountId, ...(isCrossCurrencyTransfer && parseDecimal(toAmountStr) > 0 ? { toAmount: parseDecimal(toAmountStr) } : {}) } : {}),
      ...(!incomingTransfer && allTags.length > 0 ? { tags: allTags } : {}),
      ...(needsDefaultCurrency && dcaValue > 0
        ? { defaultCurrency: userDefaultCurrency, defaultCurrencyAmount: dcaValue }
        : {}),
    }

    if (isShared && members.length > 1) {
      dto.shares = members.map((m) => ({
        userId: m.userId,
        amount: parseDecimal(shareAmounts[m.userId] ?? '0'),
      }))
    }

    createMutation.mutate(dto)
  }

  const otherAccounts = destinationAccounts.filter((a) => a.id !== accountId)

  function renderCurrencyRate() {
    if (!selectedAccount) return null
    if (isCrossCurrencyTransfer) {
      const fromRate = currencies.find((c) => c.code === accountCurrency)?.rateToUsd ?? 0
      const toRate = currencies.find((c) => c.code === toAccountCurrency)?.rateToUsd ?? 0
      if (fromRate <= 0 || toRate <= 0) return null
      const rate = toRate / fromRate
      return (
        <div className="entity-form-rate">
          <IonNote className="entity-form-note">
            {rate >= 1
              ? `1 ${accountCurrency} = ${rate.toFixed(4)} ${toAccountCurrency}`
              : `1 ${toAccountCurrency} = ${(1 / rate).toFixed(4)} ${accountCurrency}`}
          </IonNote>
        </div>
      )
    }
    if (!showIncomeConversion) return null
    const acctRate = currencies.find((c) => c.code === selectedAccount.currency)?.rateToUsd ?? 0
    const defRate = currencies.find((c) => c.code === userDefaultCurrency)?.rateToUsd ?? 0
    if (acctRate <= 0 || defRate <= 0) return null
    const rate = acctRate / defRate
    return (
      <div className="entity-form-rate">
        <IonNote className="entity-form-note">
          {rate >= 1
            ? `1 ${userDefaultCurrency} = ${rate.toFixed(4)} ${selectedAccount.currency}`
            : `1 ${selectedAccount.currency} = ${(1 / rate).toFixed(4)} ${userDefaultCurrency}`}
        </IonNote>
      </div>
    )
  }

  return (
    <IonPage>
      <EntityFormHeader
        title="Новая транзакция"
        onCancel={() => finishTransactionCreation(history, location.state)}
        onSubmit={handleSubmit}
        pending={createMutation.isPending}
        disabled={cannotSubmit}
      />

      <AppContent className="transaction-form-content">
        <div>
          <EntityFormSection title="Основное">
            <IonItem>
              <EntityFormSelect label="Тип" value={type}
                onIonChange={(event) => {
                  setManualExpenseAmount('')
                  setType(event.detail.value as TransactionType)
                }}>
                {TYPE_OPTIONS.map((option) => (
                  <IonSelectOption key={option.value} value={option.value}>{option.label}</IonSelectOption>
                ))}
              </EntityFormSelect>
            </IonItem>
            {type === 'transfer' && <>
              {externalAccountsQuery.isFetching && <IonSpinner />}
              {externalAccountsQuery.isError && <EntityFormError>Не удалось загрузить чужие счета.
                <IonButton fill="clear" onClick={() => void externalAccountsQuery.refetch()}>Повторить</IonButton>
              </EntityFormError>}
            </>}

            {/* Account */}
            <AccountSelect
              label={type === 'transfer' ? 'Со счёта' : 'Счёт'}
              accounts={sourceAccounts}
              value={accountId}
              onChange={(id) => {
                setManualExpenseAmount('')
                setAccountId(id)
                if (!transferDestinationAccounts(accounts, externalAccounts, id).some((a) => a.id === toAccountId)) setToAccountId('')
              }}
            />

            {/* To account (transfer) */}
            {type === 'transfer' && (<>
              <AccountSelect
                label="На счёт"
                accounts={otherAccounts}
                value={toAccountId}
                onChange={setToAccountId}
              />
            </>)}

            {/* Amount */}
            <IonItem>
              <IonInput
                label={`Сумма${selectedAccount ? ` (${selectedAccount.currency})` : ''}`}
                labelPlacement="stacked"
                type="text"
                inputMode="decimal"
                value={amount}
                placeholder="0.00"
                onIonInput={(e) => setAmount(filterDecimalInput(e.detail.value ?? ''))}
              />
            </IonItem>
            {renderCurrencyRate()}

            {/* To-amount (cross-currency transfer) */}
            {isCrossCurrencyTransfer && (
              <>
                <IonItem>
                  <IonInput
                    label={`Сумма на счёт (${toAccountCurrency})`}
                    labelPlacement="stacked"
                    type="text"
                    inputMode="decimal"
                    value={toAmountStr}
                    placeholder="0.00"
                    onIonInput={(e) => setToAmountStr(filterDecimalInput(e.detail.value ?? ''))}
                  />
                  <IonButton
                    slot="end"
                    fill="clear"
                    onClick={() => {
                      const total = parseDecimal(amount)
                      if (total <= 0) return
                      const fromRate = currencies.find((c) => c.code === accountCurrency)?.rateToUsd ?? 0
                      const toRate = currencies.find((c) => c.code === toAccountCurrency)?.rateToUsd ?? 0
                      if (fromRate <= 0 || toRate <= 0) return
                      setToAmountStr(String(roundCents(total * toRate / fromRate)))
                    }}
                  >
                    <IonIcon slot="icon-only" icon={refreshOutline} />
                  </IonButton>
                </IonItem>
                <IonNote className="entity-form-note">
                  Сумма, которая поступит на целевой счёт. Можно скорректировать вручную.
                </IonNote>
              </>
            )}

            {/* Default currency amount */}
            {showExpenseCost && <ExpenseCostFields
              input={{ accountId, date, amount: amountValid ? totalAmount : 0 }}
              userId={user?.id}
              baseCurrency={userDefaultCurrency}
              manualAmount={manualExpenseAmount}
              onManualAmountChange={setManualExpenseAmount}
            />}
            {showIncomeConversion && (
              <>
                <IonItem>
                  <IonInput
                    label={`Сумма в ${userDefaultCurrency}`}
                    labelPlacement="stacked"
                    type="text"
                    inputMode="decimal"
                    value={defaultCurrencyAmountStr}
                    placeholder="0.00"
                    onIonInput={(e) => setDefaultCurrencyAmountStr(filterDecimalInput(e.detail.value ?? ''))}
                  />
                  <IonButton
                    slot="end"
                    fill="clear"
                    onClick={() => {
                      const total = parseDecimal(amount)
                      if (total <= 0) return
                      const acctRate = currencies.find((c) => c.code === accountCurrency)?.rateToUsd ?? 0
                      const defRate = currencies.find((c) => c.code === userDefaultCurrency)?.rateToUsd ?? 0
                      if (acctRate <= 0 || defRate <= 0) return
                      setDefaultCurrencyAmountStr(String(roundCents(total * defRate / acctRate)))
                    }}
                  >
                    <IonIcon slot="icon-only" icon={refreshOutline} />
                  </IonButton>
                </IonItem>
                <IonNote className="entity-form-note">
                  Автоматически рассчитано по текущему курсу. Можно скорректировать вручную.
                </IonNote>
              </>
            )}

            {/* Category */}
            {type !== 'transfer' && (
              <CategorySelect
                categories={categories}
                type={catType}
                value={categoryId}
                onChange={setCategoryId}
              />
            )}

            {/* Date */}
            <IonItem>
              <IonInput
                label="Дата"
                labelPlacement="stacked"
                type="date"
                value={date}
                onIonInput={(e) => setDate(e.detail.value ?? localDateISO())}
              />
            </IonItem>

            {/* Description */}
            <TransactionDescriptionInput value={description} onChange={setDescription} />
          </EntityFormSection>

          {!incomingTransfer && <EntityFormSection title="Дополнительно">
            <div className="entity-form-tags">
              <IonLabel className="entity-form-field-label">Теги</IonLabel>
              <TagInput value={tags} onChange={setTags} onPendingChange={(v) => { pendingTagRef.current = v }} />
            </div>
          </EntityFormSection>}

          {/* Shares */}
          {isShared && members.length > 1 && (
            <EntityFormSection title="Доли">
              <IonItem lines="none">
                <IonLabel>Распределение долей</IonLabel>
                <IonButton
                  slot="end"
                  fill="clear"
                  size="small"
                  onClick={() => setCustomShares((v) => !v)}
                >
                  {customShares ? 'Авто' : 'Настроить'}
                </IonButton>
              </IonItem>
              {members.map((m) => (
                <IonItem key={m.userId}>
                  <IonLabel>{m.username}</IonLabel>
                  {customShares ? (
                    <IonInput
                      slot="end"
                      type="text"
                      inputMode="decimal"
                      value={shareAmounts[m.userId] ?? ''}
                      style={{ textAlign: 'right', maxWidth: 120 }}
                      onIonInput={(e) => {
                        const newVal = filterDecimalInput(e.detail.value ?? '')
                        const newAmt = parseDecimal(newVal)
                        setShareAmounts((prev) => {
                          const others = members.filter((om) => om.userId !== m.userId)
                          const otherSum = others.reduce((s, om) => s + parseDecimal(prev[om.userId] ?? '0'), 0)
                          const remaining = Math.max(0, totalAmount - newAmt)
                          const next: Record<string, string> = { ...prev, [m.userId]: newVal }
                          if (others.length === 0) return next
                          if (otherSum > 0.01) {
                            let distributed = 0
                            others.forEach((om, i) => {
                              if (i < others.length - 1) {
                                const part = roundCents(parseDecimal(prev[om.userId] ?? '0') * remaining / otherSum)
                                next[om.userId] = String(part)
                                distributed += part
                              } else {
                                next[om.userId] = String(roundCents(remaining - distributed))
                              }
                            })
                          } else {
                            let distributed = 0
                            others.forEach((om, i) => {
                              if (i < others.length - 1) {
                                const part = roundCents(remaining / others.length)
                                next[om.userId] = String(part)
                                distributed += part
                              } else {
                                next[om.userId] = String(roundCents(remaining - distributed))
                              }
                            })
                          }
                          return next
                        })
                      }}
                    />
                  ) : (
                    <IonNote slot="end">
                      {shareAmounts[m.userId] ?? '0.00'} {selectedAccount?.currency}
                    </IonNote>
                  )}
                </IonItem>
              ))}
              {customShares && !sharesValid && (
                <IonText color="danger" style={{ display: 'block', padding: '4px 16px', fontSize: '0.75rem' }}>
                  Сумма долей ({sharesSum.toFixed(2)}) должна равняться сумме транзакции ({totalAmount.toFixed(2)})
                </IonText>
              )}
            </EntityFormSection>
          )}

          <EntityFormError>{createMutation.error && (
            isAxiosError(createMutation.error) && createMutation.error.response?.status === 409
              ? 'История операций обновляется. Повторите сохранение.'
              : 'Ошибка. Проверьте данные и попробуйте ещё раз.'
          )}</EntityFormError>
        </div>
      </AppContent>
    </IonPage>
  )
}

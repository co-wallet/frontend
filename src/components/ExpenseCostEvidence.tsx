import type { ExpenseCostDetails, ExpenseCostPart, ExpenseCostRate, ExpenseCostSource } from '@/api/expenseCost'
import { formatExactMoney } from '@/lib/transactionAmounts'
import './ExpenseCostEvidence.css'

const rates = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 12 })

const issueTitles: Record<string, string> = {
  unconfirmed_opening_balance: 'Начальный остаток не имеет подтверждённого курса',
  income_without_cost: 'Пополнение без известной стоимости',
  insufficient_history: 'Недостаточно истории пополнений',
  history_unavailable: 'Часть истории недоступна',
  incomplete_transfer: 'В переводе не хватает данных',
  order_uncertain: 'Порядок операций за день неясен',
  fee_link_uncertain: 'Нужно уточнить связь комиссии с переводом',
  fee_cannot_be_allocated: 'Комиссию нельзя учесть в стоимости пополнения',
  fee_timing_uncertain: 'Неясно, когда была списана комиссия',
  expense_allocated_to_transfer: 'Этот расход уже учтён как комиссия за перевод',
  amount_out_of_range: 'Сумма вне диапазона расчёта',
}

function RateLine({ value }: { value: ExpenseCostRate }) {
  return <span>Курс {`1 ${value.fromCurrency} = ${rates.format(value.toPerFrom)} ${value.toCurrency}`}</span>
}

function Issues({ items }: { items: ExpenseCostDetails['issues'] }) {
  if (!items.length) return null
  return <ul className="expense-cost__issues">
    {[...new Set(items.map(item => item.code))].map(code => <li key={code}>{issueTitles[code] ?? 'Нужно уточнить основание расчёта'}</li>)}
  </ul>
}

function CostSource({ source }: { source: ExpenseCostSource }) {
  return <li>
    <strong>Перевод от {source.date.slice(0, 10)}</strong>
    {source.rate && <RateLine value={source.rate} />}
    {source.fees.map(fee => <span key={fee.expenseId}>
      Комиссия {fee.side === 'debit' ? 'со счёта списания' : 'со счёта пополнения'} · {fee.amount == null ? 'Сумма неизвестна' : formatExactMoney(fee.amount, fee.currency)}
    </span>)}
    {!source.fees.length && source.feesConfirmed && <span>Без отдельной комиссии</span>}
  </li>
}

function CostPart({ part, cost }: { part: ExpenseCostPart; cost: ExpenseCostDetails }) {
  return <li className="expense-cost__part">
    <strong>{formatExactMoney(part.amount, cost.currency)} → {part.baseAmount == null ? 'Стоимость неизвестна' : formatExactMoney(part.baseAmount, cost.baseCurrency)}</strong>
    {part.rate && <RateLine value={part.rate} />}
    {!!part.sources.length && <ul className="expense-cost__sources">
      {part.sources.map(source => <CostSource key={source.transferId} source={source} />)}
    </ul>}
    <Issues items={part.issues} />
  </li>
}

export function ExpenseCostEvidence({ cost }: { cost: ExpenseCostDetails }) {
  return <>
    {cost.unknownAmount > 0 && <p>Известная стоимость {formatExactMoney(cost.knownBaseAmount, cost.baseCurrency)} · Без расчёта {formatExactMoney(cost.unknownAmount, cost.currency)}</p>}
    <Issues items={cost.issues} />
    {!!cost.parts.length && <details className="expense-cost__details">
      <summary>Разбивка по пополнениям</summary>
      <ol className="expense-cost__parts">
        {cost.parts.map((part, index) => <CostPart key={index} part={part} cost={cost} />)}
      </ol>
    </details>}
  </>
}

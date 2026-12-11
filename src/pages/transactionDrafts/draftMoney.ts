import { formatExactMoney } from '@/lib/transactionAmounts'

const INTEGER = new Intl.NumberFormat('ru-RU')

export function draftMoney(value: string | number, currency: string) {
  if (typeof value === 'number') return formatExactMoney(value, currency)
  const [whole, fraction] = value.replace(/^-/, '').split('.')
  const decimals = fraction?.replace(/0+$/, '')
  return `${value.startsWith('-') ? '−' : ''}${INTEGER.format(BigInt(whole))}${decimals ? `,${decimals.padEnd(2, '0')}` : ''} ${currency}`
}

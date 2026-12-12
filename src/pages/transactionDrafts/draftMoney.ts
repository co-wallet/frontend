import { formatExactMoney } from '@/lib/transactionAmounts'

const INTEGER = new Intl.NumberFormat('ru-RU')

export function draftMoney(value: string | number, currency: string) {
  if (typeof value === 'number') return formatExactMoney(value, currency)
  const [whole, fraction] = value.replace(/^-/, '').split('.')
  const decimals = fraction?.replace(/0+$/, '')
  return `${value.startsWith('-') ? '−' : ''}${INTEGER.format(BigInt(whole))}${decimals ? `,${decimals.padEnd(2, '0')}` : ''} ${currency}`
}

export function draftMoneyUnits(amount: number) {
  return BigInt(amount.toFixed(4).replace('.', ''))
}

export function draftMoneyFromUnits(units: bigint, currency: string) {
  const absolute = units < 0n ? -units : units
  const sign = units < 0n ? '-' : ''
  const fraction = (absolute % 10_000n).toString().padStart(4, '0')
  return draftMoney(`${sign}${absolute / 10_000n}.${fraction}`, currency)
}

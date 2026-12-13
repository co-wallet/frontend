import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Transaction } from '@/api/transactions'
import type { DraftConflictReason, TransactionDraftProposal } from '@/api/transactionDrafts'
import { DraftProposalRows } from './DraftProposalRows'

vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: [] }) }))
vi.mock('@/store/authStore', () => ({ useAuthStore: (select: (s: unknown) => unknown) => select({ user: { defaultCurrency: 'RUB' } }) }))
vi.mock('./BankDraftEditor', () => ({ BankDraftEditor: () => null }))
vi.mock('@/components/layout/AppContent', () => ({ AppContent: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('@ionic/react', () => {
  const block = ({ children }: { children: ReactNode }) => <div>{children}</div>
  return { IonList: block, IonItemGroup: block, IonLabel: block, IonItem: block, IonItemDivider: block,
    IonNote: ({ children, className }: { children: ReactNode; className: string }) => <span className={className}>{children}</span>,
    IonIcon: () => null, IonCheckbox: () => <input type="checkbox" />, IonModal: block, IonHeader: block, IonToolbar: block,
    IonTitle: block, IonButtons: block, IonButton: block,
  }
})
const saved: Transaction = { id: 'saved', accountId: 'euro', accountName: 'Евро', type: 'expense', currency: 'EUR', amount: 2,
  defaultCurrency: 'RUB', defaultCurrencyAmount: 100, toAccountId: null, toAmount: null, exchangeRate: null, categoryId: null,
  description: 'Кофе', date: '2026-12-10', shares: [], tags: [], createdAt: '', createdBy: 'user' }
const patch: TransactionDraftProposal = { id: 'patch', kind: 'update', status: 'pending', before: saved, after: { ...saved, defaultCurrencyAmount: 300 } }
const conflictTitles: Record<DraftConflictReason, string> = { access_changed: 'Доступ', stale_transaction: 'Версия', invalid_proposal: 'Поля', not_pending: 'Статус', stale_cost_basis: 'Суммы', cost_history_busy: 'История', bank_duplicate: 'Дубль' }
function render(proposal = patch) {
  return renderToStaticMarkup(<DraftProposalRows draft={{ id: 'draft', source: 'transaction_batch', status: 'draft', version: 1, createdAt: '', proposals: [proposal] }}
    userId="user" conflictTitles={conflictTitles} review={{ busy: false, chosenIds: [proposal.id], conflicts: new Map(), saveRow: vi.fn(async () => undefined), toggle: vi.fn() }} />).replace(/[\u00a0\u202f]/g, ' ')
}

describe('draft monetary changes in the standard transaction layout', () => {
  it('keeps the equivalent primary and the native amount secondary, with only the previous equivalent struck through', () => {
    const html = render()
    expect(html).toContain('transaction-item__amount--expense">−300 ₽')
    expect(html).toContain('transaction-item__amount-meta">−2 €')
    expect(html).toContain('<del class="draft-amount-before">−100 ₽</del>')
    expect(html.indexOf('draft-amount-before')).toBeLessThan(html.indexOf('transaction-item__amount--expense'))
    expect(html.indexOf('transaction-item__amount--expense')).toBeLessThan(html.indexOf('transaction-item__amount-meta'))
    expect(html).not.toContain('В базовой валюте')
    expect(html).not.toContain('FIFO')
    expect(html).not.toContain('>Изменение<')
  })
  it('compares native amounts on their own secondary line', () => {
    const html = render({ ...patch, after: { ...saved, amount: 3, defaultCurrencyAmount: 300 } })
    expect(html).toContain('transaction-item__amount-meta"><del class="draft-amount-before">−2 €</del>−3 €')
    expect(html).not.toContain('<dt>Сумма</dt>')
  })
  it('does not compare equal amounts', () => {
    expect(render({ ...patch, after: saved })).not.toContain('draft-amount-before')
  })
  it('does not invent an old equivalent when it was unknown', () => {
    expect(render({ ...patch, before: { ...saved, defaultCurrency: null, defaultCurrencyAmount: null } })).not.toContain('draft-amount-before')
  })
  it('does not compare a new or deleted transaction with a fabricated amount', () => {
    expect(render({ ...patch, kind: 'create', before: null })).not.toContain('draft-amount-before')
    const deleted = render({ ...patch, kind: 'delete', before: saved, after: null })
    expect(deleted).toContain('draft-operation--delete')
    expect(deleted).not.toContain('draft-amount-before')
  })
  it('keeps zero-valued old equivalents', () => {
    expect(render({ ...patch, before: { ...saved, defaultCurrencyAmount: 0 } })).toContain('draft-amount-before">−0 ₽')
  })
  it('preserves the regular recipient transfer presentation', () => {
    const before = { ...saved, type: 'transfer' as const, readOnly: true, currency: 'USD', amount: 10, toAccountId: 'mine', toCurrency: 'EUR', toAmount: 9, defaultCurrency: null, defaultCurrencyAmount: null }
    const html = render({ ...patch, before, after: { ...before, toAmount: 11 } })
    expect(html).toContain('+11 €')
    expect(html).not.toContain('draft-amount-before')
    expect(html).not.toContain('100 ₽')
  })
  it('does not compare a transfer receipt with the equivalent of a previous expense', () => {
    const html = render({ ...patch, after: { ...saved, type: 'transfer', toAccountId: 'rub', toCurrency: 'RUB', toAmount: 300, defaultCurrencyAmount: 300 } })
    expect(html).toContain('300 ₽')
    expect(html).not.toContain('draft-amount-before')
  })

  it('does not add a separate reporting currency comparison to the list', () => {
    const html = render({ ...patch, after: { ...saved, defaultCurrency: 'USD', defaultCurrencyAmount: 200 } })
    expect(html).not.toContain('<dt>Базовая валюта</dt>')
    expect(html).not.toContain('USD')
    expect(html).not.toContain('200 $')
  })

})

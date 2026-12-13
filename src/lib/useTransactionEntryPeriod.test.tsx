import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { usePeriodStore } from '@/store/periodStore'
import { useTransactionEntryPeriod } from './useTransactionEntryPeriod'

const lifecycle = vi.hoisted(() => ({ enter: undefined as (() => void) | undefined }))
vi.mock('@ionic/react', () => ({ useIonViewWillEnter: (enter: () => void) => { lifecycle.enter = enter } }))
const original = usePeriodStore.getState()
afterEach(() => usePeriodStore.setState(original))

function View({ active, filtered }: { active: boolean; filtered: boolean }) {
  useTransactionEntryPeriod(active, filtered)
  return null
}

it.each([
  [true, false, 'month', 0],
  [true, true, 'year', -3],
  [false, false, 'year', -3],
] as const)('applies entry defaults only for an active primary view (%s, %s)', (active, filtered, period, periodOffset) => {
  usePeriodStore.setState({ period: 'year', periodOffset: -3 })
  renderToStaticMarkup(<View active={active} filtered={filtered} />)
  lifecycle.enter?.()
  expect(usePeriodStore.getState()).toMatchObject({ period, periodOffset })
})

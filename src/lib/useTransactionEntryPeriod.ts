import { useIonViewWillEnter } from '@ionic/react'
import { usePeriodStore } from '@/store/periodStore'

export function useTransactionEntryPeriod(active: boolean, filtered: boolean) {
  const setPeriod = usePeriodStore(state => state.setPeriod)
  useIonViewWillEnter(() => {
    if (active && !filtered) setPeriod('month')
  }, [active, filtered, setPeriod])
}

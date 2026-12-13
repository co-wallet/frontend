import { useQuery } from '@tanstack/react-query'
import { categoriesApi } from '@/api/categories'

export function useDraftCategories() {
  const expenses = useQuery({ queryKey: ['categories', 'expense'], queryFn: () => categoriesApi.list('expense') })
  const income = useQuery({ queryKey: ['categories', 'income'], queryFn: () => categoriesApi.list('income') })
  return new Map([...(expenses.data ?? []), ...(income.data ?? [])].map(category => [category.id, category]))
}

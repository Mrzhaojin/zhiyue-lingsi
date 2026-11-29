import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

// 本地模式靠 Dexie 版本号触发失效；云端模式没有本地写入，
// 因此统一在任何 mutation 成功后失效查询，两种模式行为一致。
queryClient.getMutationCache().subscribe((event) => {
  if (event.type === 'updated' && event.action.type === 'success') {
    void queryClient.invalidateQueries()
  }
})
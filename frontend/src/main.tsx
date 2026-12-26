import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router'
import '@/styles/index.css'
import { AppRoutes } from '@/routes'
import { ApiError } from '@/api/request'
import { accountKey } from '@/features/auth/account'

function handleExpiredSession(error: Error) {
  if (error instanceof ApiError && (error.code === '11003' || error.code === '11024')) {
    queryClient.setQueryData(accountKey, null)
    queryClient.removeQueries({ queryKey: ['space'] })
  }
}
const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleExpiredSession }),
  mutationCache: new MutationCache({ onError: handleExpiredSession }),
  defaultOptions: { mutations: { networkMode: 'always' }, queries: { networkMode: 'always' } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

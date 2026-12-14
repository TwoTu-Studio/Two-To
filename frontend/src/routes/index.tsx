import { Route, Routes } from 'react-router'
import { IndexPage } from '@/pages/IndexPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<IndexPage />} />
    </Routes>
  )
}

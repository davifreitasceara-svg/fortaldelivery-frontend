import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactNode } from 'react'
import { AdminLayout } from './components/AdminLayout'
import { AdminLogin } from './pages/AdminLogin'
import { DashboardPage } from './pages/DashboardPage'
import { OrdersDashboard } from './pages/OrdersDashboard'
import { LogisticsPage } from './pages/LogisticsPage'
import { MenuManager } from './pages/MenuManager'
import { MasterClientsPage } from './pages/MasterClientsPage'
import { CompanyPage } from './pages/CompanyPage'
import { SellersPage } from './pages/SellersPage'
import {
  CouponsPage,
  DriversPage,
  TablesPage,
} from './pages/CadastrosPages'
import { SalesReportPage } from './pages/SalesReportPage'
import { LastSalesReportPage } from './pages/LastSalesReportPage'
import { CustomersReportPage } from './pages/CustomersReportPage'
import { SettingsPage } from './pages/SettingsPage'
import { AccessControlPage } from './pages/AccessControlPage'
import { CashRegisterPage } from './pages/CashRegisterPage'
import { StorefrontPage } from './pages/StorefrontPage'
import { KioskStorefrontPage } from './pages/KioskStorefrontPage'
import { TrackOrderPage } from './pages/TrackOrderPage'
import { getStoredUser, getToken } from './lib/api'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

function RequireAuth({ children }: { children: ReactNode }) {
  if (!getToken()) {
    return <Navigate to="/admin/login" replace />
  }
  return <>{children}</>
}

function AdminIndexRedirect() {
  const user = getStoredUser()
  return (
    <Navigate
      to={user?.role === 'master' ? '/admin/clientes' : '/admin/pedidos'}
      replace
    />
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/admin/login" replace />} />
          <Route path="/pedir/:sigla" element={<StorefrontPage />} />
          <Route path="/totem/:sigla" element={<KioskStorefrontPage />} />
          <Route
            path="/admin/balcao"
            element={
              <RequireAuth>
                <KioskStorefrontPage forceBalcao />
              </RequireAuth>
            }
          />
          <Route path="/pedido/:rastreio" element={<TrackOrderPage />} />
          <Route path="/acompanhar/:rastreio" element={<TrackOrderPage />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route
            path="/admin"
            element={
              <RequireAuth>
                <AdminLayout />
              </RequireAuth>
            }
          >
            <Route index element={<AdminIndexRedirect />} />
            <Route path="clientes" element={<MasterClientsPage />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="pedidos" element={<OrdersDashboard />} />
            <Route path="caixa" element={<CashRegisterPage />} />
            <Route path="logistica" element={<LogisticsPage />} />
            <Route path="cupons" element={<CouponsPage />} />
            <Route path="entregadores" element={<DriversPage />} />
            <Route path="mesas" element={<TablesPage />} />
            <Route path="empresa" element={<CompanyPage />} />
            <Route path="cardapio" element={<MenuManager />} />
            <Route path="vendedores" element={<SellersPage />} />
            <Route path="relatorios/vendas" element={<SalesReportPage />} />
            <Route path="relatorios/ultimas-vendas" element={<LastSalesReportPage />} />
            <Route path="relatorios/clientes" element={<CustomersReportPage />} />
            <Route path="acessos" element={<AccessControlPage />} />
            <Route path="configuracoes" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/admin/login" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

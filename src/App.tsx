import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from './features/auth/AuthContext'
import { CartProvider } from './features/cart/CartContext'
import { BottomNav } from './components/layout/BottomNav'
import { SessionAndPasswordGuard } from './components/layout/SessionAndPasswordGuard'
import { HomePage } from './pages/HomePage'
import { ProductsPage } from './pages/ProductsPage'
import { VirtualNumbersPage } from './pages/VirtualNumbersPage'
import { AuthPage } from './pages/AuthPage'
import { SetPasswordPage } from './pages/SetPasswordPage'
import { AccountPage } from './pages/AccountPage'
import { AddBalancePage } from './pages/AddBalancePage'
import { WalletHistoryPage } from './pages/WalletHistoryPage'
import { AdminPage } from './pages/AdminPage'
import { CheckoutPage } from './pages/CheckoutPage'
import { OrdersPage } from './pages/OrdersPage'
import { FeaturesPage } from './pages/FeaturesPage'
import { ProductDetailPage } from './pages/ProductDetailPage'
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage'

export function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <SessionAndPasswordGuard>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/products/:categorySlug" element={<ProductsPage />} />
              <Route path="/virtual-numbers" element={<VirtualNumbersPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/set-password" element={<SetPasswordPage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/add-balance" element={<AddBalancePage />} />
              <Route path="/wallet-history" element={<WalletHistoryPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/orders" element={<OrdersPage filter="all" />} />
              <Route path="/order-history" element={<OrdersPage filter="all" />} />
              <Route path="/completed" element={<OrdersPage filter="completed" />} />
              <Route path="/received" element={<OrdersPage filter="received" />} />
              <Route path="/features" element={<FeaturesPage />} />
              <Route path="/support" element={<FeaturesPage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/product/:id" element={<ProductDetailPage />} />
            </Routes>
            <BottomNav />
          </SessionAndPasswordGuard>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  )
}

export default App

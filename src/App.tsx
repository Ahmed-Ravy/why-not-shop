import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from './features/auth/AuthContext'
import { CartProvider } from './features/cart/CartContext'
import { BottomNav } from './components/layout/BottomNav'
import { HomePage } from './pages/HomePage'
import { AuthPage } from './pages/AuthPage'
import { AccountPage } from './pages/AccountPage'
import { AddBalancePage } from './pages/AddBalancePage'
import { AdminPage } from './pages/AdminPage'
import { CheckoutPage } from './pages/CheckoutPage'
import { OrdersPage } from './pages/OrdersPage'
import { FeaturesPage } from './pages/FeaturesPage'
import { ProductDetailPage } from './pages/ProductDetailPage'

export function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/add-balance" element={<AddBalancePage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/orders" element={<OrdersPage filter="all" />} />
            <Route path="/completed" element={<OrdersPage filter="completed" />} />
            <Route path="/received" element={<OrdersPage filter="received" />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/product/:id" element={<ProductDetailPage />} />
          </Routes>
          <BottomNav />
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  )
}

export default App
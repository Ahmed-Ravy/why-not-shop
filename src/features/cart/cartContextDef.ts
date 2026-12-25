import { createContext } from 'react'
import type { PublicProduct } from '../../types/database'

export interface CartItem {
  key: string
  product: PublicProduct
  variantId?: string | null
  variantName?: string | null
  unitPrice: number
  maxStock: number
  quantity: number
  customerInput?: string | null
}

export interface AddCartPayload {
  product: PublicProduct
  variantId?: string | null
  variantName?: string | null
  unitPrice?: number
  maxStock?: number
  quantity?: number
  customerInput?: string | null
}

export interface CartContextType {
  items: CartItem[]
  totalItems: number
  subtotal: number
  addToCart: (payload: AddCartPayload) => void
  updateQuantity: (key: string, qty: number) => void
  removeFromCart: (key: string) => void
  clearCart: () => void
}

export const CartContext = createContext<CartContextType | undefined>(undefined)

import { useEffect, useState, type ReactNode } from 'react'
import {
  CartContext,
  type AddCartPayload,
  type CartItem,
} from './cartContextDef'

const CART_STORAGE_KEY = 'why_not_shop_cart_v2'

function makeItemKey(productId: string, variantId?: string | null) {
  return variantId ? `${productId}::${variantId}` : productId
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY)
      return raw ? (JSON.parse(raw) as CartItem[]) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
    } catch {
      // ignore storage quota errors
    }
  }, [items])

  const addToCart = ({
    product,
    variantId = null,
    variantName = null,
    unitPrice,
    maxStock,
    quantity = 1,
    customerInput = null,
  }: AddCartPayload) => {
    const safePrice = unitPrice ?? Number(product.price)
    const safeStock = Math.max(0, maxStock ?? Number(product.stock))
    if (safeStock <= 0) return

    // Explicitly strip any unexpected purchase_cost before storing in localStorage
    const cleanProduct = {
      id: product.id,
      category_id: product.category_id,
      title: product.title,
      slug: product.slug,
      description: product.description,
      price: product.price,
      stock: product.stock,
      image_url: product.image_url,
      delivery_type: product.delivery_type,
      delivery_mode: product.delivery_mode,
      credential_format: product.credential_format,
      requires_customer_input: product.requires_customer_input,
      customer_input_label: product.customer_input_label,
      badge_label: product.badge_label,
      is_featured: product.is_featured,
      is_active: product.is_active,
      sort_order: product.sort_order,
      created_at: product.created_at,
      updated_at: product.updated_at,
    }

    const key = makeItemKey(product.id, variantId)
    setItems((prev) => {
      const existing = prev.find((i) => i.key === key)
      if (existing) {
        const nextQty = Math.min(safeStock, existing.quantity + quantity)
        return prev.map((i) =>
          i.key === key
            ? {
                ...i,
                product: cleanProduct,
                unitPrice: safePrice,
                maxStock: safeStock,
                quantity: nextQty,
                customerInput: customerInput ?? i.customerInput,
              }
            : i,
        )
      }
      return [
        ...prev,
        {
          key,
          product: cleanProduct,
          variantId,
          variantName,
          unitPrice: safePrice,
          maxStock: safeStock,
          quantity: Math.min(safeStock, Math.max(1, quantity)),
          customerInput,
        },
      ]
    })
  }

  const updateQuantity = (key: string, qty: number) => {
    if (qty <= 0) {
      removeFromCart(key)
      return
    }
    setItems((prev) =>
      prev.map((i) =>
        i.key === key ? { ...i, quantity: Math.min(i.maxStock, qty) } : i,
      ),
    )
  }

  const removeFromCart = (key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key))
  }

  const clearCart = () => setItems([])

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0)
  const subtotal = items.reduce(
    (sum, i) => sum + Number(i.unitPrice) * i.quantity,
    0,
  )

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        subtotal,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

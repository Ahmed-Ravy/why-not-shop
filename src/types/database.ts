export type UserRole = 'customer' | 'support' | 'admin'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  avatar_url: string | null
  created_at: string
  updated_at: string
}

export interface Wallet {
  user_id: string
  balance: number
  updated_at: string
}

export interface Category {
  id: string
  name: string
  slug: string
  description: string | null
  icon: string | null
  is_active: boolean
  created_at: string
}

export interface Product {
  id: string
  category_id: string | null
  title: string
  slug: string
  description: string | null
  price: number
  purchase_cost: number
  stock: number
  image_url: string | null
  delivery_type: 'instant' | 'manual'
  is_featured: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}
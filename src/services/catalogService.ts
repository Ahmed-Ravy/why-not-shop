import { supabase } from '../lib/supabase'
import type {
  Category,
  PublicProduct,
  PublicProductVariant,
} from '../types/database'

export async function fetchPublicCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })

  if (error) throw error
  return (data ?? []) as Category[]
}

export async function fetchPublicProducts(): Promise<PublicProduct[]> {
  const { data, error } = await supabase
    .from('public_products')
    .select('*')
    .order('is_featured', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as PublicProduct[]
}

export async function fetchPublicProductById(
  id: string,
): Promise<PublicProduct | null> {
  const { data, error } = await supabase
    .from('public_products')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  return (data as PublicProduct | null) ?? null
}

export async function fetchPublicProductVariants(
  productId: string,
): Promise<PublicProductVariant[]> {
  const { data, error } = await supabase
    .from('public_product_variants')
    .select('*')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true })

  if (error) throw error
  return (data ?? []) as PublicProductVariant[]
}

export type UserRole = 'customer' | 'support' | 'admin'

export type DeliveryMode = 'manual' | 'auto_stock' | 'auto_sheet' | 'virtual_number'

export type CredentialFormat =
  | 'text'
  | 'uid_pass_2fa'
  | 'gmail_pass'
  | 'user_pass_token'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  avatar_url: string | null
  password_set_at?: string | null
  is_google_signup?: boolean
  created_at: string
  updated_at: string
}

export interface Wallet {
  user_id: string
  balance: number
  held_balance: number
  updated_at: string
}

export interface WalletTransaction {
  id: string
  user_id: string
  type:
    | 'deposit'
    | 'order_payment'
    | 'refund'
    | 'admin_adjustment'
    | 'hold'
    | 'hold_capture'
    | 'hold_release'
  amount: number
  balance_after: number
  reference_id: string | null
  description: string | null
  created_at: string
}

export interface Category {
  id: string
  parent_id: string | null
  name: string
  slug: string
  description: string | null
  subtitle: string | null
  icon: string | null
  logo_key: string | null
  sort_order: number
  is_active: boolean
  created_at: string
}

export interface PublicProduct {
  id: string
  category_id: string | null
  title: string
  slug: string
  description: string | null
  price: number
  stock: number
  image_url: string | null
  delivery_type: 'instant' | 'manual'
  delivery_mode: DeliveryMode
  credential_format: CredentialFormat
  requires_customer_input: boolean
  customer_input_label: string | null
  badge_label: string | null
  is_featured: boolean
  is_active: boolean
  sort_order: number
  variant_count?: number
  created_at: string
  updated_at: string
}

export interface Product extends PublicProduct {
  purchase_cost: number
  google_sheet_tab: string | null
}

export interface PublicProductVariant {
  id: string
  product_id: string
  name: string
  duration_months: number | null
  price: number
  stock: number
  is_active: boolean
  sort_order: number
}

export interface ProductVariant extends PublicProductVariant {
  purchase_cost: number
  created_at: string
  updated_at: string
}

export interface DigitalInventoryItem {
  id: string
  product_id: string
  variant_id: string | null
  credential_format: CredentialFormat
  payload_json: Record<string, string>
  raw_line: string
  status: 'available' | 'reserved' | 'sold'
  source: 'manual' | 'google_sheets' | 'bulk_import'
  sheet_row_key: string | null
  sheet_sync_status: 'local' | 'synced' | 'pending_delete' | 'deleted' | 'failed'
  sheet_sync_error: string | null
  assigned_order_id: string | null
  sold_at: string | null
  created_at: string
}

export interface PublicVirtualNumberService {
  id: string
  provider: 'grizzlysms' | 'smspinverify'
  country_code: string
  country_name: string
  service_code: string
  service_name: string
  selling_price: number
  service_charge: number
  total_price: number
  timeout_seconds: number
  is_active: boolean
  sort_order: number
}

export interface VirtualNumberService extends PublicVirtualNumberService {
  provider_cost: number
}

export interface VirtualNumberOrder {
  id: string
  user_id: string
  service_id: string | null
  provider: string
  provider_activation_id: string | null
  phone_number: string | null
  country_name: string
  service_name: string
  selling_price: number
  service_charge: number
  amount_total: number
  held_amount: number
  otp_code: string | null
  otp_status: 'waiting' | 'received' | 'cancelled' | 'expired' | 'failed'
  payment_status: 'held' | 'captured' | 'refunded'
  refund_reason: string | null
  expires_at: string
  otp_received_at: string | null
  cancelled_at: string | null
  created_at: string
}

export interface PaymentMethod {
  code: string
  display_name: string
  mode: 'auto' | 'manual'
  gateway_provider: string | null
  is_enabled: boolean
  account_number: string | null
  instructions: string | null
  min_amount: number
  max_amount: number
  sort_order: number
}

export interface PaymentTransaction {
  id: string
  user_id: string
  method_code: string
  provider: string
  invoice_id: string
  transaction_ref: string | null
  amount: number
  currency: string
  status:
    | 'initiated'
    | 'pending'
    | 'paid'
    | 'needs_review'
    | 'failed'
    | 'cancelled'
    | 'expired'
  review_reason?: string | null
  verified_at: string | null
  created_at: string
}

export interface AdminUserSummary {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  role: UserRole
  balance: number
  held_balance: number
  order_count: number
  active_device: string | null
  password_set_at: string | null
  created_at: string
}

export interface AdminAuditLog {
  id: string
  actor_id: string | null
  actor_email: string | null
  action: string
  target_type: string
  target_id: string | null
  details: Record<string, unknown>
  created_at: string
}

export interface SalesSeriesPoint {
  day: string
  label: string
  sales: number
  orders: number
}

export interface AdminDashboardOverview {
  days: number
  total_orders: number
  total_sales: number
  total_profit: number
  total_users: number
  pending_deposits: number
  pending_orders: number
  open_tickets: number
  pending_sheet_deletes: number
  sales_series: SalesSeriesPoint[]
}

export interface SheetSyncConfig {
  id: string
  product_id: string
  spreadsheet_id: string
  sheet_tab: string
  is_enabled: boolean
  last_synced_at: string | null
  last_sync_status: string | null
  last_sync_message: string | null
}

export interface SheetSyncLog {
  id: string
  product_id: string | null
  direction: 'pull' | 'remove' | 'reconcile'
  status: 'success' | 'partial' | 'failed'
  added_count: number
  removed_count: number
  skipped_count: number
  error_message: string | null
  created_at: string
}

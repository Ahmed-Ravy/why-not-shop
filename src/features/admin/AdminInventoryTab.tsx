import { useEffect, useState, type FormEvent } from 'react'
import { Database, RefreshCw, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { triggerSheetsSync } from '../../services/adminService'
import type {
  Product,
  ProductVariant,
  SheetSyncConfig,
  SheetSyncLog,
} from '../../types/database'

export function AdminInventoryTab({
  products,
  initialProductId,
  onStatus,
  onError,
}: {
  products: Product[]
  initialProductId?: string
  onStatus: (msg: string) => void
  onError: (msg: string) => void
}) {
  const autoProducts = products.filter(
    (p) => p.delivery_mode === 'auto_stock' || p.delivery_mode === 'auto_sheet',
  )
  const [selectedProductId, setSelectedProductId] = useState(
    initialProductId || autoProducts[0]?.id || '',
  )
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [bulkLines, setBulkLines] = useState('')
  const [stockCounts, setStockCounts] = useState<
    Record<string, { available: number; sold: number; pendingDelete: number }>
  >({})
  const [sheetConfig, setSheetConfig] = useState<SheetSyncConfig | null>(null)
  const [spreadsheetId, setSpreadsheetId] = useState('')
  const [sheetTab, setSheetTab] = useState('Sheet1')
  const [logs, setLogs] = useState<SheetSyncLog[]>([])
  const [busy, setBusy] = useState(false)

  const effectiveProductId = selectedProductId || autoProducts[0]?.id || ''
  const selectedProduct = autoProducts.find((p) => p.id === effectiveProductId)

  const loadStatsAndConfig = async (pid: string) => {
    if (!pid) return
    const [varRes, invRes, cfgRes, logRes] = await Promise.all([
      supabase
        .from('product_variants')
        .select('*')
        .eq('product_id', pid)
        .order('sort_order'),
      supabase
        .from('digital_inventory')
        .select('status, sheet_sync_status')
        .eq('product_id', pid),
      supabase
        .from('sheet_sync_configs')
        .select('*')
        .eq('product_id', pid)
        .maybeSingle(),
      supabase
        .from('sheet_sync_logs')
        .select('*')
        .eq('product_id', pid)
        .order('created_at', { ascending: false })
        .limit(10),
    ])
    setVariants((varRes.data ?? []) as ProductVariant[])
    const rows = (invRes.data ?? []) as {
      status: string
      sheet_sync_status: string
    }[]
    setStockCounts((prev) => ({
      ...prev,
      [pid]: {
        available: rows.filter((r) => r.status === 'available').length,
        sold: rows.filter((r) => r.status === 'sold').length,
        pendingDelete: rows.filter((r) =>
          ['pending_delete', 'failed'].includes(r.sheet_sync_status),
        ).length,
      },
    }))
    const cfg = (cfgRes.data as SheetSyncConfig | null) ?? null
    setSheetConfig(cfg)
    setSpreadsheetId(cfg?.spreadsheet_id ?? '')
    setSheetTab(cfg?.sheet_tab ?? 'Sheet1')
    setLogs((logRes.data ?? []) as SheetSyncLog[])
  }

  useEffect(() => {
    if (!effectiveProductId) return
    let active = true
    Promise.all([
      supabase
        .from('product_variants')
        .select('*')
        .eq('product_id', effectiveProductId)
        .order('sort_order'),
      supabase
        .from('digital_inventory')
        .select('status, sheet_sync_status')
        .eq('product_id', effectiveProductId),
      supabase
        .from('sheet_sync_configs')
        .select('*')
        .eq('product_id', effectiveProductId)
        .maybeSingle(),
      supabase
        .from('sheet_sync_logs')
        .select('*')
        .eq('product_id', effectiveProductId)
        .order('created_at', { ascending: false })
        .limit(10),
    ]).then(([varRes, invRes, cfgRes, logRes]) => {
      if (!active) return
      setVariants((varRes.data ?? []) as ProductVariant[])
      const rows = (invRes.data ?? []) as {
        status: string
        sheet_sync_status: string
      }[]
      setStockCounts((prev) => ({
        ...prev,
        [effectiveProductId]: {
          available: rows.filter((r) => r.status === 'available').length,
          sold: rows.filter((r) => r.status === 'sold').length,
          pendingDelete: rows.filter((r) =>
            ['pending_delete', 'failed'].includes(r.sheet_sync_status),
          ).length,
        },
      }))
      const cfg = (cfgRes.data as SheetSyncConfig | null) ?? null
      setSheetConfig(cfg)
      setSpreadsheetId(cfg?.spreadsheet_id ?? '')
      setSheetTab(cfg?.sheet_tab ?? 'Sheet1')
      setLogs((logRes.data ?? []) as SheetSyncLog[])
    })
    return () => {
      active = false
    }
  }, [effectiveProductId])

  const handleBulkAdd = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedProduct) return
    const lines = bulkLines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0) return

    setBusy(true)
    const { data, error } = await supabase.rpc('admin_add_inventory_bulk', {
      p_product_id: selectedProduct.id,
      p_variant_id: selectedVariantId || null,
      p_lines: lines,
      p_format: selectedProduct.credential_format,
      p_source: 'bulk_import',
    })
    if (error) {
      onError(error.message)
    } else {
      const res = data as { added: number; skipped: number }
      onStatus(
        `Added ${res.added} unique stock items (${res.skipped} duplicate skipped).`,
      )
      setBulkLines('')
      await loadStatsAndConfig(selectedProduct.id)
    }
    setBusy(false)
  }

  const handleSaveSheetConfig = async () => {
    if (!selectedProduct || !spreadsheetId.trim()) return
    setBusy(true)
    const { error } = await supabase.from('sheet_sync_configs').upsert(
      {
        product_id: selectedProduct.id,
        spreadsheet_id: spreadsheetId.trim(),
        sheet_tab: sheetTab.trim() || 'Sheet1',
        is_enabled: true,
      },
      { onConflict: 'product_id' },
    )
    if (error) {
      onError(error.message)
    } else {
      onStatus('Google Sheets config saved.')
      await loadStatsAndConfig(selectedProduct.id)
    }
    setBusy(false)
  }

  const handleSyncSheets = async (direction: 'pull' | 'remove' | 'reconcile') => {
    if (!selectedProduct) return
    setBusy(true)
    try {
      const res = await triggerSheetsSync(selectedProduct.id, direction)
      onStatus(
        res.message ||
          `Sync complete: +${res.added ?? 0} added, -${res.removed ?? 0} removed, ${res.skipped ?? 0} skipped.`,
      )
      await loadStatsAndConfig(selectedProduct.id)
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Google Sheets Edge Function not configured yet.',
      )
    }
    setBusy(false)
  }

  const stats = stockCounts[effectiveProductId] ?? {
    available: 0,
    sold: 0,
    pendingDelete: 0,
  }

  const formatHint =
    selectedProduct?.credential_format === 'uid_pass_2fa'
      ? 'UID | Password | 2FA'
      : selectedProduct?.credential_format === 'gmail_pass'
        ? 'Gmail | Password'
        : selectedProduct?.credential_format === 'user_pass_token'
          ? 'Username/Gmail | Password | Token'
          : 'One delivery item per line'

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Database className="h-4 w-4 text-purple-400" />
            Digital Stock Vault &amp; Google Sheets Sync
          </h3>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <select
            value={effectiveProductId}
            onChange={(e) => {
              setSelectedProductId(e.target.value)
              setSelectedVariantId('')
            }}
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
          >
            {autoProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.delivery_mode})
              </option>
            ))}
          </select>

          {variants.length > 0 && (
            <select
              value={selectedVariantId}
              onChange={(e) => setSelectedVariantId(e.target.value)}
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            >
              <option value="">All / No Variant</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} (৳{v.price})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
            <p className="text-lg font-extrabold text-emerald-300">
              {stats.available}
            </p>
            <p className="text-[10px] text-zinc-400">Available</p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
            <p className="text-lg font-extrabold text-white">{stats.sold}</p>
            <p className="text-[10px] text-zinc-400">Delivered</p>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
            <p className="text-lg font-extrabold text-amber-300">
              {stats.pendingDelete}
            </p>
            <p className="text-[10px] text-zinc-400">Pending Sheet Remove</p>
          </div>
        </div>
      </div>

      {/* Bulk Paste Import (Works immediately without Google credentials) */}
      <form
        onSubmit={handleBulkAdd}
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
      >
        <h4 className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-white">
          <span>Bulk Add Stock</span>
          <span className="font-mono text-[10px] font-normal text-purple-300">
            {formatHint}
          </span>
        </h4>
        <textarea
          rows={5}
          value={bulkLines}
          onChange={(e) => setBulkLines(e.target.value)}
          placeholder={
            selectedProduct?.credential_format === 'uid_pass_2fa'
              ? '61597610417461 | Nirjona@24 | GQSE SEM2 YXY7 DZJT'
              : selectedProduct?.credential_format === 'gmail_pass'
                ? 'example@gmail.com | StrongPass123'
                : 'user@vpn.com | Pass123 | TOKEN-XYZ'
          }
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-white placeholder-zinc-600 focus:border-purple-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40"
        >
          <Upload className="h-3.5 w-3.5" /> Add Unique Stock Items
        </button>
      </form>

      {/* Google Sheets Sync Config (Facebook IDs / auto_sheet) */}
      {selectedProduct?.delivery_mode === 'auto_sheet' && (
        <div className="space-y-3 rounded-2xl border border-purple-500/25 bg-zinc-950 p-4">
          <h4 className="text-xs font-bold text-purple-300">
            Google Sheets Two-Way Sync (UID | Password | 2FA)
          </h4>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={spreadsheetId}
              onChange={(e) => setSpreadsheetId(e.target.value)}
              placeholder="Google Spreadsheet ID"
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={sheetTab}
              onChange={(e) => setSheetTab(e.target.value)}
              placeholder="Sheet Tab Name (e.g. BM_New)"
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveSheetConfig}
              className="rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold text-white hover:bg-zinc-700"
            >
              Save Config
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSyncSheets('reconcile')}
              className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-2 text-xs font-bold text-white hover:bg-purple-500"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Sync Now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSyncSheets('remove')}
              className="rounded-xl bg-amber-600/20 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-600/30"
            >
              Retry Sheet Removals ({stats.pendingDelete})
            </button>
          </div>
          {sheetConfig?.last_synced_at && (
            <p className="text-[11px] text-zinc-400">
              Last sync: {new Date(sheetConfig.last_synced_at).toLocaleString()} •{' '}
              {sheetConfig.last_sync_status}
            </p>
          )}
        </div>
      )}

      {/* Sync Logs */}
      {logs.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
          <h4 className="text-xs font-bold text-zinc-200">Recent Sync Logs</h4>
          {logs.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/70 pb-2 text-[11px] last:border-none last:pb-0"
            >
              <span className="text-zinc-300 uppercase">
                {l.direction} • {l.status}
              </span>
              <span className="text-zinc-400">
                +{l.added_count} / -{l.removed_count} / skip {l.skipped_count}
              </span>
              <span className="text-zinc-500">
                {new Date(l.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

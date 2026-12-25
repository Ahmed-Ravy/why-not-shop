-- ============================================================================
-- 00013: Pre-link Facebook ID products to WHYNOTSHOP Google Sheet
-- Spreadsheet: https://docs.google.com/spreadsheets/d/1N6naDAddXF7GEqfCv_QVhP3a6t3Q38SX-1EODjiWSW0
-- ============================================================================

INSERT INTO public.sheet_sync_configs (product_id, spreadsheet_id, sheet_tab, is_enabled)
SELECT
  p.id,
  '1N6naDAddXF7GEqfCv_QVhP3a6t3Q38SX-1EODjiWSW0',
  COALESCE(NULLIF(btrim(p.google_sheet_tab), ''), 'Sheet1'),
  TRUE
FROM public.products p
WHERE p.slug IN (
  'fb-bm-create-new-id',
  'fb-cookies-id',
  'fb-old-id',
  'fb-1-day-old-id'
)
ON CONFLICT (product_id) DO UPDATE SET
  spreadsheet_id = EXCLUDED.spreadsheet_id,
  sheet_tab = EXCLUDED.sheet_tab,
  is_enabled = TRUE;

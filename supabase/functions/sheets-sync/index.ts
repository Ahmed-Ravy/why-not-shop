import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface ServiceAccount {
  client_email: string
  private_key: string
}

function base64url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input
  let str = ''
  bytes.forEach((b) => (str += String.fromCharCode(b)))
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    }),
  )
  const signingInput = `${header}.${claim}`
  const pemBody = sa.private_key
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s+/g, '')
  const keyBytes = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0))
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      new TextEncoder().encode(signingInput),
    ),
  )
  const jwt = `${signingInput}.${base64url(sig)}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  const json = await res.json()
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || 'Failed to obtain Google OAuth token')
  }
  return json.access_token
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const saRaw = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')
    const admin = createClient(supabaseUrl, serviceKey)

    const token = authHeader.replace('Bearer ', '')
    const {
      data: { user },
      error: userErr,
    } = await admin.auth.getUser(token)
    if (userErr || !user) {
      return Response.json({ error: 'Invalid session' }, { status: 401, headers: corsHeaders })
    }

    const body = await req.json().catch(() => ({}))
    const direction = String(body?.direction ?? 'reconcile')
    const productId = body?.product_id ? String(body.product_id) : null

    // Only admins can pull/reconcile; remove can be triggered post-order for pending_delete items
    const { data: roleRow } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()
    const isAdmin = roleRow?.role === 'admin'
    if (direction !== 'remove' && !isAdmin) {
      return Response.json({ error: 'Admin access required' }, { status: 403, headers: corsHeaders })
    }

    if (!saRaw) {
      return Response.json(
        {
          error:
            'GOOGLE_SERVICE_ACCOUNT_JSON secret is not configured yet in Supabase Edge Function secrets.',
        },
        { status: 503, headers: corsHeaders },
      )
    }

    const sa = JSON.parse(saRaw) as ServiceAccount
    const accessToken = await getGoogleAccessToken(sa)

    let configQuery = admin.from('sheet_sync_configs').select('*').eq('is_enabled', true)
    if (productId) configQuery = configQuery.eq('product_id', productId)
    const { data: configs } = await configQuery

    let added = 0
    let removed = 0
    let skipped = 0

    for (const cfg of configs ?? []) {
      const base = `https://sheets.googleapis.com/v4/spreadsheets/${cfg.spreadsheet_id}`

      // 1) REMOVE sold rows from Google Sheets (only rows ALREADY committed as sold in DB!)
      if (direction === 'remove' || direction === 'reconcile') {
        const { data: pendingRows } = await admin
          .from('digital_inventory')
          .select('id, dedupe_key, payload_json')
          .eq('product_id', cfg.product_id)
          .eq('status', 'sold')
          .in('sheet_sync_status', ['pending_delete', 'failed'])

        if (pendingRows && pendingRows.length > 0) {
          const soldKeys = new Set(pendingRows.map((r) => String(r.dedupe_key).toLowerCase()))
          const readRes = await fetch(
            `${base}/values/${encodeURIComponent(cfg.sheet_tab)}!A:C`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
          )
          const sheetData = await readRes.json()
          const rows: string[][] = sheetData.values ?? []

          // Get sheetId for deleteDimension
          const metaRes = await fetch(
            `${base}?fields=sheets(properties(sheetId,title))`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
          )
          const meta = await metaRes.json()
          const targetSheet = (meta.sheets ?? []).find(
            (s: { properties: { title: string; sheetId: number } }) =>
              s.properties.title === cfg.sheet_tab,
          )
          const sheetId = targetSheet?.properties?.sheetId

          // Collect row indices bottom-up so deleting doesn't shift indices
          const deleteIndices: number[] = []
          for (let i = rows.length - 1; i >= 0; i--) {
            const firstCell = String(rows[i]?.[0] ?? '').trim()
            const uidCell = (firstCell.includes('|') ? firstCell.split('|')[0] : firstCell)
              .trim()
              .toLowerCase()
            if (uidCell && soldKeys.has(uidCell)) {
              deleteIndices.push(i)
            }
          }

          if (sheetId !== undefined && deleteIndices.length > 0) {
            const requests = deleteIndices.map((rowIdx) => ({
              deleteDimension: {
                range: {
                  sheetId,
                  dimension: 'ROWS',
                  startIndex: rowIdx,
                  endIndex: rowIdx + 1,
                },
              },
            }))
            const delRes = await fetch(`${base}:batchUpdate`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ requests }),
            })
            if (delRes.ok) {
              removed += deleteIndices.length
              await admin
                .from('digital_inventory')
                .update({ sheet_sync_status: 'deleted', sheet_sync_error: null })
                .in(
                  'id',
                  pendingRows.map((r) => r.id),
                )
            } else {
              const errText = await delRes.text()
              await admin
                .from('digital_inventory')
                .update({ sheet_sync_status: 'failed', sheet_sync_error: errText.slice(0, 300) })
                .in(
                  'id',
                  pendingRows.map((r) => r.id),
                )
            }
          }
        }
      }

      // 2) PULL new available rows into digital_inventory (format: UID | Password | 2FA)
      if ((direction === 'pull' || direction === 'reconcile') && isAdmin) {
        const readRes = await fetch(
          `${base}/values/${encodeURIComponent(cfg.sheet_tab)}!A:C`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        )
        const sheetData = await readRes.json()
        const rows: string[][] = sheetData.values ?? []

        for (let i = 0; i < rows.length; i++) {
          const colA = String(rows[i]?.[0] ?? '').trim()
          const colB = String(rows[i]?.[1] ?? '').trim()
          const colC = String(rows[i]?.[2] ?? '').trim()

          // Support both 3 separate columns (A=UID, B=Password, C=2FA)
          // AND single pipe-separated line pasted in Column A ("UID | Password | 2FA")
          let uid = colA
          let pass = colB
          let twoFa = colC
          if (colA.includes('|') && !colB) {
            const parts = colA.split('|').map((s) => s.trim())
            uid = parts[0] ?? ''
            pass = parts[1] ?? ''
            twoFa = parts[2] ?? ''
          }
          if (!uid || !pass || uid.toLowerCase() === 'uid') continue

          const rawLine = twoFa ? `${uid} | ${pass} | ${twoFa}` : `${uid} | ${pass}`
          const { error: insErr } = await admin.from('digital_inventory').insert({
            product_id: cfg.product_id,
            credential_format: 'uid_pass_2fa',
            payload_json: { uid, password: pass, two_fa: twoFa },
            raw_line: rawLine,
            dedupe_key: uid.toLowerCase(),
            status: 'available',
            source: 'google_sheets',
            sheet_row_key: uid,
            sheet_sync_status: 'synced',
          })
          if (insErr) skipped++
          else added++
        }
      }

      await admin
        .from('sheet_sync_configs')
        .update({
          last_synced_at: new Date().toISOString(),
          last_sync_status: 'success',
          last_sync_message: `+${added} added, -${removed} removed, ${skipped} skipped`,
        })
        .eq('id', cfg.id)

      await admin.from('sheet_sync_logs').insert({
        product_id: cfg.product_id,
        direction: direction === 'pull' || direction === 'remove' ? direction : 'reconcile',
        status: 'success',
        added_count: added,
        removed_count: removed,
        skipped_count: skipped,
        actor_id: user.id,
      })
    }

    return Response.json(
      { added, removed, skipped, message: `Sync complete: +${added} added, -${removed} removed.` },
      { headers: corsHeaders },
    )
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Sheets sync error' },
      { status: 500, headers: corsHeaders },
    )
  }
})

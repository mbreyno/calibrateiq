import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAccessToken, getAltruistConfig } from '@/lib/altruist'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/cron/altruist-refresh: daily Vercel cron (see vercel.json).
 * Altruist refresh tokens expire 28 days after their last use, so refreshing
 * each connection daily keeps firms connected without signing in again.
 * Vercel sends CRON_SECRET as a bearer token; without it set, this does nothing.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const cfg = getAltruistConfig()
  if (!cfg) return NextResponse.json({ skipped: 'Altruist is not configured.' })

  const { data: due, error } = await createAdminClient()
    .from('altruist_connections')
    .select('advisor_id')
    .eq('status', 'active')
    .eq('environment', cfg.environment)
    .lt('last_refreshed_at', new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString())
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let refreshed = 0
  let failed = 0
  for (const { advisor_id } of due ?? []) {
    try {
      await getAccessToken(advisor_id, cfg, { forceRefresh: true })
      refreshed++
    } catch (err) {
      failed++
      console.error('Altruist daily refresh failed for firm', advisor_id, err)
    }
  }
  return NextResponse.json({ refreshed, failed })
}

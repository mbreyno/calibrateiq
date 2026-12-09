import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import { altruistVisibleTo, getAltruistConfig } from '@/lib/altruist'

export const dynamic = 'force-dynamic'

/** GET /api/altruist/status: whether the caller can use Altruist and whether their firm is connected. */
export async function GET() {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const cfg = getAltruistConfig()
  if (!cfg || !altruistVisibleTo(me.email)) return NextResponse.json({ available: false })

  const { data: conn } = await createAdminClient()
    .from('altruist_connections')
    .select('environment, status, connected_at')
    .eq('advisor_id', me.firmId)
    .maybeSingle()

  const sameEnv = !!conn && conn.environment === cfg.environment
  return NextResponse.json({
    available: true,
    environment: cfg.environment,
    canManage: me.isFirmAdmin,
    connected: sameEnv && conn.status === 'active',
    needsReauth: !!conn && (!sameEnv || conn.status === 'needs_reauth'),
    connectedAt: conn?.connected_at ?? null,
  })
}

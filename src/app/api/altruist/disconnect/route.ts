import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'

export const dynamic = 'force-dynamic'

/** POST /api/altruist/disconnect: firm admin removes the firm's stored Altruist tokens. */
export async function POST() {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!me.isFirmAdmin) return NextResponse.json({ error: 'Only your firm admin can disconnect Altruist.' }, { status: 403 })

  const { error } = await createAdminClient().rpc('altruist_delete_connection', { p_advisor_id: me.firmId })
  if (error) {
    console.error('Altruist disconnect failed:', error)
    return NextResponse.json({ error: 'Could not disconnect Altruist. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

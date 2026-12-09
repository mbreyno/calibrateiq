import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import { ANNOUNCEMENT_IDS } from '@/lib/announcements'

export const dynamic = 'force-dynamic'

/** POST /api/announcements/dismiss { id }: hides a dashboard announcement for the signed-in advisor. */
export async function POST(req: NextRequest) {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await req.json().catch(() => ({ id: null }))
  if (typeof id !== 'string' || !ANNOUNCEMENT_IDS.includes(id)) {
    return NextResponse.json({ error: 'Unknown announcement.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: row, error: readError } = await admin
    .from('advisors')
    .select('dismissed_announcements')
    .eq('id', me.advisorId)
    .single()
  if (readError || !row) {
    console.error('Announcement dismiss: could not read advisor', readError)
    return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
  }

  const current: string[] = row.dismissed_announcements ?? []
  if (!current.includes(id)) {
    const { data, error } = await admin
      .from('advisors')
      .update({ dismissed_announcements: [...current, id] })
      .eq('id', me.advisorId)
      .select('id')
    if (error || !data?.length) {
      console.error('Announcement dismiss: update failed', error)
      return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
    }
  }
  return NextResponse.json({ ok: true })
}

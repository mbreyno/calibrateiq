import { NextRequest, NextResponse } from 'next/server'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import { altruistErrorResponse, altruistVisibleTo, searchHouseholds } from '@/lib/altruist'

export const dynamic = 'force-dynamic'

/** GET /api/altruist/households?q=: the firm's Altruist households whose name contains q. */
export async function GET(req: NextRequest) {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!altruistVisibleTo(me.email)) return NextResponse.json({ error: 'Altruist is not available.' }, { status: 404 })

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim()
  if (q.length < 2 || q.length > 100) {
    return NextResponse.json({ error: 'Search must be 2 to 100 characters.' }, { status: 400 })
  }

  try {
    return NextResponse.json({ households: await searchHouseholds(me.firmId, q) })
  } catch (err) {
    const { body, status } = altruistErrorResponse(err)
    return NextResponse.json(body, { status })
  }
}

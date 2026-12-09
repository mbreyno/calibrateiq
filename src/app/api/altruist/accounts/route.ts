import { NextRequest, NextResponse } from 'next/server'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import { altruistErrorResponse, altruistVisibleTo, listHouseholdAccounts } from '@/lib/altruist'

export const dynamic = 'force-dynamic'

/** GET /api/altruist/accounts?household_id=: accounts in one of the firm's Altruist households. */
export async function GET(req: NextRequest) {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!altruistVisibleTo(me.email)) return NextResponse.json({ error: 'Altruist is not available.' }, { status: 404 })

  const householdId = req.nextUrl.searchParams.get('household_id') ?? ''
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(householdId)) {
    return NextResponse.json({ error: 'Invalid household.' }, { status: 400 })
  }

  try {
    return NextResponse.json({ accounts: await listHouseholdAccounts(me.firmId, householdId) })
  } catch (err) {
    const { body, status } = altruistErrorResponse(err)
    return NextResponse.json(body, { status })
  }
}

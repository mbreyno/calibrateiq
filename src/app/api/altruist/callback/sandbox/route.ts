import { NextRequest } from 'next/server'
import { handleAltruistCallback } from '@/lib/altruistCallback'

export const dynamic = 'force-dynamic'

/** GET /api/altruist/callback/sandbox: OAuth redirect URI registered for Altruist's sandbox. */
export function GET(req: NextRequest) {
  return handleAltruistCallback(req, 'sandbox')
}

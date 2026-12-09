import { NextRequest } from 'next/server'
import { handleAltruistCallback } from '@/lib/altruistCallback'

export const dynamic = 'force-dynamic'

/** GET /api/altruist/callback: OAuth redirect URI registered for Altruist production. */
export function GET(req: NextRequest) {
  return handleAltruistCallback(req, 'production')
}

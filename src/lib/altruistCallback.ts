import { NextRequest, NextResponse } from 'next/server'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import {
  altruistVisibleTo,
  exchangeCode,
  getAltruistConfig,
  OAUTH_STATE_COOKIE,
  saveTokens,
  type AltruistEnvironment,
} from '@/lib/altruist'

/**
 * Finishes Altruist's OAuth sign-in: checks the state cookie set by
 * /api/altruist/connect, trades the code for tokens, stores them for the
 * caller's firm, and returns to Settings with the outcome.
 */
export async function handleAltruistCallback(req: NextRequest, routeEnvironment: AltruistEnvironment) {
  const done = (outcome: 'connected' | 'denied' | 'error' | 'unavailable') => {
    const res = NextResponse.redirect(new URL(`/dashboard/settings?altruist=${outcome}#integrations`, req.url))
    res.cookies.set(OAUTH_STATE_COOKIE, '', { path: '/api/altruist', maxAge: 0 })
    return res
  }

  const cfg = getAltruistConfig()
  if (!cfg || cfg.environment !== routeEnvironment) return done('unavailable')

  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.redirect(new URL('/auth/login', req.url))
  if (!me.isFirmAdmin || !altruistVisibleTo(me.email)) return done('unavailable')

  const params = req.nextUrl.searchParams
  const expectedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value
  if (!expectedState || params.get('state') !== expectedState) {
    console.error('Altruist callback state mismatch:', { hasCookie: !!expectedState, hasState: params.has('state') })
    return done('error')
  }
  if (params.get('error')) {
    console.warn('Altruist sign-in not granted:', params.get('error'))
    return done('denied')
  }

  const code = params.get('code')
  if (!code) return done('error')

  try {
    const tokens = await exchangeCode(cfg, code)
    await saveTokens(me.firmId, cfg, tokens, me.userId)
    return done('connected')
  } catch (err) {
    console.error('Altruist connect failed:', err)
    return done('error')
  }
}

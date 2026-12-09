import { NextRequest, NextResponse } from 'next/server'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import { altruistVisibleTo, authorizeUrl, getAltruistConfig, OAUTH_STATE_COOKIE } from '@/lib/altruist'

export const dynamic = 'force-dynamic'

/**
 * GET /api/altruist/connect: starts Altruist's OAuth sign-in for a firm admin.
 * Altruist's sample submits the authorize request as a form POST, so this
 * returns a page that posts itself there, after setting a state cookie the
 * callback checks.
 */
export async function GET(req: NextRequest) {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.redirect(new URL('/auth/login', req.url))

  const cfg = getAltruistConfig()
  if (!cfg || !me.isFirmAdmin || !altruistVisibleTo(me.email)) {
    return NextResponse.redirect(new URL('/dashboard/settings?altruist=unavailable#integrations', req.url))
  }

  const state = crypto.randomUUID()
  const action = authorizeUrl(cfg, state).replace(/&/g, '&amp;').replace(/"/g, '&quot;')

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Connecting to Altruist…</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;color:#1b4332">
<form id="altruist" method="POST" action="${action}">
  <p>Taking you to Altruist to sign in…</p>
  <noscript><button type="submit">Continue to Altruist</button></noscript>
</form>
<script>document.getElementById('altruist').submit()</script>
</body></html>`

  const res = new NextResponse(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/altruist',
    maxAge: 600,
  })
  return res
}

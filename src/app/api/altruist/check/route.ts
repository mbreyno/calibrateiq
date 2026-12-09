import { NextResponse } from 'next/server'
import { getCurrentAdvisor } from '@/lib/currentAdvisor'
import { altruistVisibleTo, getAltruistConfig, HOSTS, type AltruistEnvironment } from '@/lib/altruist'

export const dynamic = 'force-dynamic'

type Probe = { verdict: 'accepted' | 'rejected' | 'unreachable'; status?: number; altruistSaid?: string }

/**
 * GET /api/altruist/check: temporary setup diagnostic for firm admins.
 * Sends Altruist's token endpoint a refresh request with a dummy token using
 * the configured client ID and secret. Altruist checks the client credentials
 * before the token, so "invalid_client" means the ID/secret pair is wrong for
 * that environment and any other error means the pair is valid. Nothing is
 * connected or stored, and the secret is never returned.
 */
export async function GET() {
  const me = await getCurrentAdvisor()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const cfg = getAltruistConfig()
  if (!cfg || !me.isFirmAdmin || !altruistVisibleTo(me.email)) {
    return NextResponse.json({ error: 'Altruist is not available.' }, { status: 404 })
  }

  const probe = async (env: AltruistEnvironment, method: 'form body' | 'basic header'): Promise<Probe> => {
    const fields: Record<string, string> = {
      client_id: cfg.clientId,
      grant_type: 'refresh_token',
      refresh_token: 'calibrateiq-credential-check',
      token_type: 'id',
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }
    if (method === 'form body') fields.client_secret = cfg.clientSecret
    else headers.Authorization = 'Basic ' + Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')

    try {
      const res = await fetch(`${HOSTS[env].api}/oauth2/token`, {
        method: 'POST',
        headers,
        body: new URLSearchParams(fields).toString(),
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      })
      const text = (await res.text()).slice(0, 300)
      let said = text
      try {
        const j = JSON.parse(text)
        said = [j.error, j.error_description ?? j.message].filter(Boolean).join(': ') || text
      } catch { /* not JSON */ }
      return { verdict: /invalid_client/i.test(text) ? 'rejected' : 'accepted', status: res.status, altruistSaid: said }
    } catch (err) {
      return { verdict: 'unreachable', altruistSaid: err instanceof Error ? err.message : String(err) }
    }
  }

  const [sf, sb, pf, pb] = await Promise.all([
    probe('sandbox', 'form body'), probe('sandbox', 'basic header'),
    probe('production', 'form body'), probe('production', 'basic header'),
  ])
  const ok = (a: Probe, b: Probe) => a.verdict === 'accepted' || b.verdict === 'accepted'
  const sandboxOk = ok(sf, sb)
  const productionOk = ok(pf, pb)

  const summary = sandboxOk
    ? `Altruist's sandbox accepts these credentials (${sf.verdict === 'accepted' ? 'form body' : 'basic header'}).`
    : productionOk
      ? 'These are production credentials: the sandbox rejects them but production accepts them.'
      : 'Altruist rejects this client ID and secret in both sandbox and production, so the secret is wrong or not active yet.'

  const result = {
    configuredEnvironment: cfg.environment,
    clientIdLength: cfg.clientId.length,
    clientSecretLength: cfg.clientSecret.length,
    summary,
    sandbox: { formBody: sf, basicHeader: sb },
    production: { formBody: pf, basicHeader: pb },
  }
  console.info('Altruist credential check:', JSON.stringify(result))
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
}

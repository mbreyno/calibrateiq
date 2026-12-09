import { createAdminClient } from '@/lib/supabase/admin'
import type { TaxTreatment } from '@/types'

/**
 * Altruist Open API client (read-only, prior end-of-day custody data).
 * Server only: uses the client secret and the firm's stored OAuth tokens.
 * Docs: https://developer.altruist.com/docs/altruist-open-api
 */

export type AltruistEnvironment = 'sandbox' | 'production'

export const HOSTS: Record<AltruistEnvironment, { api: string; oauth: string }> = {
  sandbox: {
    api: 'https://openapi.stage1.altruistnet.tech/altruist-open-api',
    oauth: 'https://oauth.stage1.altruistnet.tech',
  },
  production: {
    api: 'https://openapi.altruist.com/altruist-open-api',
    oauth: 'https://oauth.altruist.com',
  },
}

// Redirect URIs must match the ones registered with Altruist exactly.
const APP_ORIGIN = 'https://www.calibrateiq.app'
export const CALLBACK_PATHS: Record<AltruistEnvironment, string> = {
  sandbox: '/api/altruist/callback/sandbox',
  production: '/api/altruist/callback',
}

export const OAUTH_STATE_COOKIE = 'altruist_oauth_state'

export type AltruistConfig = {
  environment: AltruistEnvironment
  clientId: string
  clientSecret: string
  apiBase: string
  oauthBase: string
  redirectUri: string
}

/** An env var with surrounding whitespace and one pair of wrapping quotes removed. */
function envValue(name: string): string | undefined {
  const raw = process.env[name]
  if (raw === undefined) return undefined
  return raw.trim().replace(/^(["'])([^]*)\1$/, '$2').trim()
}

/** Null until ALTRUIST_ENV, ALTRUIST_CLIENT_ID and ALTRUIST_CLIENT_SECRET are all set. */
export function getAltruistConfig(): AltruistConfig | null {
  const environment = envValue('ALTRUIST_ENV')
  if (environment !== 'sandbox' && environment !== 'production') return null
  const clientId = envValue('ALTRUIST_CLIENT_ID')
  const clientSecret = envValue('ALTRUIST_CLIENT_SECRET')
  if (!clientId || !clientSecret) return null
  return {
    environment,
    clientId,
    clientSecret,
    apiBase: HOSTS[environment].api,
    oauthBase: HOSTS[environment].oauth,
    redirectUri: APP_ORIGIN + CALLBACK_PATHS[environment],
  }
}

/**
 * Whether this user sees Altruist features. ALTRUIST_BETA_EMAILS (comma
 * separated) limits it to those users. Without it, production is open to
 * everyone and sandbox to no one, so customers never see the test setup.
 */
export function altruistVisibleTo(email: string): boolean {
  const cfg = getAltruistConfig()
  if (!cfg) return false
  const allow = (process.env.ALTRUIST_BETA_EMAILS ?? '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
  if (allow.length === 0) return cfg.environment === 'production'
  return allow.includes(email.trim().toLowerCase())
}

export function authorizeUrl(cfg: AltruistConfig, state: string): string {
  const url = new URL('/api/oauth2/authorize', cfg.oauthBase)
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('scope', 'openid')
  url.searchParams.set('redirect_uri', cfg.redirectUri)
  url.searchParams.set('state', state)
  return url.toString()
}

export type AltruistErrorCode = 'not_connected' | 'needs_reauth' | 'busy' | 'upstream'

export class AltruistError extends Error {
  constructor(public code: AltruistErrorCode, message: string, public status?: number) {
    super(message)
  }
}

// ── Tokens ────────────────────────────────────────────────────────────────────

type TokenSet = { access_token: string; refresh_token: string; expires_in: number }

const GRANT_ERROR = /invalid_grant|expired|revoked/i

async function requestTokens(cfg: AltruistConfig, params: Record<string, string>): Promise<TokenSet> {
  const withSecret: Record<string, string> = {
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    token_type: 'id',
    ...params,
  }
  const { client_secret: _secret, ...withoutSecret } = withSecret
  const form = 'application/x-www-form-urlencoded'

  // Altruist's docs say the client ID and secret go "in the request body"
  // without saying how. Try each standard way of authenticating the client
  // until one is accepted. Client checks happen before the code is redeemed,
  // so retrying is safe; a grant error stops it, since codes are single-use.
  const attempts: Array<{ method: string; contentType: string; body: string; authorization?: string }> = [
    { method: 'form body', contentType: form, body: new URLSearchParams(withSecret).toString() },
    {
      method: 'basic header',
      contentType: form,
      body: new URLSearchParams(withoutSecret).toString(),
      authorization: 'Basic ' + Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64'),
    },
    { method: 'json body', contentType: 'application/json', body: JSON.stringify(withSecret) },
  ]

  let res: Response | null = null
  let text = ''
  for (const attempt of attempts) {
    res = await fetch(`${cfg.apiBase}/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': attempt.contentType,
        Accept: 'application/json',
        ...(attempt.authorization ? { Authorization: attempt.authorization } : {}),
      },
      body: attempt.body,
      cache: 'no-store',
    })
    text = await res.text()
    if (res.ok) {
      console.info('Altruist token request accepted via', attempt.method, `(${params.grant_type})`)
      break
    }
    console.warn(`Altruist token request via ${attempt.method} refused:`, res.status, text.slice(0, 300))
    const retryable = res.status === 415 || ((res.status === 400 || res.status === 401) && !GRANT_ERROR.test(text))
    if (!retryable) break
  }

  if (!res || !res.ok) {
    const status = res?.status
    const clientRejected = /invalid_client/i.test(text)
    if (clientRejected) {
      // Lengths only, never values: enough to spot a pasted-in typo or a mixed-up key.
      console.error('Altruist rejected CalibrateIQ client credentials with every method.', {
        environment: cfg.environment,
        clientIdLength: cfg.clientId.length,
        clientSecretLength: cfg.clientSecret.length,
        secretHadQuotesOrSpaces: process.env.ALTRUIST_CLIENT_SECRET !== cfg.clientSecret,
      })
    } else {
      console.error('Altruist token request failed:', params.grant_type, status, text.slice(0, 500))
    }
    // A credentials problem is ours to fix, not the firm's, so it doesn't mark the connection expired.
    const grantRejected = !clientRejected && (status === 400 || status === 401)
    throw new AltruistError(grantRejected ? 'needs_reauth' : 'upstream', 'Altruist did not accept the sign-in.', status)
  }

  let json: Record<string, unknown>
  try { json = JSON.parse(text) } catch { json = {} }
  if (typeof json.access_token !== 'string' || typeof json.refresh_token !== 'string') {
    console.error('Altruist token response missing tokens; fields present:', Object.keys(json))
    throw new AltruistError('upstream', 'Altruist returned an unexpected sign-in response.')
  }
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_in: Number(json.expires_in) || 3600,
  }
}

export function exchangeCode(cfg: AltruistConfig, code: string): Promise<TokenSet> {
  return requestTokens(cfg, { grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri })
}

export async function saveTokens(firmId: string, cfg: AltruistConfig, tokens: TokenSet, connectedBy?: string) {
  const { error } = await createAdminClient().rpc('altruist_save_tokens', {
    p_advisor_id: firmId,
    p_environment: cfg.environment,
    p_refresh_token: tokens.refresh_token,
    p_access_token: tokens.access_token,
    p_access_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    p_connected_by: connectedBy ?? null,
  })
  if (error) throw new Error(`Could not store Altruist tokens: ${error.message}`)
}

type StoredTokens = {
  environment: AltruistEnvironment
  status: 'active' | 'needs_reauth'
  refresh_token: string
  access_token: string
  access_expires_at: string
}

async function loadTokens(firmId: string): Promise<StoredTokens | null> {
  const { data, error } = await createAdminClient().rpc('altruist_get_tokens', { p_advisor_id: firmId })
  if (error) throw new Error(`Could not read Altruist tokens: ${error.message}`)
  return ((data as StoredTokens[] | null) ?? [])[0] ?? null
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const stillValid = (t: StoredTokens) => new Date(t.access_expires_at).getTime() > Date.now() + 60_000

/**
 * A usable access token for the firm, refreshing it when needed. Refresh
 * tokens rotate (each refresh invalidates the previous one), so only the
 * request holding the database lease refreshes; others wait for its result.
 */
export async function getAccessToken(firmId: string, cfg: AltruistConfig, opts: { forceRefresh?: boolean } = {}): Promise<string> {
  let tokens = await loadTokens(firmId)
  if (!tokens) throw new AltruistError('not_connected', 'Altruist is not connected.')
  if (tokens.status !== 'active' || tokens.environment !== cfg.environment) {
    throw new AltruistError('needs_reauth', 'The Altruist connection needs to be renewed.')
  }
  if (!opts.forceRefresh && stillValid(tokens)) return tokens.access_token

  const admin = createAdminClient()
  const { data: claimed, error: claimError } = await admin.rpc('altruist_claim_refresh', { p_advisor_id: firmId, p_lease_seconds: 30 })
  if (claimError) throw new Error(`Could not lock Altruist refresh: ${claimError.message}`)

  if (!claimed) {
    const previous = tokens.access_token
    for (let i = 0; i < 16; i++) {
      await sleep(500)
      tokens = await loadTokens(firmId)
      if (!tokens) throw new AltruistError('not_connected', 'Altruist is not connected.')
      if (tokens.status !== 'active') throw new AltruistError('needs_reauth', 'The Altruist connection needs to be renewed.')
      if (tokens.access_token !== previous && stillValid(tokens)) return tokens.access_token
    }
    throw new AltruistError('busy', 'Altruist is busy right now. Please try again.')
  }

  try {
    const fresh = await requestTokens(cfg, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token })
    await saveTokens(firmId, cfg, fresh)
    return fresh.access_token
  } catch (err) {
    const needsReauth = err instanceof AltruistError && err.code === 'needs_reauth'
    await admin.rpc('altruist_end_refresh', { p_advisor_id: firmId, p_needs_reauth: needsReauth })
    throw err
  }
}

// ── API calls ─────────────────────────────────────────────────────────────────

async function altruistGet<T>(firmId: string, path: string, query: Record<string, string>): Promise<T> {
  const cfg = getAltruistConfig()
  if (!cfg) throw new AltruistError('not_connected', 'Altruist is not configured.')

  const url = new URL(cfg.apiBase + path)
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v)
  const call = (token: string) => fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    cache: 'no-store',
  })

  let res = await call(await getAccessToken(firmId, cfg))
  if (res.status === 401) res = await call(await getAccessToken(firmId, cfg, { forceRefresh: true }))

  if (!res.ok) {
    const text = await res.text()
    console.error('Altruist API error:', path, res.status, text.slice(0, 300))
    if (res.status === 401) throw new AltruistError('needs_reauth', 'The Altruist connection needs to be renewed.', 401)
    if (res.status === 429) throw new AltruistError('busy', 'Altruist is busy right now. Please try again.', 429)
    throw new AltruistError('upstream', 'Altruist could not complete the request.', res.status)
  }
  return res.json() as Promise<T>
}

export type AltruistHousehold = { id: string; name: string }

export async function searchHouseholds(firmId: string, namePattern: string): Promise<AltruistHousehold[]> {
  const json = await altruistGet<{ data?: { households?: Array<{ id?: unknown; name?: unknown }> } }>(
    firmId, '/v2/households', { name_pattern: namePattern, page_size: '25' },
  )
  return (json.data?.households ?? [])
    .filter(h => typeof h.id === 'string' && h.id)
    .map(h => ({ id: h.id as string, name: typeof h.name === 'string' ? h.name : '(unnamed household)' }))
}

/** What the browser receives per account: no full account number or Altruist ids. */
export type ImportableAccount = {
  name: string
  last_four: string
  tax_treatment: TaxTreatment
  type_label: string
  balance: number | null
  as_of: string | null
  active: boolean
}

type RawAccount = {
  account_number?: unknown
  account_type?: unknown
  account_name?: unknown
  status?: unknown
  date_closed?: unknown
  as_of_date?: unknown
  account_balance?: unknown
}

export async function listHouseholdAccounts(firmId: string, householdId: string): Promise<ImportableAccount[]> {
  const json = await altruistGet<{ data?: { accounts?: RawAccount[] } }>(
    firmId, '/v2/accounts', { household_id: householdId, page_size: '1000' },
  )
  return (json.data?.accounts ?? []).map(a => {
    const type = typeof a.account_type === 'string' ? a.account_type.toUpperCase() : ''
    const name = typeof a.account_name === 'string' && a.account_name.trim() ? a.account_name.trim() : REGISTRATION_LABELS[type] ?? 'Account'
    const status = typeof a.status === 'string' ? a.status.toUpperCase() : ''
    return {
      name,
      last_four: String(a.account_number ?? '').replace(/[^0-9A-Za-z]/g, '').slice(-4),
      tax_treatment: taxTreatmentFor(type, name),
      type_label: REGISTRATION_LABELS[type] ?? titleCase(type),
      balance: typeof a.account_balance === 'number' ? a.account_balance : null,
      as_of: typeof a.as_of_date === 'string' ? a.as_of_date : null,
      active: (!status || status === 'ACTIVE') && !a.date_closed,
    }
  })
}

// ── Registration types ────────────────────────────────────────────────────────
// Codes from Altruist's Account Registration Type Appendix.

const TAX_FREE = new Set(['ROTH_IRA', 'ROTH_BEN_IRA', 'ROTH_401K', 'COVERDELL_ESA'])
const TAX_DEFERRED = new Set([
  'IRA', 'ROLLOVER_IRA', 'SEP_IRA', 'SIMPLE_IRA', 'TRAD_BEN_IRA',
  'IND_401K', '401K', '403B7', 'PROFIT_SHARING', 'PENSION',
])

/**
 * Altruist's own example labels an IRA as type INDIVIDUAL, so when the type
 * isn't a retirement registration the account name is checked as well. The
 * advisor can still change the result before saving.
 */
export function taxTreatmentFor(type: string, name: string): TaxTreatment {
  if (TAX_FREE.has(type)) return 'Tax-free'
  if (TAX_DEFERRED.has(type)) return 'Tax-deferred'
  if (/\broth\b/i.test(name)) return 'Tax-free'
  if (/\b(ira|401\s?\(?k\)?|403\s?\(?b\)?|sep|simple ira|pension)\b/i.test(name)) return 'Tax-deferred'
  return 'Taxable'
}

const REGISTRATION_LABELS: Record<string, string> = {
  INDIVIDUAL: 'Individual',
  JTWROS: 'Joint (JTWROS)',
  TIC: 'Joint Tenants in Common',
  TEN_ENTIRETY: 'Joint Tenants by Entirety',
  COMM_PROP: 'Community Property',
  IRA: 'Traditional IRA',
  ROTH_IRA: 'Roth IRA',
  ROLLOVER_IRA: 'Rollover IRA',
  SEP_IRA: 'SEP IRA',
  SIMPLE_IRA: 'SIMPLE IRA',
  TRAD_BEN_IRA: 'Beneficiary IRA',
  ROTH_BEN_IRA: 'Roth Beneficiary IRA',
  IND_401K: 'Solo 401(k)',
  ROTH_401K: 'Roth 401(k)',
  '401K': '401(k)',
  '403B7': '403(b)',
  PROFIT_SHARING: 'Profit Sharing',
  PENSION: 'Pension',
  COVERDELL_ESA: 'Coverdell ESA',
  UGMA_UTMA: 'UGMA/UTMA',
  TRUST: 'Trust',
  ESTATE: 'Estate',
  DONOR_ADVISED_FUND: 'Donor Advised Fund',
  CHAR_GIFT: 'Charitable Gift',
  CORPORATION: 'Corporate',
  C_CORP: 'C Corp',
  S_CORP: 'S Corp',
  PARTNERSHIP: 'Partnership',
  SOLE_PROP: 'Sole Proprietorship',
  LTD_LIAB: 'LLC',
  LTD_LIAB_C: 'LLC (C Corp)',
  LTD_LIAB_S: 'LLC (S Corp)',
  NONPROFIT: 'Non-profit',
  INDIVIDUAL_CASH_MANAGEMENT: 'High Yield Cash (Individual)',
  JOINT_CASH_MANAGEMENT: 'High Yield Cash (Joint)',
  TRUST_CASH_MANAGEMENT: 'High Yield Cash (Trust)',
}

function titleCase(code: string): string {
  if (!code) return 'Account'
  return code.toLowerCase().split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

/** Maps an AltruistError (or anything else) to an HTTP response body and status. */
export function altruistErrorResponse(err: unknown): { body: { error: string; code: AltruistErrorCode }; status: number } {
  if (err instanceof AltruistError) {
    const status = err.code === 'busy' ? 503 : err.code === 'upstream' ? 502 : 409
    return { body: { error: err.message, code: err.code }, status }
  }
  console.error('Altruist request failed:', err)
  return { body: { error: 'Something went wrong talking to Altruist. Please try again.', code: 'upstream' }, status: 502 }
}

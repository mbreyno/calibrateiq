'use client'

import { useEffect, useRef, useState } from 'react'
import type { ClientAccount, TaxTreatment } from '@/types'
import SaveErrorNotice from '@/components/SaveErrorNotice'

export type AltruistStatus = {
  available: boolean
  environment?: 'sandbox' | 'production'
  canManage?: boolean
  connected?: boolean
  needsReauth?: boolean
  connectedAt?: string | null
}

/** Fetches /api/altruist/status once `enabled` turns true. */
export function useAltruistStatus(enabled = true): AltruistStatus | null {
  const [status, setStatus] = useState<AltruistStatus | null>(null)
  useEffect(() => {
    if (!enabled || status) return
    let cancelled = false
    fetch('/api/altruist/status')
      .then(r => (r.ok ? r.json() : { available: false }))
      .catch(() => ({ available: false }))
      .then(s => { if (!cancelled) setStatus(s) })
    return () => { cancelled = true }
  }, [enabled, status])
  return status
}

type Household = { id: string; name: string }
type ImportableAccount = {
  name: string
  last_four: string
  tax_treatment: TaxTreatment
  type_label: string
  balance: number | null
  as_of: string | null
  active: boolean
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

async function getJson<T>(url: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new Error("Couldn't reach CalibrateIQ. Check your internet connection and try again.")
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (body?.code === 'needs_reauth' || body?.code === 'not_connected') {
      throw new Error('The Altruist connection needs to be renewed. Your firm admin can reconnect it in Settings.')
    }
    throw new Error(body?.error || 'Something went wrong talking to Altruist. Please try again.')
  }
  return body as T
}

/**
 * Search the firm's Altruist households and add chosen accounts to the
 * accounts draft. Only name, last four, and tax treatment carry over; the
 * advisor still sets strategy and purpose before saving.
 */
export default function AltruistImport({ existing, onAdd, onClose }: {
  existing: ClientAccount[]
  onAdd: (rows: ClientAccount[]) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [households, setHouseholds] = useState<Household[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [household, setHousehold] = useState<Household | null>(null)
  const [accounts, setAccounts] = useState<ImportableAccount[] | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [loadingAccounts, setLoadingAccounts] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestQuery = useRef('')

  const existingLastFour = new Set(existing.map(r => r.last_four.trim()).filter(Boolean))
  const alreadyListed = (a: ImportableAccount) => !!a.last_four && existingLastFour.has(a.last_four)

  useEffect(() => {
    const q = query.trim()
    latestQuery.current = q
    if (q.length < 2) { setHouseholds(null); setSearching(false); return }
    setSearching(true)
    const timer = setTimeout(async () => {
      try {
        const { households: found } = await getJson<{ households: Household[] }>(`/api/altruist/households?q=${encodeURIComponent(q)}`)
        if (latestQuery.current === q) { setHouseholds(found); setError(null) }
      } catch (err) {
        if (latestQuery.current === q) setError(err instanceof Error ? err.message : String(err))
      } finally {
        if (latestQuery.current === q) setSearching(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  const openHousehold = async (h: Household) => {
    setHousehold(h)
    setAccounts(null)
    setError(null)
    setLoadingAccounts(true)
    try {
      const { accounts: found } = await getJson<{ accounts: ImportableAccount[] }>(`/api/altruist/accounts?household_id=${encodeURIComponent(h.id)}`)
      setAccounts(found)
      setSelected(new Set(found.map((a, i) => (a.active && !alreadyListed(a) ? i : -1)).filter(i => i >= 0)))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingAccounts(false)
    }
  }

  const toggle = (i: number) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(i)) next.delete(i); else next.add(i)
    return next
  })

  const addSelected = () => {
    if (!accounts) return
    onAdd(accounts
      .filter((_, i) => selected.has(i))
      .map(a => ({
        id: crypto.randomUUID(),
        label: a.name,
        last_four: a.last_four,
        tax_treatment: a.tax_treatment,
        strategy: '',
        purpose: '',
        managed: true,
        considerations: '',
      })))
  }

  const asOf = accounts?.find(a => a.as_of)?.as_of

  return (
    <div className="mt-4 rounded-xl border border-cream-300 bg-cream-50 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-forest-900">Import from Altruist</h3>
        <button onClick={onClose} aria-label="Close import"
          className="text-lg leading-none px-1 text-forest-400 hover:text-forest-800">×</button>
      </div>

      {!household ? (
        <>
          <input
            type="search"
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search households by name"
            className="w-full px-3 py-2.5 rounded-xl border border-cream-300 bg-white text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
          />
          <div className="mt-2 max-h-64 overflow-y-auto">
            {searching && <p className="text-sm text-forest-500 px-1 py-2">Searching…</p>}
            {!searching && households && households.length === 0 && (
              <p className="text-sm text-forest-500 px-1 py-2">No households match “{query.trim()}”.</p>
            )}
            {!searching && households?.map(h => (
              <button key={h.id} onClick={() => openHousehold(h)}
                className="block w-full text-left px-3 py-2 rounded-lg text-sm text-forest-900 hover:bg-white border border-transparent hover:border-cream-300">
                {h.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <button onClick={() => { setHousehold(null); setAccounts(null); setError(null) }}
            className="text-xs font-semibold text-forest-600 hover:text-forest-900 mb-2">
            ← Back to search
          </button>
          <p className="text-sm font-semibold text-forest-900 mb-2">{household.name}</p>

          {loadingAccounts && <p className="text-sm text-forest-500 py-2">Loading accounts…</p>}
          {accounts && accounts.length === 0 && <p className="text-sm text-forest-500 py-2">This household has no accounts.</p>}

          {accounts && accounts.length > 0 && (
            <div className="space-y-1.5">
              {accounts.map((a, i) => {
                const listed = alreadyListed(a)
                return (
                  <label key={i}
                    className={`flex items-start gap-3 px-3 py-2 rounded-lg border border-cream-300 bg-white ${listed ? 'opacity-60' : 'cursor-pointer'}`}>
                    <input type="checkbox" className="mt-1 w-4 h-4 accent-forest-700"
                      checked={selected.has(i)} disabled={listed} onChange={() => toggle(i)} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-forest-900">
                        {a.name}{a.last_four && <span className="text-forest-500 font-normal tabular-nums"> ••{a.last_four}</span>}
                      </span>
                      <span className="block text-xs text-forest-500">
                        {a.type_label} · {a.tax_treatment}
                        {!a.active && ' · Closed'}
                        {listed && ' · Already listed'}
                      </span>
                    </span>
                    {a.balance !== null && (
                      <span className="text-sm text-forest-700 tabular-nums">{money.format(a.balance)}</span>
                    )}
                  </label>
                )
              })}
              {asOf && <p className="text-xs text-forest-400 pt-1">Balances as of {asOf}. Balances aren’t saved to the report.</p>}
            </div>
          )}

          {accounts && accounts.length > 0 && (
            <button onClick={addSelected} disabled={selected.size === 0}
              className="mt-3 w-full bg-forest-900 text-cream-100 font-semibold text-sm py-2.5 rounded-xl hover:bg-forest-800 disabled:opacity-50">
              {selected.size === 0 ? 'Select accounts to add' : `Add ${selected.size} account${selected.size === 1 ? '' : 's'}`}
            </button>
          )}
        </>
      )}

      <SaveErrorNotice message={error} className="mt-3" />
    </div>
  )
}

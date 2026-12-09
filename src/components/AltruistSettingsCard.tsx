'use client'

import { useEffect, useState } from 'react'
import { useAltruistStatus } from '@/components/AltruistImport'

const OUTCOME_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Altruist is connected. You can now import accounts while editing a report.' },
  denied: { ok: false, text: 'Altruist access was not granted, so nothing was connected.' },
  error: { ok: false, text: "Couldn't connect to Altruist. Please try again." },
  unavailable: { ok: false, text: 'Altruist isn’t available for your account.' },
}

export default function AltruistSettingsCard() {
  const status = useAltruistStatus()
  const [connected, setConnected] = useState<boolean | null>(null)
  const [disconnecting, setDisconnecting] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const url = new URL(window.location.href)
    const outcome = url.searchParams.get('altruist')
    if (!outcome) return
    setMessage(OUTCOME_MESSAGES[outcome] ?? null)
    url.searchParams.delete('altruist')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  }, [])

  // The card appears only after its status loads, so the browser's own jump
  // to #integrations (from the dashboard announcement or the OAuth return)
  // has nothing to land on. Scroll once it exists.
  useEffect(() => {
    if (status?.available && window.location.hash === '#integrations') {
      document.getElementById('integrations')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [status?.available])

  if (!status?.available) return null

  const isConnected = connected ?? status.connected === true
  const needsReauth = !isConnected && status.needsReauth === true && connected === null

  const disconnect = async () => {
    if (!window.confirm('Disconnect Altruist? Accounts already on reports stay. You’ll need to reconnect to import more.')) return
    setDisconnecting(true)
    try {
      const res = await fetch('/api/altruist/disconnect', { method: 'POST' })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error)
      setConnected(false)
      setMessage({ ok: true, text: 'Altruist is disconnected. You can also revoke CalibrateIQ’s access from your Altruist account.' })
    } catch (err) {
      setMessage({ ok: false, text: (err instanceof Error && err.message) || 'Could not disconnect Altruist. Please try again.' })
    } finally {
      setDisconnecting(false)
    }
  }

  return (
    <div id="integrations" className="mt-6 scroll-mt-6">
      <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="max-w-xl">
            <h2 className="font-semibold text-forest-900 mb-1 flex items-center gap-2">
              Altruist
              {status.environment === 'sandbox' && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-gold-700 bg-cream-100 border border-gold-300 px-1.5 py-0.5 rounded">
                  Sandbox
                </span>
              )}
            </h2>
            <p className="text-sm text-forest-600">
              Import client accounts from Altruist into the account list on your IPS reports.
            </p>
          </div>
          {status.canManage && (isConnected ? (
            <button onClick={disconnect} disabled={disconnecting}
              className="text-sm font-semibold text-forest-700 border border-cream-300 px-4 py-2 rounded-xl hover:bg-cream-50 disabled:opacity-60">
              {disconnecting ? 'Disconnecting…' : 'Disconnect'}
            </button>
          ) : (
            <a href="/api/altruist/connect"
              className="text-sm font-semibold bg-forest-900 text-cream-100 px-4 py-2 rounded-xl hover:bg-forest-800">
              {needsReauth ? 'Reconnect Altruist' : 'Connect Altruist'}
            </a>
          ))}
        </div>

        <p className="text-sm mt-3 text-forest-700">
          {isConnected
            ? <>✓ Connected{status.connectedAt && connected === null ? ` since ${new Date(status.connectedAt).toLocaleDateString()}` : ''}. Everyone at your firm can import accounts.</>
            : needsReauth
              ? (status.canManage
                  ? 'The Altruist connection has expired. Reconnect to keep importing accounts.'
                  : 'The Altruist connection has expired. Ask your firm admin to reconnect it.')
              : (status.canManage
                  ? 'Not connected. You’ll sign in with your Altruist login, and everyone at your firm can then import accounts.'
                  : 'Not connected. Your firm admin can connect Altruist from their Settings page.')}
        </p>

        {message && (
          <p role="status" className={`text-sm mt-3 rounded-xl px-3.5 py-2.5 border ${message.ok
            ? 'text-forest-800 bg-forest-50 border-forest-200'
            : 'text-red-800 bg-red-50 border-red-200'}`}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  )
}

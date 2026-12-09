'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ALTRUIST_LAUNCH } from '@/lib/announcements'

const LOCAL_KEY = `ciq-dismissed-${ALTRUIST_LAUNCH}`

/**
 * Dashboard announcement for the Altruist integration. Stays until the
 * advisor closes it; the dismissal is saved to their account (and to this
 * browser, in case the save fails) so it doesn't come back.
 */
export default function AltruistAnnouncement({ isFirmAdmin, connected }: {
  isFirmAdmin: boolean
  connected: boolean
}) {
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    try { if (localStorage.getItem(LOCAL_KEY)) setHidden(true) } catch { /* storage blocked */ }
  }, [])

  if (hidden) return null

  const dismiss = () => {
    setHidden(true)
    try { localStorage.setItem(LOCAL_KEY, '1') } catch { /* storage blocked */ }
    fetch('/api/announcements/dismiss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ALTRUIST_LAUNCH }),
    }).catch(() => { /* still hidden in this browser */ })
  }

  const steps = [
    {
      title: 'Connect once.',
      text: isFirmAdmin
        ? 'Sign in with your Altruist login on the Settings page. Everyone at your firm can then import accounts.'
        : 'Your firm admin signs in with their Altruist login on the Settings page. Everyone at your firm can then import accounts.',
    },
    {
      title: 'Import while you edit.',
      text: 'On any report, open the Accounts & Strategy section and click Import from Altruist. Search for the household and check the accounts you want.',
    },
    {
      title: 'Finish the details.',
      text: 'Account names, last four digits and tax treatment fill in for you. Add the strategy and purpose, then save.',
    },
  ]

  return (
    <div role="region" aria-label="New: Altruist integration"
      className="relative bg-gold-300 border border-gold-400 shadow-card rounded-2xl p-5 sm:p-6 mb-6">
      <button onClick={dismiss} aria-label="Dismiss announcement" title="Dismiss"
        className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg text-forest-800 hover:text-forest-950 hover:bg-gold-400/50 transition-colors">
        <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>

      <div className="pr-8">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-cream-100 bg-forest-900 px-2 py-0.5 rounded-full">New</span>
          <h2 className="font-semibold text-forest-900">Import client accounts from Altruist</h2>
        </div>
        <p className="text-sm text-forest-900 max-w-3xl">
          CalibrateIQ now connects to Altruist, so you no longer have to type account details into your IPS reports by hand.
        </p>
      </div>

      <ol className="grid gap-3 sm:grid-cols-3 mt-4">
        {steps.map((step, i) => (
          <li key={step.title} className="bg-white rounded-xl border border-gold-400/70 p-3.5 text-sm">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-5 h-5 rounded-full bg-forest-900 text-cream-100 text-[11px] font-bold flex items-center justify-center flex-shrink-0">{i + 1}</span>
              <span className="font-semibold text-forest-900">{step.title}</span>
            </div>
            <p className="text-forest-700 leading-relaxed">{step.text}</p>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex items-center gap-x-4 gap-y-2 flex-wrap">
        {connected ? (
          <p className="text-sm font-semibold text-forest-900">
            ✓ {isFirmAdmin ? 'Altruist is already connected for your firm.' : 'Your firm is already connected, so you can start importing now.'}
          </p>
        ) : isFirmAdmin ? (
          <Link href="/dashboard/settings#integrations"
            className="inline-flex items-center gap-1.5 bg-forest-900 text-cream-100 text-sm font-semibold px-4 py-2 rounded-xl hover:bg-forest-800">
            Go to Settings to connect
            <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <p className="text-sm font-semibold text-forest-900">Ask your firm admin to connect Altruist in Settings.</p>
        )}
        <p className="text-xs text-forest-800">
          The connection is read-only: CalibrateIQ can’t make changes in Altruist, and full account numbers are never stored.
        </p>
      </div>
    </div>
  )
}

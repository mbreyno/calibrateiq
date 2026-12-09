'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { requireWrite, saveErrorMessage } from '@/lib/requireWrite'
import SaveErrorNotice from '@/components/SaveErrorNotice'
import AltruistImport, { useAltruistStatus } from '@/components/AltruistImport'
import {
  calculateRiskProfile,
  calculateAge,
  parseDob,
  CATEGORY_COLORS,
  CATEGORY_DESCRIPTIONS,
  CATEGORY_DESCRIPTIONS_SHORT,
  CATEGORY_SCORE_RANGES,
  QUESTIONS,
  getOverallCategory,
} from '@/lib/scoring'
import type { Client, QuestionnaireResponse, RiskProfile, RiskCategory, InvestmentPreference, ClientAccount, TaxTreatment } from '@/types'

// ─── Date helper ──────────────────────────────────────────────────────────────

function formatSurveyDate(ts: string | undefined, tz: string): string {
  if (!ts) return ''
  const d = new Date(ts)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: tz }) +
    ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function calcAge(dob: string | null | undefined): string {
  const age = calculateAge(dob)
  return age === null ? 'Age unknown' : `Age ${age}`
}

function combinedCategory(members: MemberData[]): RiskCategory {
  if (members.length === 1) return members[0].profile.overall_category
  const [p1, p2] = members.map(m => m.profile)
  // Average the RAW capacity scores — the same values displayed as X/100 and
  // the scale the Portfolio Legend ranges describe. Individual categories were
  // aligned to the raw score in b011a9ad; averaging the normalized values here
  // made a couple with displayed scores 50 & 49 (Moderate Growth, 40–60) land
  // in Conservative Growth because normalization rescales 20–100 down to 0–100.
  return getOverallCategory((p1.risk_capacity_score + p2.risk_capacity_score) / 2)
}

interface MemberData {
  client: Client
  responses: QuestionnaireResponse
  profile: RiskProfile
}

// ─── Icons ───────────────────────────────────────────────────────────────────

const ShieldIcon = () => (
  <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M10 1.944A11.954 11.954 0 012.166 5C2.056 5.649 2 6.319 2 7c0 5.225 3.34 9.67 8 11.317C14.66 16.67 18 12.225 18 7c0-.682-.057-1.35-.166-2.001A11.954 11.954 0 0110 1.944zM11 14a1 1 0 11-2 0 1 1 0 012 0zm0-7a1 1 0 10-2 0v3a1 1 0 102 0V7z" clipRule="evenodd"/>
  </svg>
)

const SlidersIcon = () => (
  <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
    <path d="M5 4a1 1 0 00-2 0v7.268a2 2 0 000 3.464V16a1 1 0 102 0v-1.268a2 2 0 000-3.464V4zM11 4a1 1 0 10-2 0v1.268a2 2 0 000 3.464V16a1 1 0 102 0V8.732a2 2 0 000-3.464V4zM16 3a1 1 0 011 1v7.268a2 2 0 010 3.464V16a1 1 0 11-2 0v-1.268a2 2 0 010-3.464V4a1 1 0 011-1z"/>
  </svg>
)

// ─── Score Gauges ─────────────────────────────────────────────────────────────

function ScoreGauge({ score, max, label, color, primary = false }: { score: number; max: number; label: string; color: string; primary?: boolean }) {
  const pct = Math.round((score / max) * 100)
  if (primary) {
    return (
      <div className="flex-1 bg-white rounded-2xl border-2 shadow-card p-6 print:p-3.5" style={{ borderColor: color }}>
        <div className="flex items-center gap-2 mb-4 print:mb-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full text-white" style={{ backgroundColor: color }}>
            <ShieldIcon />{label}
          </span>
          <span className="text-xs text-forest-500 font-medium">Primary measure</span>
        </div>
        <div className="flex items-end gap-2 mb-4 print:mb-1.5">
          <span className="text-6xl print:text-3xl font-bold text-forest-900 leading-none">{score}</span>
          <span className="text-base print:text-sm text-forest-400 mb-1 print:mb-0.5">/ {max}</span>
        </div>
        <div className="h-3 print:h-2 bg-cream-200 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
      </div>
    )
  }
  return (
    <div className="flex-1 bg-cream-50 rounded-2xl border border-cream-300 p-5 print:p-3.5">
      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest-400 uppercase tracking-wider mb-3 print:mb-1.5">
        <SlidersIcon />{label}
      </div>
      <div className="flex items-end gap-2 mb-3 print:mb-1.5">
        <span className="text-3xl print:text-2xl font-bold text-forest-600">{score}</span>
        <span className="text-sm text-forest-400 mb-0.5">/ {max}</span>
      </div>
      <div className="h-2 bg-cream-300 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  )
}

function MiniGauge({ score, max, label, primary, brandColor }: { score: number; max: number; label: string; primary: boolean; brandColor?: string }) {
  const pct = Math.round((score / max) * 100)
  const color = primary ? (brandColor ?? '#1b4332') : '#74c69d'
  return (
    <div className={`flex-1 rounded-xl p-4 print:p-3 ${primary ? 'bg-white border-2' : 'bg-cream-50 border'}`}
      style={{ borderColor: primary ? color : '#e8e0cc' }}>
      <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide print:tracking-normal mb-2" style={{ color: primary ? color : '#6b7d6a' }}>
        {primary ? <ShieldIcon /> : <SlidersIcon />}
        <span className="truncate">{label}</span>
      </div>
      <div className="flex items-end gap-1.5 mb-2">
        <span className={`font-bold leading-none ${primary ? 'text-4xl print:text-2xl text-forest-900' : 'text-2xl print:text-xl text-forest-600'}`}>{score}</span>
        <span className="text-xs text-forest-400 mb-0.5">/ {max}</span>
      </div>
      <div className="h-1.5 bg-cream-200 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  )
}

// ─── Survey Q&A ───────────────────────────────────────────────────────────────

function ageFromDob(dob: string | null | undefined): string {
  const age = calculateAge(dob)
  return age === null ? 'Not provided' : `${age} years old`
}

function formatDob(dob: string | null | undefined): string | null {
  const d = parseDob(dob)
  if (!d) return null
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

function SurveyResponses({ responses, clientDob }: { responses: QuestionnaireResponse; clientDob?: string | null }) {
  return (
    <div className="space-y-5 print:space-y-2">
      {QUESTIONS.filter(q => q.type === 'radio').map((q) => {
        const key = q.id as keyof QuestionnaireResponse
        const score = responses[key]
        if (typeof score !== 'number') return null

        // Q1 (age) is stored as a computed score from DOB — display the actual age instead
        let displayLabel: string
        if (q.id === 'q1') {
          displayLabel = ageFromDob(clientDob)
        } else {
          const selectedOption = q.options.find(o => o.score === score)
          displayLabel = selectedOption?.label ?? '—'
        }

        return (
          <div key={q.id} className="border-b border-cream-100 pb-5 print:pb-2 last:border-0 last:pb-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider mb-2 print:mb-0.5"
              style={{ color: q.category === 'capacity' ? '#1b4332' : '#74c69d' }}>
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: q.category === 'capacity' ? '#1b4332' : '#74c69d' }} />
              {q.category === 'capacity' ? 'Risk Capacity' : 'Risk Preference'}
            </div>
            <p className="text-sm print:text-xs font-medium text-forest-900 mb-1.5 print:mb-0.5">{q.question}</p>
            <p className="text-sm print:text-xs text-forest-700 bg-cream-50 rounded-lg px-3 print:px-2 py-2 print:py-1 border border-cream-200 inline-flex items-center gap-2">
              {displayLabel}
              {q.id === 'q1' && formatDob(clientDob) && (
                <span className="text-forest-400 print:text-forest-500">· {formatDob(clientDob)}</span>
              )}
            </p>
          </div>
        )
      })}
      {(responses.custom_answers ?? []).map((ca, i) => {
        if (!ca?.question || !ca?.answer) return null
        return (
          <div key={i} className="border-b border-cream-100 pb-5 print:pb-2 last:border-0 last:pb-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider mb-2 print:mb-0.5 text-forest-500">
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0 bg-forest-400" />
              Other Information
            </div>
            <p className="text-sm print:text-xs font-medium text-forest-900 mb-1.5 print:mb-0.5">{ca.question}</p>
            <p className="text-sm print:text-xs text-forest-700 bg-cream-50 rounded-lg px-3 print:px-2 py-2 print:py-1 border border-cream-200 inline-flex items-center gap-2 whitespace-pre-wrap">
              {ca.answer}
            </p>
          </div>
        )
      })}
      {responses.comments && (
        <div className="bg-cream-100 rounded-xl p-4 print:p-2 border border-cream-200">
          <div className="text-xs font-semibold text-forest-500 uppercase tracking-wider mb-1.5 print:mb-0.5">Additional Comments</div>
          <p className="text-sm print:text-xs text-forest-700 leading-relaxed">&ldquo;{responses.comments}&rdquo;</p>
        </div>
      )}
      {responses.completed_at && (
        <div className="text-xs text-forest-500 print:text-forest-600">
          Completed on {new Date(responses.completed_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
        </div>
      )}
    </div>
  )
}

// ─── Print Header (appears on every page) ────────────────────────────────────

function PrintHeader({ advisorLogoUrl, advisorFirmName, reportName, brandColor }: {
  advisorLogoUrl: string | null
  advisorFirmName: string
  reportName: string
  brandColor: string
}) {
  return (
    <div className="print-only mb-5 pb-4 border-b-2" style={{ borderColor: brandColor + '60' }}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {advisorLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={advisorLogoUrl} alt="Firm logo" style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 8 }} />
          ) : (
            <svg style={{ width: 40, height: 40 }} viewBox="0 0 40 40" fill="none">
              <rect width="40" height="40" rx="10" fill={brandColor} />
              <path d="M8 28 L16 18 L22 23 L30 13" stroke="#d4a017" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="30" cy="13" r="3" fill="#d4a017"/>
            </svg>
          )}
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: brandColor }}>{advisorFirmName || 'CalibrateIQ'}</div>
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 11, color: '#6b7d6a' }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: brandColor }}>{reportName}</div>
          <div>Generated {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</div>
        </div>
      </div>
    </div>
  )
}

// ─── Investor Understanding & Acceptance ─────────────────────────────────────

function InvestorAcceptance({ html }: { html: string }) {
  const isEmpty = !html || html === '<br>' || html.replace(/<[^>]*>/g, '').trim() === ''
  if (isEmpty) return null
  return (
    <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
      <h2 className="font-semibold text-forest-900 mb-4">Investor Understanding &amp; Acceptance</h2>
      <div
        className="text-sm text-forest-700 leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-1 [&_li]:my-0.5"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  )
}

// ─── Advisor Notes ────────────────────────────────────────────────────────────

function AdvisorNotes({ initialNotes, onSave }: { initialNotes: string; onSave: (notes: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(initialNotes)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      await onSave(value)
      setSaved(true)
      setEditing(false)
      setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setError(saveErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-forest-900">Advisor Notes</h2>
        {!editing ? (
          <button onClick={() => setEditing(true)}
            className="no-print text-xs font-semibold text-forest-600 hover:text-forest-900 border border-cream-300 px-3 py-1.5 rounded-lg hover:bg-cream-50 transition-colors">
            Edit
          </button>
        ) : (
          <div className="no-print flex gap-2">
            <button onClick={() => { setEditing(false); setValue(initialNotes); setError(null) }}
              className="text-xs font-semibold text-forest-500 hover:text-forest-700 border border-cream-300 px-3 py-1.5 rounded-lg hover:bg-cream-50 transition-colors">
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving}
              className="text-xs font-semibold bg-forest-900 text-cream-100 px-3 py-1.5 rounded-lg hover:bg-forest-800 disabled:opacity-60 transition-colors">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        )}
      </div>
      {editing ? (
        <textarea value={value} onChange={e => setValue(e.target.value)} rows={5}
          placeholder="Add notes about investment goals, special circumstances, or anything relevant to this report…"
          className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent resize-none" />
      ) : value ? (
        <p className="text-sm text-forest-700 leading-relaxed whitespace-pre-wrap">{value}</p>
      ) : (
        <p className="text-sm text-forest-400 italic">No notes yet. Click Edit to add advisor notes.</p>
      )}
      <SaveErrorNotice message={error} className="mt-3" />
      {saved && <p className="text-xs text-forest-500 mt-2">✓ Notes saved</p>}
    </div>
  )
}

// ─── Portfolio Legend ─────────────────────────────────────────────────────────

function PortfolioLegend() {
  return (
    <div className="portfolio-legend-card bg-white rounded-2xl border border-cream-300 shadow-card p-6">
      <h2 className="font-semibold text-forest-900 mb-4">Portfolio Category Legend</h2>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {(['Aggressive Growth', 'Growth', 'Moderate Growth', 'Conservative Growth', 'Preservation'] as RiskCategory[]).map(cat => {
          const color = CATEGORY_COLORS[cat]
          return (
            <div key={cat} className="rounded-xl p-4 border" style={{ borderColor: '#e8e0cc' }}>
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                <span className="text-xs font-bold text-forest-500 tabular-nums">{CATEGORY_SCORE_RANGES[cat]}</span>
                <span className="text-sm font-bold text-forest-900 uppercase tracking-wide">{cat}</span>
              </div>
              <p className="text-xs text-forest-600 leading-relaxed pl-5">{CATEGORY_DESCRIPTIONS[cat]}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Signature Block ─────────────────────────────────────────────────────────

function SignatureBlock({ members }: { members: MemberData[] }) {
  return (
    <div className="mt-10">
      <div className="text-xs font-semibold text-forest-500 uppercase tracking-wider mb-8">
        Client Acknowledgment
      </div>
      <div className={`grid gap-12 ${members.length >= 2 ? 'grid-cols-2' : 'grid-cols-1 max-w-sm'}`}>
        {members.map(({ client }) => (
          <div key={client.id}>
            <div className="border-b border-forest-400 mb-2 pb-10" />
            <div className="text-xs font-medium text-forest-700">
              {client.first_name} {client.last_name}
            </div>
            <div className="text-xs text-forest-400 mt-0.5">Signature &amp; Date</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Investment Preferences display ───────────────────────────────────────────

function PreferenceBadges({ selectedIds, allPreferences }: { selectedIds?: string[] | null; allPreferences: InvestmentPreference[] }) {
  const selected = allPreferences.filter(p => selectedIds?.includes(p.id))
  if (selected.length === 0) {
    return <p className="text-sm text-forest-400 italic">No investment preferences indicated.</p>
  }
  return (
    <div className="flex gap-2 print:gap-1.5 flex-wrap">
      {selected.map(p => (
        <span key={p.id} className="bg-forest-100 text-forest-800 text-sm print:text-xs font-medium px-3 py-1.5 print:px-2 print:py-0.5 rounded-full">
          {p.icon} {p.label}
        </span>
      ))}
    </div>
  )
}

// ─── Section Header (RPQ vs IPS divisions) ──────────────────────────────────

function SectionHeader({ title, accent = '#1b4332' }: { title: string; accent?: string }) {
  return (
    <div className="flex items-center gap-3 pb-1 print:pb-0 break-after-avoid-page">
      <div className="h-7 w-1 rounded-full print:h-5" style={{ backgroundColor: accent }} />
      <h1 className="text-xl print:text-base font-bold uppercase tracking-[0.15em] text-forest-900">
        {title}
      </h1>
    </div>
  )
}

// ─── Recommended Risk Category card ──────────────────────────────────────────

const RISK_CATEGORIES: RiskCategory[] = ['Aggressive Growth', 'Growth', 'Moderate Growth', 'Conservative Growth', 'Preservation']

function RecommendedCategoryCard({
  surveyCategory,
  recommendedCategory,
  recommendationReason,
  onSave,
}: {
  surveyCategory: RiskCategory
  recommendedCategory: RiskCategory | null
  recommendationReason: string
  onSave: (cat: RiskCategory | null, reason: string) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draftCat, setDraftCat] = useState<RiskCategory>(recommendedCategory ?? surveyCategory)
  const [draftReason, setDraftReason] = useState(recommendationReason)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const differs = recommendedCategory !== null && recommendedCategory !== surveyCategory
  const draftDiffers = draftCat !== surveyCategory

  const startEdit = () => {
    setDraftCat(recommendedCategory ?? surveyCategory)
    setDraftReason(recommendationReason)
    setError(null)
    setEditing(true)
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    // Persist NULL when the choice matches the survey — preserves
    // "no explicit choice yet" semantics across reopens.
    const catToSave = draftCat === surveyCategory ? null : draftCat
    const reasonToSave = catToSave ? draftReason.trim() : ''
    try {
      await onSave(catToSave, reasonToSave)
      setEditing(false)
    } catch (err) {
      setError(saveErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className="bg-white rounded-2xl border-2 border-forest-300 shadow-card p-6 print:hidden">
        <h2 className="font-semibold text-forest-900 mb-4">Edit recommended risk category</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-forest-800 mb-2">Category</label>
            <select
              value={draftCat}
              onChange={e => setDraftCat(e.target.value as RiskCategory)}
              className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
            >
              {RISK_CATEGORIES.map(c => (
                <option key={c} value={c}>{c}{c === surveyCategory ? ' — matches survey' : ''}</option>
              ))}
            </select>
          </div>

          {draftDiffers && (
            <div>
              <label className="block text-sm font-medium text-forest-800 mb-2">
                Reason for recommendation
                <span className="text-forest-500 font-normal text-xs"> · shown on the printed IPS</span>
              </label>
              <textarea
                value={draftReason}
                onChange={e => setDraftReason(e.target.value)}
                rows={4}
                placeholder="e.g. Client has 15+ years to retirement and a stable income, so we agreed to take on more risk than the survey result alone would suggest."
                className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-forest-700 resize-none"
              />
              {!draftReason.trim() && (
                <p className="text-xs text-gold-700 mt-1.5">
                  Recommending a different category typically warrants a documented reason. You can save without one, but it will appear blank on the IPS.
                </p>
              )}
            </div>
          )}

          <SaveErrorNotice message={error} />

          <div className="flex gap-2 pt-1">
            <button onClick={() => setEditing(false)}
              className="flex-1 border border-cream-300 text-forest-700 font-medium text-sm py-2.5 rounded-xl hover:bg-cream-50">
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving}
              className="flex-1 bg-forest-900 text-cream-100 font-semibold text-sm py-2.5 rounded-xl hover:bg-forest-800 disabled:opacity-60">
              {saving ? 'Saving…' : 'Save recommendation'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!differs) {
    // Implicitly matches the survey — show a quiet card that hides on print.
    return (
      <div className="no-print bg-cream-50 rounded-2xl border border-cream-300 p-5 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs font-semibold text-forest-500 uppercase tracking-wider mb-1">Recommended Risk Category</div>
          <p className="text-sm text-forest-700">
            Matches the survey result: <strong className="text-forest-900">{surveyCategory}</strong>.
          </p>
        </div>
        <button onClick={startEdit}
          className="text-xs font-semibold text-forest-700 hover:text-forest-900 border border-cream-300 bg-white px-3 py-1.5 rounded-lg hover:bg-cream-100 transition-colors flex-shrink-0">
          Set a different recommendation
        </button>
      </div>
    )
  }

  // Explicit deviation — prominent card that shows in print.
  const color = CATEGORY_COLORS[recommendedCategory as RiskCategory]
  return (
    <div className="rounded-2xl p-6 print:p-4 text-white relative" style={{ backgroundColor: color }}>
      <div className="text-sm print:text-xs font-semibold opacity-80 mb-1 print:mb-0.5">Recommended Risk Category</div>
      <div className="text-3xl print:text-xl font-bold mb-2 print:mb-1">{recommendedCategory}</div>
      <p className="print:hidden text-sm opacity-85 leading-relaxed max-w-2xl">{CATEGORY_DESCRIPTIONS[recommendedCategory as RiskCategory]}</p>
      <p className="hidden print:block text-xs opacity-85 leading-snug max-w-2xl">{CATEGORY_DESCRIPTIONS_SHORT[recommendedCategory as RiskCategory]}</p>
      <div className="mt-3 pt-3 print:mt-2 print:pt-2 border-t border-white/25">
        <div className="text-xs print:text-[10px] font-semibold opacity-80 uppercase tracking-wider mb-1 print:mb-0.5">Reason</div>
        <p className="text-sm print:text-xs opacity-95 leading-relaxed whitespace-pre-wrap">
          {recommendationReason || <span className="italic opacity-70">No reason recorded.</span>}
        </p>
      </div>
      <button onClick={startEdit}
        className="no-print absolute top-5 right-5 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 rounded-lg transition-colors">
        Edit
      </button>
    </div>
  )
}

// ─── Accounts & Strategy ("List out accounts and individual strategy") ───────

const TAX_TREATMENTS: TaxTreatment[] = ['Taxable', 'Tax-deferred', 'Tax-free']

function newAccountRow(): ClientAccount {
  return { id: crypto.randomUUID(), label: '', last_four: '', tax_treatment: 'Taxable', strategy: '', purpose: '', managed: true, considerations: '' }
}

function isBlankAccountRow(r: ClientAccount): boolean {
  return !r.label.trim() && !r.last_four.trim() && !r.strategy && !r.purpose.trim() && !(r.considerations ?? '').trim()
}

function AccountsCard({ accounts, onSave }: {
  accounts: ClientAccount[]
  onSave: (rows: ClientAccount[]) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ClientAccount[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const altruist = useAltruistStatus(editing)

  const startEdit = () => {
    setDraft(accounts.length > 0 ? accounts.map(a => ({ ...a })) : [newAccountRow()])
    setError(null)
    setImporting(false)
    setEditing(true)
  }

  const updateRow = (id: string, patch: Partial<ClientAccount>) => {
    setDraft(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)))
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    const cleaned = draft
      .map(r => ({
        ...r,
        label: r.label.trim(),
        last_four: r.last_four.trim(),
        purpose: r.purpose.trim(),
        managed: r.managed !== false,
        considerations: (r.considerations ?? '').trim(),
      }))
      .filter(r => r.label || r.last_four || r.strategy || r.purpose || r.considerations)
    try {
      await onSave(cleaned)
      setEditing(false)
    } catch (err) {
      setError(saveErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className="bg-white rounded-2xl border-2 border-forest-300 shadow-card p-6 print:hidden">
        <h2 className="font-semibold text-forest-900 mb-4">Edit accounts &amp; strategy</h2>
        <div className="hidden sm:grid grid-cols-12 gap-2 text-xs font-semibold text-forest-500 uppercase tracking-wider mb-2 pr-9">
          <div className="col-span-3">Account</div>
          <div className="col-span-2">Account # (last 4)</div>
          <div className="col-span-2">Tax treatment</div>
          <div className="col-span-2">Strategy</div>
          <div className="col-span-3">Investment Purpose</div>
        </div>
        <div className="space-y-3">
          {draft.map(row => (
            <div key={row.id} className="flex items-start gap-2 pb-3 border-b border-cream-200 last:border-0 last:pb-0">
              <div className="flex-1 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={row.label}
                  onChange={e => updateRow(row.id, { label: e.target.value })}
                  placeholder={'e.g. Bob’s Roth IRA'}
                  className="sm:col-span-3 px-3 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={row.last_four}
                  onChange={e => updateRow(row.id, { last_four: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  placeholder="1234"
                  className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-forest-700"
                />
                <select
                  value={row.tax_treatment}
                  onChange={e => updateRow(row.id, { tax_treatment: e.target.value as TaxTreatment })}
                  className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
                >
                  {TAX_TREATMENTS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <select
                  value={row.strategy}
                  onChange={e => updateRow(row.id, { strategy: e.target.value })}
                  className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
                >
                  <option value="">Select…</option>
                  {RISK_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <input
                  type="text"
                  value={row.purpose}
                  onChange={e => updateRow(row.id, { purpose: e.target.value })}
                  placeholder="e.g. Retirement"
                  className="sm:col-span-3 px-3 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-sm text-forest-800 select-none cursor-pointer flex-shrink-0">
                  <input
                    type="checkbox"
                    checked={row.managed !== false}
                    onChange={e => updateRow(row.id, { managed: e.target.checked })}
                    className="w-4 h-4 accent-forest-700"
                  />
                  Managed by us
                </label>
                <input
                  type="text"
                  value={row.considerations ?? ''}
                  onChange={e => updateRow(row.id, { considerations: e.target.value })}
                  placeholder="Additional considerations — e.g. Our ESG portfolio"
                  className="flex-1 px-3 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
                />
              </div>
              </div>
              <button
                onClick={() => setDraft(prev => prev.filter(r => r.id !== row.id))}
                title="Remove account"
                className="flex-shrink-0 w-7 h-7 mt-1 rounded-lg border border-cream-300 text-forest-400 hover:text-red-600 hover:border-red-300 hover:bg-red-50 transition-colors leading-none"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <button
            onClick={() => setDraft(prev => [...prev, newAccountRow()])}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest-700 hover:text-forest-900 border border-dashed border-cream-400 px-3.5 py-2 rounded-xl hover:bg-cream-50 transition-colors"
          >
            <span className="text-base leading-none">+</span> Add account
          </button>
          {altruist?.available && (altruist.connected ? (
            !importing && (
              <button onClick={() => setImporting(true)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest-700 hover:text-forest-900 border border-cream-400 px-3.5 py-2 rounded-xl hover:bg-cream-50 transition-colors">
                Import from Altruist
              </button>
            )
          ) : (
            <span className="text-xs text-forest-500">
              {altruist.canManage
                ? <>To import accounts from Altruist, {altruist.needsReauth ? 'reconnect' : 'connect'} it in <Link href="/dashboard/settings#integrations" className="underline hover:text-forest-800">Settings</Link>.</>
                : 'To import accounts from Altruist, ask your firm admin to connect it in Settings.'}
            </span>
          ))}
        </div>
        {importing && (
          <AltruistImport
            existing={draft}
            onClose={() => setImporting(false)}
            onAdd={rows => {
              setDraft(prev => [...prev.filter(r => !isBlankAccountRow(r)), ...rows])
              setImporting(false)
            }}
          />
        )}
        <SaveErrorNotice message={error} className="mt-5" />
        <div className="flex gap-2 mt-5">
          <button onClick={() => setEditing(false)}
            className="flex-1 border border-cream-300 text-forest-700 font-medium text-sm py-2.5 rounded-xl hover:bg-cream-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 bg-forest-900 text-cream-100 font-semibold text-sm py-2.5 rounded-xl hover:bg-forest-800 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save accounts'}
          </button>
        </div>
      </div>
    )
  }

  if (accounts.length === 0) {
    return (
      <div className="no-print bg-cream-50 rounded-2xl border border-dashed border-cream-400 p-5 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs font-semibold text-forest-500 uppercase tracking-wider mb-1">Accounts &amp; Strategy</div>
          <p className="text-sm text-forest-600">No accounts listed yet for this report.</p>
        </div>
        <button onClick={startEdit}
          className="text-xs font-semibold text-forest-700 hover:text-forest-900 border border-cream-300 bg-white px-3 py-1.5 rounded-lg hover:bg-cream-100 transition-colors flex-shrink-0">
          + Add accounts
        </button>
      </div>
    )
  }

  return (
    <div className="accounts-card bg-white rounded-2xl border border-cream-300 shadow-card p-6 print:p-3">
      <div className="flex items-center justify-between mb-4 print:mb-1.5">
        <h2 className="font-semibold text-forest-900 print:text-sm">Accounts &amp; Strategy</h2>
        <button onClick={startEdit}
          className="no-print text-xs font-semibold text-forest-600 hover:text-forest-900 border border-cream-300 px-3 py-1.5 rounded-lg hover:bg-cream-50 transition-colors">
          Edit
        </button>
      </div>
      <div className="grid grid-cols-12 gap-3 print:gap-2 text-xs print:text-[9px] font-semibold text-forest-500 uppercase tracking-wider px-3 print:px-2 mb-1.5 print:mb-1">
        <div className="col-span-3">Account</div>
        <div className="col-span-2">Account # (last 4)</div>
        <div className="col-span-2">Tax treatment</div>
        <div className="col-span-2">Strategy</div>
        <div className="col-span-2">Investment Purpose</div>
        <div className="col-span-1">Managed</div>
      </div>
      <div className="space-y-2 print:space-y-1">
        {accounts.map(a => {
          const strategyColor = RISK_CATEGORIES.includes(a.strategy as RiskCategory)
            ? CATEGORY_COLORS[a.strategy as RiskCategory]
            : null
          return (
            <div key={a.id} className="rounded-xl border border-cream-200 bg-cream-50 px-3 py-2.5 print:px-2 print:py-1">
              <div className="grid grid-cols-12 gap-3 print:gap-2 items-center">
                <div className="col-span-3 text-sm print:text-xs font-medium text-forest-900">{a.label || '—'}</div>
                <div className="col-span-2 text-sm print:text-xs text-forest-700 tabular-nums">{a.last_four ? `····${a.last_four}` : '—'}</div>
                <div className="col-span-2">
                  <span className="inline-block text-xs print:text-[10px] font-semibold text-forest-700 bg-forest-100 px-2 py-0.5 print:px-1.5 print:py-0 rounded-full">
                    {a.tax_treatment}
                  </span>
                </div>
                <div className="col-span-2 text-sm print:text-xs font-medium text-forest-900 leading-snug">
                  {strategyColor && (
                    <span className="inline-block w-2 h-2 print:w-1.5 print:h-1.5 rounded-full mr-1.5 print:mr-1 align-middle" style={{ backgroundColor: strategyColor }} />
                  )}
                  {a.strategy || '—'}
                </div>
                <div className="col-span-2 text-sm print:text-xs text-forest-700 leading-snug">{a.purpose || '—'}</div>
                <div className="col-span-1 text-sm print:text-xs font-medium">
                  {a.managed === true ? (
                    <span className="text-forest-900">Yes</span>
                  ) : a.managed === false ? (
                    <span className="text-forest-500">No</span>
                  ) : (
                    <span className="text-forest-400">—</span>
                  )}
                </div>
              </div>
              {a.considerations && (
                <div className="mt-1.5 pt-1.5 print:mt-1 print:pt-1 border-t border-cream-200 text-xs print:text-[10px]">
                  <span className="font-semibold text-forest-500 uppercase tracking-wider mr-1.5">Additional considerations</span>
                  <span className="text-forest-700">{a.considerations}</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── IPS body narrative (top of IPS section) ─────────────────────────────────

function IpsRecommendationNarrative({
  surveyCategory,
  recommendedCategory,
}: {
  surveyCategory: RiskCategory
  recommendedCategory: RiskCategory | null
}) {
  const differs = recommendedCategory !== null && recommendedCategory !== surveyCategory
  return (
    <div className="bg-cream-50 rounded-2xl border border-cream-300 p-5 print:p-4">
      {differs ? (
        <p className="text-sm print:text-xs text-forest-800 leading-relaxed">
          Your survey indicated <strong>{surveyCategory}</strong>. After discussion, you and your advisor agreed on <strong>{recommendedCategory}</strong>.
        </p>
      ) : (
        <p className="text-sm print:text-xs text-forest-800 leading-relaxed">
          Your portfolio category is <strong>{surveyCategory}</strong>.
        </p>
      )}
    </div>
  )
}

// ─── Single Client Layout ─────────────────────────────────────────────────────

function SingleClientReport({ member, category, recommendedCategory, recommendationReason, onSaveRecommendation, accounts, onSaveAccounts, advisorNotes, advisorIpsNotes, onSaveNotes, preferences, advisorFirmName, advisorLogoUrl, reportName, signatureBlock, brandColor }: {
  member: MemberData
  category: RiskCategory
  recommendedCategory: RiskCategory | null
  recommendationReason: string
  onSaveRecommendation: (cat: RiskCategory | null, reason: string) => Promise<void>
  accounts: ClientAccount[]
  onSaveAccounts: (rows: ClientAccount[]) => Promise<void>
  advisorNotes: string
  advisorIpsNotes: string
  onSaveNotes: (n: string) => Promise<void>
  preferences: InvestmentPreference[]
  advisorFirmName: string
  advisorLogoUrl: string | null
  reportName: string
  signatureBlock: boolean
  brandColor?: string
}) {
  const { profile, responses } = member
  const color = CATEGORY_COLORS[category]
  const bc = brandColor ?? '#1b4332'

  return (
    <div className="space-y-5">

      {/* ── Section 1: category + recommendation + scores ───────── */}
      <div className="print-section space-y-5 print:space-y-3">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <SectionHeader title="Investment Policy Statement" accent={bc} />

        <div className="rounded-2xl p-6 print:p-4 text-white" style={{ backgroundColor: color }}>
          <div className="text-sm print:text-xs font-semibold opacity-80 mb-1 print:mb-0.5">Survey Risk Category</div>
          <div className="text-3xl print:text-xl font-bold mb-2 print:mb-1">{category}</div>
          <p className="print:hidden text-sm opacity-85 leading-relaxed max-w-2xl">{CATEGORY_DESCRIPTIONS[category]}</p>
          <p className="hidden print:block text-xs opacity-85 leading-snug max-w-2xl">{CATEGORY_DESCRIPTIONS_SHORT[category]}</p>
          <p className="text-xs print:text-[10px] opacity-70 mt-2 print:mt-1">{calcAge(member.client.date_of_birth)}</p>
        </div>

        <RecommendedCategoryCard
          surveyCategory={category}
          recommendedCategory={recommendedCategory}
          recommendationReason={recommendationReason}
          onSave={onSaveRecommendation}
        />

        <div className="flex gap-4">
          <ScoreGauge score={profile.risk_capacity_score} max={100} label="Risk Capacity" color={bc} primary={true} />
          <ScoreGauge score={profile.risk_tolerance_score} max={100} label="Risk Preference" color="#74c69d" />
        </div>

        {preferences.length > 0 && (
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 print:p-3">
            <h2 className="font-semibold text-forest-900 mb-3 print:mb-1.5 print:text-sm">Investment Preferences</h2>
            <PreferenceBadges selectedIds={profile.selected_preferences} allPreferences={preferences} />
          </div>
        )}

        <AccountsCard accounts={accounts} onSave={onSaveAccounts} />
      </div>

      {/* ── Section 2: portfolio legend ── */}
      <div className="print-section space-y-5">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <PortfolioLegend />
      </div>

      {/* ── Section 3: survey responses ─────────────────────────── */}
      <div className="print-section">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <div className="survey-card bg-white rounded-2xl border border-cream-300 shadow-card p-6 print:p-4">
          <h2 className="font-semibold text-forest-900 mb-5 print:mb-3">Survey Responses</h2>
          <SurveyResponses responses={responses} clientDob={member.client.date_of_birth} />
        </div>
      </div>

      {/* ── Section 4: IPS narrative + acceptance + notes ───────── */}
      <div className="print-section space-y-5">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <IpsRecommendationNarrative surveyCategory={category} recommendedCategory={recommendedCategory} />
        <InvestorAcceptance html={advisorIpsNotes} />
        <AdvisorNotes initialNotes={advisorNotes} onSave={onSaveNotes} />
      </div>

      {/* ── Optional signature page ─────────────────────────────── */}
      {signatureBlock && (
        <div className="print-only print-sig-page">
          <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
          <SignatureBlock members={[member]} />
        </div>
      )}

    </div>
  )
}

// ─── Couple Layout ────────────────────────────────────────────────────────────

function CoupleReport({ members, category, recommendedCategory, recommendationReason, onSaveRecommendation, accounts, onSaveAccounts, advisorNotes, advisorIpsNotes, onSaveNotes, preferences, advisorFirmName, advisorLogoUrl, reportName, signatureBlock, brandColor }: {
  members: MemberData[]
  category: RiskCategory
  recommendedCategory: RiskCategory | null
  recommendationReason: string
  onSaveRecommendation: (cat: RiskCategory | null, reason: string) => Promise<void>
  accounts: ClientAccount[]
  onSaveAccounts: (rows: ClientAccount[]) => Promise<void>
  advisorNotes: string
  advisorIpsNotes: string
  onSaveNotes: (n: string) => Promise<void>
  preferences: InvestmentPreference[]
  advisorFirmName: string
  advisorLogoUrl: string | null
  reportName: string
  signatureBlock: boolean
  brandColor?: string
}) {
  const [m1, m2] = members
  const color = CATEGORY_COLORS[category]
  const bc = brandColor ?? '#1b4332'

  return (
    <div className="space-y-5">

      {/* ── Section 1: category + recommendation + member cards ── */}
      <div className="print-section space-y-5 print:space-y-3">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <SectionHeader title="Investment Policy Statement" accent={bc} />

        <div className="rounded-2xl p-6 print:p-4 text-white" style={{ backgroundColor: color }}>
          <div className="text-sm print:text-xs font-semibold opacity-80 mb-1 print:mb-0.5">Household Survey Risk Category</div>
          <div className="text-3xl print:text-xl font-bold mb-2 print:mb-1">{category}</div>
          <p className="print:hidden text-sm opacity-85 leading-relaxed max-w-2xl">{CATEGORY_DESCRIPTIONS[category]}</p>
          <p className="hidden print:block text-xs opacity-85 leading-snug max-w-2xl">{CATEGORY_DESCRIPTIONS_SHORT[category]}</p>
          <p className="text-xs print:text-[10px] opacity-70 mt-2 print:mt-1">Determined by averaging both members&apos; Risk Capacity scores. Risk Preference is shown for reference only.</p>
        </div>

        <RecommendedCategoryCard
          surveyCategory={category}
          recommendedCategory={recommendedCategory}
          recommendationReason={recommendationReason}
          onSave={onSaveRecommendation}
        />

        {/* Side-by-side member score cards */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 print:gap-3">
          {members.map(({ client, profile }) => {
            const catColor = CATEGORY_COLORS[profile.overall_category]
            return (
              <div key={client.id} className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 print:p-3.5 space-y-4 print:space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-forest-200 flex items-center justify-center text-sm font-bold text-forest-800 flex-shrink-0">
                      {client.first_name[0]}{client.last_name[0]}
                    </div>
                    <div>
                      <div className="font-semibold text-forest-900">{client.first_name} {client.last_name}</div>
                      <div className="text-xs text-forest-500">{calcAge(client.date_of_birth)}</div>
                    </div>
                  </div>
                  <span className="text-xs print:text-[10px] font-bold px-2.5 print:px-2 py-1 rounded-full text-white flex-shrink-0" style={{ backgroundColor: catColor }}>
                    {profile.overall_category}
                  </span>
                </div>
                <div className="flex gap-3 print:gap-2">
                  <MiniGauge score={profile.risk_capacity_score} max={100} label="Risk Capacity" primary={true} brandColor={bc} />
                  <MiniGauge score={profile.risk_tolerance_score} max={100} label="Risk Preference" primary={false} />
                </div>
              </div>
            )
          })}
        </div>

        {preferences.length > 0 && (
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6 print:p-3">
            <h2 className="font-semibold text-forest-900 mb-4 print:mb-1.5 print:text-sm">Investment Preferences</h2>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 print:gap-2">
              {members.map(({ client, profile }) => (
                <div key={client.id} className="bg-cream-50 rounded-xl border border-cream-200 p-4 print:p-2">
                  <div className="flex items-center gap-2 mb-3 print:mb-1.5">
                    <div className="print:hidden w-7 h-7 rounded-full bg-forest-200 flex items-center justify-center text-xs font-bold text-forest-800 flex-shrink-0">
                      {client.first_name[0]}{client.last_name[0]}
                    </div>
                    <span className="font-semibold text-forest-900 text-sm print:text-xs">{client.first_name} {client.last_name}</span>
                  </div>
                  <PreferenceBadges selectedIds={profile.selected_preferences} allPreferences={preferences} />
                </div>
              ))}
            </div>
          </div>
        )}

        <AccountsCard accounts={accounts} onSave={onSaveAccounts} />
      </div>

      {/* ── Section 2: portfolio legend ── */}
      <div className="print-section space-y-5">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <PortfolioLegend />
      </div>

      {/* ── Section 3: survey responses ─────────────────────────── */}
      <div className="print-section">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {[m1, m2].map(({ client, responses }) => (
            <div key={client.id} className="survey-card bg-white rounded-2xl border border-cream-300 shadow-card p-6 print:p-4">
              <div className="flex items-center gap-2 mb-5 print:mb-3">
                <div className="w-7 h-7 rounded-full bg-forest-200 flex items-center justify-center text-xs font-bold text-forest-800 flex-shrink-0">
                  {client.first_name[0]}{client.last_name[0]}
                </div>
                <h2 className="font-semibold print:text-sm text-forest-900">{client.first_name} {client.last_name} — Survey Responses</h2>
              </div>
              <SurveyResponses responses={responses} clientDob={client.date_of_birth} />
            </div>
          ))}
        </div>
      </div>

      {/* ── Section 4: IPS narrative + acceptance + notes ───────── */}
      <div className="print-section space-y-5">
        <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
        <IpsRecommendationNarrative surveyCategory={category} recommendedCategory={recommendedCategory} />
        <InvestorAcceptance html={advisorIpsNotes} />
        <AdvisorNotes initialNotes={advisorNotes} onSave={onSaveNotes} />
      </div>

      {/* ── Optional signature page ─────────────────────────────── */}
      {signatureBlock && (
        <div className="print-only print-sig-page">
          <PrintHeader advisorLogoUrl={advisorLogoUrl} advisorFirmName={advisorFirmName} reportName={reportName} brandColor={bc} />
          <SignatureBlock members={members} />
        </div>
      )}

    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ReportDetailPage() {
  const { id } = useParams<{ id: string }>()
  const supabase = createClient()

  const [reportName, setReportName] = useState('')
  const [members, setMembers] = useState<MemberData[]>([])
  const [advisorNotes, setAdvisorNotes] = useState('')
  const [advisorIpsNotes, setAdvisorIpsNotes] = useState('')
  const [recommendedCategory, setRecommendedCategory] = useState<RiskCategory | null>(null)
  const [recommendationReason, setRecommendationReason] = useState('')
  const [accounts, setAccounts] = useState<ClientAccount[]>([])
  const [preferences, setPreferences] = useState<InvestmentPreference[]>([])
  const [loading, setLoading] = useState(true)
  const [advisorFirmName, setAdvisorFirmName] = useState('')
  const [advisorLogoUrl, setAdvisorLogoUrl] = useState<string | null>(null)
  const [advisorSignatureBlock, setAdvisorSignatureBlock] = useState(false)
  const [advisorBrandColor, setAdvisorBrandColor] = useState('#1b4332')

  // Edit modal
  const [allClients, setAllClients] = useState<Client[]>([])
  const [completedAtMap, setCompletedAtMap] = useState<Record<string, string>>({})
  const [advisorTimezone, setAdvisorTimezone] = useState('America/New_York')
  const [showEditModal, setShowEditModal] = useState(false)
  const [editName, setEditName] = useState('')
  const [editMember1, setEditMember1] = useState('')
  const [editMember2, setEditMember2] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    const { data: hh } = await supabase
      .from('households')
      .select('*, advisor_notes, household_members(client_id)')
      .eq('id', id)
      .single()

    if (!hh) { setLoading(false); return }
    const hhRow = hh as {
      name: string
      advisor_notes?: string | null
      recommended_risk_category?: string | null
      recommendation_reason?: string | null
      accounts?: ClientAccount[] | null
    }
    setReportName(hhRow.name)
    setAdvisorNotes(hhRow.advisor_notes ?? '')
    setRecommendedCategory((hhRow.recommended_risk_category as RiskCategory | null) ?? null)
    setRecommendationReason(hhRow.recommendation_reason ?? '')
    setAccounts(Array.isArray(hhRow.accounts) ? hhRow.accounts : [])

    const advisorId = (hh as { advisor_id: string }).advisor_id

    // Load preferences, firm settings, and all completed clients in parallel.
    // Firm settings come from the server: a sub-user's browser client can't
    // read the parent firm's advisor row under RLS.
    const [{ data: prefs }, firm, { data: allCls }, { data: resps }] = await Promise.all([
      supabase.from('investment_preferences').select('*').eq('advisor_id', advisorId).order('sort_order', { ascending: true }),
      fetch('/api/firm/settings').then(r => (r.ok ? r.json() : null)).catch(() => null) as Promise<{
        timezone: string | null
        firm_name: string
        logo_url: string | null
        signature_block: boolean
        brand_color: string | null
        ips_notes: string
      } | null>,
      supabase.from('clients').select('*').eq('advisor_id', advisorId).eq('status', 'completed').order('first_name'),
      supabase.from('questionnaire_responses').select('client_id, completed_at'),
    ])
    setPreferences(prefs ?? [])
    if (firm?.timezone) setAdvisorTimezone(firm.timezone)
    if (firm?.firm_name) setAdvisorFirmName(firm.firm_name)
    setAdvisorLogoUrl(firm?.logo_url ?? null)
    setAdvisorSignatureBlock(firm?.signature_block === true)
    setAdvisorBrandColor(firm?.brand_color ?? '#1b4332')
    setAdvisorIpsNotes(firm?.ips_notes ?? '')
    setAllClients(allCls ?? [])
    const map: Record<string, string> = {}
    for (const r of (resps ?? [])) { map[r.client_id] = r.completed_at }
    setCompletedAtMap(map)

    const memberRows: MemberData[] = []
    for (const m of (hh.household_members as { client_id: string }[])) {
      const [{ data: client }, { data: resp }] = await Promise.all([
        supabase.from('clients').select('*').eq('id', m.client_id).single(),
        supabase.from('questionnaire_responses').select('*').eq('client_id', m.client_id).single(),
      ])
      if (client && resp) {
        const profile = calculateRiskProfile(resp)
        memberRows.push({ client, responses: resp, profile })
      }
    }
    setMembers(memberRows)
    setLoading(false)
  }, [id])

  useEffect(() => { loadData() }, [loadData])

  const sortedClients = [...allClients].sort((a, b) => {
    const ta = completedAtMap[a.id] ? new Date(completedAtMap[a.id]).getTime() : 0
    const tb = completedAtMap[b.id] ? new Date(completedAtMap[b.id]).getTime() : 0
    return tb - ta
  })

  const handleOpenEdit = () => {
    setEditName(reportName)
    setEditMember1(members[0]?.client.id ?? '')
    setEditMember2(members[1]?.client.id ?? '')
    setEditError(null)
    setShowEditModal(true)
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editMember2 && editMember1 === editMember2) {
      setEditError('Please select two different clients.')
      return
    }
    setEditSaving(true)
    setEditError(null)

    try {
      await updateHousehold({ name: editName })

      // Replace members: delete existing, insert new
      const previousMembers = await requireWrite(
        supabase.from('household_members').delete().eq('household_id', id).select('household_id, client_id')
      )

      const newMembers = [{ household_id: id, client_id: editMember1 }]
      if (editMember2) newMembers.push({ household_id: id, client_id: editMember2 })

      try {
        await requireWrite(supabase.from('household_members').insert(newMembers).select('client_id'))
      } catch (err) {
        // Put the original members back so a failed swap can't leave the report empty.
        await supabase.from('household_members').insert(previousMembers)
        throw err
      }

      setShowEditModal(false)
      loadData()
    } catch (err) {
      setEditError(saveErrorMessage(err))
    } finally {
      setEditSaving(false)
    }
  }

  const updateHousehold = (patch: Record<string, unknown>) =>
    requireWrite(supabase.from('households').update(patch as never).eq('id', id).select('id'))

  const handleSaveNotes = async (notes: string) => {
    await updateHousehold({ advisor_notes: notes })
    setAdvisorNotes(notes)
  }

  const handleSaveRecommendation = async (cat: RiskCategory | null, reason: string) => {
    await updateHousehold({
      recommended_risk_category: cat,
      recommendation_reason: cat ? reason : null,
    })
    setRecommendedCategory(cat)
    setRecommendationReason(cat ? reason : '')
  }

  const handleSaveAccounts = async (rows: ClientAccount[]) => {
    await updateHousehold({ accounts: rows })
    setAccounts(rows)
  }

  if (loading) return (
    <div className="p-8 pt-24 lg:pt-8 flex items-center justify-center min-h-screen">
      <div className="text-forest-600 text-sm">Loading report…</div>
    </div>
  )

  if (members.length === 0) return (
    <div className="p-8 pt-24 lg:pt-8">
      <p className="text-forest-700">Could not load report data. Make sure the survey is completed.</p>
      <Link href="/dashboard/reports" className="text-forest-900 font-semibold underline mt-2 block">← Back to Reports</Link>
    </div>
  )

  const category = combinedCategory(members)
  const categoryColor = CATEGORY_COLORS[category]
  const isCouple = members.length === 2

  return (
    <div className="p-6 lg:p-8 pt-20 lg:pt-8">
      {/* Screen header */}
      <div className="no-print flex items-start gap-4 mb-6">
        <Link href="/dashboard/reports" className="mt-1 text-forest-600 hover:text-forest-900">
          <svg className="w-5 h-5" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clipRule="evenodd"/>
          </svg>
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-forest-900">{reportName}</h1>
            <span className="text-xs font-bold px-2.5 py-1 rounded-full text-white"
              style={{ backgroundColor: categoryColor }}>
              {category}
            </span>
            <span className="text-xs font-medium text-forest-500 bg-cream-100 px-2.5 py-1 rounded-full">
              {isCouple ? 'Couple' : 'Individual'}
            </span>
          </div>
          <p className="text-sm text-forest-600 mt-0.5">
            {members.map(m => `${m.client.first_name} ${m.client.last_name} (${calcAge(m.client.date_of_birth)})`).join(' & ')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={() => {
              const date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).replace(',', '')
              const prev = document.title
              document.title = `IPS - ${reportName} - ${date}`
              window.print()
              document.title = prev
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium bg-forest-900 text-cream-100 px-4 py-2 rounded-xl hover:bg-forest-800 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none">
              {/* Document body */}
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" fill="currentColor" opacity="0.9"/>
              {/* Folded corner */}
              <path d="M14 2v6h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.5"/>
              {/* PDF label */}
              <text x="5" y="19.5" fontSize="5.5" fontWeight="900" fill="#1b4332" fontFamily="Arial, sans-serif" letterSpacing="0.5">PDF</text>
            </svg>
            Export PDF
          </button>
          <button
            onClick={handleOpenEdit}
            className="inline-flex items-center gap-1.5 text-sm font-medium border border-cream-300 text-forest-700 px-4 py-2 rounded-xl hover:bg-cream-50 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/>
            </svg>
            Edit Report
          </button>
        </div>
      </div>

      {/* Edit Report Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowEditModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-elevated w-full max-w-md p-6">
            <h2 className="text-lg font-bold text-forest-900 mb-1">Edit Report</h2>
            <p className="text-sm text-forest-600 mb-5">Update the report name or change which surveys are included.</p>

            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{editError}</div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-forest-800 mb-1.5">Report name *</label>
                <input type="text" required value={editName} onChange={e => setEditName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent" />
              </div>
              <div>
                <label className="block text-sm font-medium text-forest-800 mb-1.5">Client *</label>
                <select required value={editMember1} onChange={e => setEditMember1(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent">
                  <option value="">Select a completed survey…</option>
                  {sortedClients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.first_name} {c.last_name} — {formatSurveyDate(completedAtMap[c.id], advisorTimezone)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-forest-800 mb-1.5">
                  Second client <span className="text-forest-500 font-normal">(optional — for couples)</span>
                </label>
                <select value={editMember2} onChange={e => setEditMember2(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-cream-50 text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent">
                  <option value="">Individual report (no second client)</option>
                  {sortedClients.filter(c => c.id !== editMember1).map(c => (
                    <option key={c.id} value={c.id}>
                      {c.first_name} {c.last_name} — {formatSurveyDate(completedAtMap[c.id], advisorTimezone)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowEditModal(false)}
                  className="flex-1 border border-cream-300 text-forest-700 font-medium text-sm py-3 rounded-xl hover:bg-cream-50">
                  Cancel
                </button>
                <button type="submit" disabled={editSaving}
                  className="flex-1 bg-forest-900 text-cream-100 font-semibold text-sm py-3 rounded-xl hover:bg-forest-800 disabled:opacity-60">
                  {editSaving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isCouple ? (
        <CoupleReport
          members={members}
          category={category}
          recommendedCategory={recommendedCategory}
          recommendationReason={recommendationReason}
          onSaveRecommendation={handleSaveRecommendation}
          accounts={accounts}
          onSaveAccounts={handleSaveAccounts}
          advisorNotes={advisorNotes}
          advisorIpsNotes={advisorIpsNotes}
          onSaveNotes={handleSaveNotes}
          preferences={preferences}
          advisorFirmName={advisorFirmName}
          advisorLogoUrl={advisorLogoUrl}
          reportName={reportName}
          signatureBlock={advisorSignatureBlock}
          brandColor={advisorBrandColor}
        />
      ) : (
        <SingleClientReport
          member={members[0]}
          category={category}
          recommendedCategory={recommendedCategory}
          recommendationReason={recommendationReason}
          onSaveRecommendation={handleSaveRecommendation}
          accounts={accounts}
          onSaveAccounts={handleSaveAccounts}
          advisorNotes={advisorNotes}
          advisorIpsNotes={advisorIpsNotes}
          onSaveNotes={handleSaveNotes}
          preferences={preferences}
          advisorFirmName={advisorFirmName}
          advisorLogoUrl={advisorLogoUrl}
          reportName={reportName}
          signatureBlock={advisorSignatureBlock}
          brandColor={advisorBrandColor}
        />
      )}
    </div>
  )
}

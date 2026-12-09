'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import { applyBrandColors } from '@/lib/colorUtils'
import { requireWrite, saveErrorMessage, type WriteResult } from '@/lib/requireWrite'
import SaveErrorNotice from '@/components/SaveErrorNotice'
import AltruistSettingsCard from '@/components/AltruistSettingsCard'
import type { InvestmentPreference, CustomQuestion } from '@/types'

// ─── Plan metadata ─────────────────────────────────────────────────────────────

const PLAN_META = {
  solo: { label: 'CalibrateIQ Solo', price: '$9/month', subUserLimit: 0 },
  team: { label: 'CalibrateIQ Team', price: '$27/month', subUserLimit: 9 },
  plus: { label: 'CalibrateIQ Plus', price: '$59/month', subUserLimit: 24 },
}

interface SubUser {
  id: string
  email: string | null
  firm_name: string
  created_at: string
}

// ─── Color Field ──────────────────────────────────────────────────────────────

const isValidHex = (s: string) => /^#[0-9A-Fa-f]{6}$/.test(s)

function ColorField({
  label, description, value, defaultValue, onChange,
}: {
  label: string; description: string; value: string; defaultValue: string; onChange: (v: string) => void
}) {
  const pickerRef = useRef<HTMLInputElement>(null)
  const [hex, setHex] = useState(value)

  useEffect(() => { setHex(value) }, [value])

  const handleHexInput = (raw: string) => {
    const v = raw.startsWith('#') ? raw : '#' + raw
    setHex(v)
    if (isValidHex(v)) onChange(v)
  }

  const handlePickerChange = (v: string) => {
    setHex(v)
    onChange(v)
  }

  const safeColor = isValidHex(hex) ? hex : value
  const isDirty = safeColor.toLowerCase() !== defaultValue.toLowerCase()

  return (
    <div>
      <div className="text-sm font-medium text-forest-800 mb-0.5">{label}</div>
      <div className="text-xs text-forest-500 mb-2">{description}</div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => pickerRef.current?.click()}
          title="Open color picker"
          className="w-10 h-10 rounded-xl border-2 border-cream-300 shadow-sm flex-shrink-0 hover:scale-105 transition-transform"
          style={{ backgroundColor: safeColor }}
        />
        <input
          ref={pickerRef}
          type="color"
          value={safeColor}
          onChange={e => handlePickerChange(e.target.value)}
          className="sr-only"
        />
        <input
          type="text"
          value={hex}
          onChange={e => handleHexInput(e.target.value)}
          placeholder={defaultValue}
          maxLength={7}
          className="w-28 px-3 py-2 rounded-lg border border-cream-300 bg-white text-forest-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent"
        />
        {isDirty && (
          <button
            type="button"
            onClick={() => onChange(defaultValue)}
            className="text-xs text-forest-400 hover:text-forest-700 transition-colors"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Rich Text Editor ─────────────────────────────────────────────────────────

function RichTextEditor({ value, onChange, resetKey }: { value: string; onChange: (v: string) => void; resetKey?: number }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const initializedRef = useRef(false)

  // Sync async-loaded value into editor the first time it arrives non-empty.
  useEffect(() => {
    if (editorRef.current && !initializedRef.current && value) {
      editorRef.current.innerHTML = value
      initializedRef.current = true
    }
  }, [value])

  // When resetKey changes (triggered by "Restore to default"), force-reload content.
  useEffect(() => {
    if (resetKey !== undefined && resetKey > 0 && editorRef.current) {
      editorRef.current.innerHTML = value
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus()
    document.execCommand(cmd, false, val ?? undefined)
    if (editorRef.current) onChange(editorRef.current.innerHTML)
  }

  const ToolbarBtn = ({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) => (
    <button
      type="button"
      title={title}
      onMouseDown={e => { e.preventDefault(); onClick() }}
      className="w-7 h-7 flex items-center justify-center rounded text-forest-700 hover:bg-cream-200 hover:text-forest-900 transition-colors text-sm font-medium"
    >
      {children}
    </button>
  )

  return (
    <div className="border border-cream-300 rounded-xl overflow-hidden bg-white">
      {/* Toolbar */}
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-cream-300 bg-cream-50">
        <ToolbarBtn title="Bold" onClick={() => exec('bold')}><strong>B</strong></ToolbarBtn>
        <ToolbarBtn title="Italic" onClick={() => exec('italic')}><em>I</em></ToolbarBtn>
        <ToolbarBtn title="Underline" onClick={() => exec('underline')}><span style={{ textDecoration: 'underline' }}>U</span></ToolbarBtn>
        <div className="w-px h-4 bg-cream-300 mx-1" />
        <ToolbarBtn title="Bullet list" onClick={() => exec('insertUnorderedList')}>
          <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5">
            <circle cx="2" cy="4" r="1.5"/><rect x="5" y="3" width="9" height="2" rx="1"/>
            <circle cx="2" cy="8" r="1.5"/><rect x="5" y="7" width="9" height="2" rx="1"/>
            <circle cx="2" cy="12" r="1.5"/><rect x="5" y="11" width="9" height="2" rx="1"/>
          </svg>
        </ToolbarBtn>
        <ToolbarBtn title="Numbered list" onClick={() => exec('insertOrderedList')}>
          <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5">
            <text x="0" y="5" fontSize="5" fontFamily="sans-serif">1.</text>
            <rect x="5" y="3" width="9" height="2" rx="1"/>
            <text x="0" y="9" fontSize="5" fontFamily="sans-serif">2.</text>
            <rect x="5" y="7" width="9" height="2" rx="1"/>
            <text x="0" y="13" fontSize="5" fontFamily="sans-serif">3.</text>
            <rect x="5" y="11" width="9" height="2" rx="1"/>
          </svg>
        </ToolbarBtn>
      </div>
      {/* Editable area */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={() => { if (editorRef.current) onChange(editorRef.current.innerHTML) }}
        className="min-h-[160px] px-4 py-3 text-sm text-forest-900 leading-relaxed focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
      />
    </div>
  )
}

const DEFAULT_IPS_NOTES = '<p>I have discussed my current financial situation, including my assets, debts, income sources and expenses, and my financial objectives with my advisor. I understand the risks inherent in investing. Investments are not guaranteed and may lose value. I agree to inform my financial advisor whenever my circumstances or preferences regarding these accounts change in order to determine if a revised Investment Policy Statement should be prepared.</p>'

// Timezone options
const TIMEZONES = [
  { value: 'America/New_York',    label: 'Eastern Time (ET) — New York' },
  { value: 'America/Chicago',     label: 'Central Time (CT) — Chicago' },
  { value: 'America/Denver',      label: 'Mountain Time (MT) — Denver' },
  { value: 'America/Phoenix',     label: 'Mountain Time — Phoenix (no DST)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT) — Los Angeles' },
  { value: 'America/Anchorage',   label: 'Alaska Time (AKT) — Anchorage' },
  { value: 'Pacific/Honolulu',    label: 'Hawaii Time (HST) — Honolulu' },
  { value: 'America/Puerto_Rico', label: 'Atlantic Time (AT) — Puerto Rico' },
  { value: 'Europe/London',       label: 'Greenwich Mean Time (GMT) — London' },
  { value: 'Europe/Paris',        label: 'Central European Time (CET) — Paris' },
  { value: 'Asia/Dubai',          label: 'Gulf Standard Time (GST) — Dubai' },
  { value: 'Asia/Singapore',      label: 'Singapore Time (SGT) — Singapore' },
  { value: 'Asia/Tokyo',          label: 'Japan Standard Time (JST) — Tokyo' },
  { value: 'Australia/Sydney',    label: 'Australian Eastern Time (AET) — Sydney' },
]

// Common emoji options for investment preference icons
const EMOJI_OPTIONS = [
  '🌱', '📈', '₿', '🏠', '💰', '🛡️', '🌍', '🎯', '💎', '⚡',
  '🔵', '🟢', '⭐', '🔮', '🏦', '📊', '🌿', '💼', '🪙', '🌐',
  '♻️', '🤝', '📉', '🏗️', '🚀', '🌾', '🏥', '💡', '🛢️', '🎲',
]

function EmojiPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-12 h-12 rounded-xl border border-cream-300 bg-cream-50 text-2xl flex items-center justify-center hover:border-forest-400 transition-colors"
      >
        {value}
      </button>
      {open && (
        <div className="absolute left-0 top-14 z-10 bg-white rounded-2xl border border-cream-300 shadow-elevated p-3 w-64">
          <div className="grid grid-cols-6 gap-1">
            {EMOJI_OPTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                onClick={() => { onChange(emoji); setOpen(false) }}
                className={`w-9 h-9 rounded-lg text-xl flex items-center justify-center hover:bg-cream-100 transition-colors ${value === emoji ? 'bg-forest-100 ring-2 ring-forest-700' : ''}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default function SettingsPage() {
  const supabase = createClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const brandColorDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const brandAccentDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const brandSurfaceDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const brandTextDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Firm settings
  const [firmName, setFirmName] = useState('')
  const [savedFirmName, setSavedFirmName] = useState('')
  const [firmNameSaving, setFirmNameSaving] = useState(false)
  const [firmNameSaved, setFirmNameSaved] = useState(false)
  const [timezone, setTimezone] = useState('America/New_York')
  const [timezoneSaved, setTimezoneSaved] = useState(false)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [signatureBlock, setSignatureBlock] = useState(false)
  const [ipsNotes, setIpsNotes] = useState('')
  const [ipsNotesSaving, setIpsNotesSaving] = useState(false)
  const [ipsNotesSaved, setIpsNotesSaved] = useState(false)
  const [ipsNotesResetKey, setIpsNotesResetKey] = useState(0)
  const [brandColor, setBrandColor] = useState('#1b4332')
  const [brandAccent, setBrandAccent] = useState('#d4a017')
  const [brandSurface, setBrandSurface] = useState('#fefae0')
  const [brandText, setBrandText] = useState('#1b4332')
  const [advisorId, setAdvisorId] = useState<string | null>(null)
  const [masterToken, setMasterToken] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [copiedMaster, setCopiedMaster] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isSubUser, setIsSubUser] = useState(false)
  const [notifyOnCompletion, setNotifyOnCompletion] = useState(true)
  const [customQuestions, setCustomQuestions] = useState<CustomQuestion[]>([])
  const [savingQuestions, setSavingQuestions] = useState(false)
  const [questionsSaved, setQuestionsSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Subscription
  const [subscriptionStatus, setSubscriptionStatus] = useState<string | null>(null)
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null)
  const [advisorPlan, setAdvisorPlan] = useState<string | null>(null)
  const [portalLoading, setPortalLoading] = useState(false)

  // Team members (admin only)
  const [subUsers, setSubUsers] = useState<SubUser[]>([])
  const [subUsersLoading, setSubUsersLoading] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [inviteSuccess, setInviteSuccess] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)

  // Investment preferences
  const [preferences, setPreferences] = useState<InvestmentPreference[]>([])
  const [prefLoading, setPrefLoading] = useState(true)
  const [showAddPref, setShowAddPref] = useState(false)
  const [newPrefLabel, setNewPrefLabel] = useState('')
  const [newPrefIcon, setNewPrefIcon] = useState('⭐')
  const [savingPref, setSavingPref] = useState(false)
  const [editingPref, setEditingPref] = useState<InvestmentPreference | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [editIcon, setEditIcon] = useState('⭐')
  const [deletingPrefId, setDeletingPrefId] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      setUserId(user.id)

      const { data: advisor } = await supabase
        .from('advisors')
        .select('*')
        .eq('user_id', user.id)
        .single()

      if (advisor) {
        setAdvisorId(advisor.id)
        setFirmName(advisor.firm_name ?? '')
        setSavedFirmName(advisor.firm_name ?? '')
        setTimezone(advisor.timezone ?? 'America/New_York')
        setLogoUrl(advisor.logo_url ?? null)
        setSignatureBlock(advisor.signature_block ?? false)
        setIpsNotes(advisor.ips_notes ?? '')
        setBrandColor(advisor.brand_color ?? '#1b4332')
        setBrandAccent(advisor.brand_accent ?? '#d4a017')
        setBrandSurface(advisor.brand_surface ?? '#fefae0')
        setBrandText(advisor.brand_text ?? advisor.brand_color ?? '#1b4332')
        setMasterToken(advisor.master_token ?? null)
        setNotifyOnCompletion(advisor.notify_on_completion !== false)
        setCustomQuestions(Array.isArray(advisor.custom_questions) ? advisor.custom_questions : [])
        setSubscriptionStatus(advisor.subscription_status ?? 'trialing')
        setTrialEndsAt(advisor.trial_ends_at ?? null)
        setAdvisorPlan(advisor.plan ?? 'solo')
        const isSubUserAdvisor = !!advisor.parent_advisor_id
        setIsSubUser(isSubUserAdvisor)
        if (isSubUserAdvisor) {
          // Load parent's master token, IPS notes and preferences for display
          fetch('/api/parent-settings')
            .then(r => r.json())
            .then(({ ips_notes, master_token, preferences: prefs }) => {
              if (master_token) setMasterToken(master_token)
              if (ips_notes !== undefined) setIpsNotes(ips_notes)
              if (prefs) { setPreferences(prefs); setPrefLoading(false) }
            })
            .catch(() => setPrefLoading(false))
        } else {
          loadPreferences(advisor.id)
          loadSubUsers()
        }
      }
    }
    load()
  }, [])

  const loadPreferences = async (aid: string) => {
    setPrefLoading(true)
    const { data } = await supabase
      .from('investment_preferences')
      .select('*')
      .eq('advisor_id', aid)
      .order('sort_order', { ascending: true })
    setPreferences(data ?? [])
    setPrefLoading(false)
  }

  const loadSubUsers = async () => {
    setSubUsersLoading(true)
    const res = await fetch('/api/list-sub-users')
    const { subUsers: data } = await res.json()
    setSubUsers(data ?? [])
    setSubUsersLoading(false)
  }

  const handleInviteSubUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inviteEmail.trim()) return
    setInviting(true)
    setInviteError(null)
    setInviteSuccess(false)
    const res = await fetch('/api/invite-sub-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail.trim() }),
    })
    const { error } = await res.json()
    if (error) {
      setInviteError(error)
    } else {
      setInviteSuccess(true)
      setInviteEmail('')
      setTimeout(() => setInviteSuccess(false), 4000)
    }
    setInviting(false)
  }

  const handleRemoveSubUser = async (subAdvisorId: string) => {
    if (!confirm('Remove this team member? They will lose access to the dashboard.')) return
    setRemovingId(subAdvisorId)
    await fetch('/api/remove-sub-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sub_advisor_id: subAdvisorId }),
    })
    setRemovingId(null)
    loadSubUsers()
  }

  // ── Auto-save handlers ────────────────────────────────────────────────────

  /** Runs one write; on failure shows the page-wide notice and returns false. */
  const save = async (query: PromiseLike<WriteResult<unknown>>): Promise<boolean> => {
    try {
      await requireWrite(query)
      setSaveError(null)
      return true
    } catch (err) {
      setSaveError(saveErrorMessage(err))
      return false
    }
  }

  const updateAdvisor = (patch: Record<string, unknown>) =>
    save(supabase.from('advisors').update(patch as never).eq('id', advisorId!).select('id'))

  const handleSaveFirmName = async () => {
    if (!advisorId || firmName === savedFirmName) return
    setFirmNameSaving(true)
    const ok = await updateAdvisor({ firm_name: firmName })
    setFirmNameSaving(false)
    if (!ok) return
    setSavedFirmName(firmName)
    setFirmNameSaved(true)
    setTimeout(() => setFirmNameSaved(false), 2000)
  }

  const handleTimezoneChange = async (newTz: string) => {
    const previous = timezone
    setTimezone(newTz)
    if (!advisorId) return
    if (!(await updateAdvisor({ timezone: newTz }))) { setTimezone(previous); return }
    setTimezoneSaved(true)
    setTimeout(() => setTimezoneSaved(false), 2000)
  }

  const handleSaveIpsNotes = async () => {
    if (!advisorId) return
    setIpsNotesSaving(true)
    const ok = await updateAdvisor({ ips_notes: ipsNotes })
    setIpsNotesSaving(false)
    if (!ok) return
    setIpsNotesSaved(true)
    setTimeout(() => setIpsNotesSaved(false), 2500)
  }

  const handleSignatureBlockChange = async (checked: boolean) => {
    setSignatureBlock(checked)
    if (!advisorId) return
    if (!(await updateAdvisor({ signature_block: checked }))) setSignatureBlock(!checked)
  }

  const updateCustomQuestion = (id: string, patch: Partial<CustomQuestion>) => {
    setCustomQuestions(prev => prev.map(q => (q.id === id ? { ...q, ...patch } : q)))
  }

  const handleSaveCustomQuestions = async () => {
    if (!advisorId) return
    setSavingQuestions(true)
    const cleaned = customQuestions
      .map(q => ({ ...q, question: q.question.trim(), options: q.options.map(o => o.trim()).filter(Boolean) }))
      .filter(q => q.question)
      .slice(0, 3)
    const ok = await updateAdvisor({ custom_questions: cleaned })
    setSavingQuestions(false)
    if (!ok) return
    setCustomQuestions(cleaned)
    setQuestionsSaved(true)
    setTimeout(() => setQuestionsSaved(false), 2500)
  }

  const handleNotifyToggle = async (checked: boolean) => {
    setNotifyOnCompletion(checked)
    if (!advisorId) return
    if (!(await updateAdvisor({ notify_on_completion: checked }))) setNotifyOnCompletion(!checked)
  }

  const handleBrandColorChange = (color: string) => {
    setBrandColor(color)
    applyBrandColors(color, brandAccent, brandSurface, brandText)
    if (brandColorDebounce.current) clearTimeout(brandColorDebounce.current)
    brandColorDebounce.current = setTimeout(async () => {
      if (!advisorId) return
      await updateAdvisor({ brand_color: color })
    }, 500)
  }

  const handleBrandAccentChange = (accent: string) => {
    setBrandAccent(accent)
    applyBrandColors(brandColor, accent, brandSurface, brandText)
    if (brandAccentDebounce.current) clearTimeout(brandAccentDebounce.current)
    brandAccentDebounce.current = setTimeout(async () => {
      if (!advisorId) return
      await updateAdvisor({ brand_accent: accent })
    }, 500)
  }

  const handleBrandSurfaceChange = (surface: string) => {
    setBrandSurface(surface)
    applyBrandColors(brandColor, brandAccent, surface, brandText)
    if (brandSurfaceDebounce.current) clearTimeout(brandSurfaceDebounce.current)
    brandSurfaceDebounce.current = setTimeout(async () => {
      if (!advisorId) return
      await updateAdvisor({ brand_surface: surface })
    }, 500)
  }

  const handleBrandTextChange = (text: string) => {
    setBrandText(text)
    applyBrandColors(brandColor, brandAccent, brandSurface, text)
    if (brandTextDebounce.current) clearTimeout(brandTextDebounce.current)
    brandTextDebounce.current = setTimeout(async () => {
      if (!advisorId) return
      await updateAdvisor({ brand_text: text })
    }, 500)
  }

  // ── Investment preference handlers ────────────────────────────────────────

  const handleAddPreference = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!advisorId || !newPrefLabel.trim()) return
    setSavingPref(true)

    const nextOrder = preferences.length > 0
      ? Math.max(...preferences.map(p => p.sort_order)) + 1
      : 0

    const ok = await save(supabase
      .from('investment_preferences')
      .insert({ advisor_id: advisorId, label: newPrefLabel.trim(), icon: newPrefIcon, sort_order: nextOrder })
      .select('id'))

    if (ok) {
      setNewPrefLabel('')
      setNewPrefIcon('⭐')
      setShowAddPref(false)
      loadPreferences(advisorId)
    }
    setSavingPref(false)
  }

  const handleStartEdit = (pref: InvestmentPreference) => {
    setEditingPref(pref)
    setEditLabel(pref.label)
    setEditIcon(pref.icon)
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPref || !advisorId) return
    setSavingPref(true)

    const ok = await save(supabase
      .from('investment_preferences')
      .update({ label: editLabel.trim(), icon: editIcon })
      .eq('id', editingPref.id)
      .select('id'))

    setSavingPref(false)
    if (!ok) return
    setEditingPref(null)
    loadPreferences(advisorId)
  }

  const handleDeletePreference = async (prefId: string) => {
    if (!advisorId) return
    setDeletingPrefId(prefId)
    await save(supabase.from('investment_preferences').delete().eq('id', prefId).select('id'))
    setDeletingPrefId(null)
    loadPreferences(advisorId)
  }

  const swapPreferenceOrder = async (a: InvestmentPreference, b: InvestmentPreference) => {
    if (!advisorId) return
    await Promise.all([
      save(supabase.from('investment_preferences').update({ sort_order: b.sort_order }).eq('id', a.id).select('id')),
      save(supabase.from('investment_preferences').update({ sort_order: a.sort_order }).eq('id', b.id).select('id')),
    ])
    loadPreferences(advisorId)
  }

  const handleMoveUp = async (pref: InvestmentPreference, idx: number) => {
    if (idx === 0) return
    await swapPreferenceOrder(pref, preferences[idx - 1])
  }

  const handleMoveDown = async (pref: InvestmentPreference, idx: number) => {
    if (idx === preferences.length - 1) return
    await swapPreferenceOrder(pref, preferences[idx + 1])
  }

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !advisorId || !userId) return

    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Logo must be smaller than 2MB.')
      return
    }

    setUploading(true)
    setUploadError(null)

    const ext = file.name.split('.').pop()
    const path = `${userId}/logo.${ext}`

    const { error: err } = await supabase.storage
      .from('logos')
      .upload(path, file, { upsert: true })

    if (err) {
      setUploadError(`Upload failed: ${err.message}`)
      setUploading(false)
      return
    }

    const { data: urlData } = supabase.storage.from('logos').getPublicUrl(path)
    const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`

    const ok = await updateAdvisor({ logo_url: publicUrl })
    setUploading(false)
    if (ok) setLogoUrl(publicUrl)
  }

  const handleRemoveLogo = async () => {
    if (!advisorId) return
    if (await updateAdvisor({ logo_url: null })) setLogoUrl(null)
  }

  const firmNameDirty = firmName !== savedFirmName

  return (
    <div className="p-6 lg:p-8 pt-20 lg:pt-8 max-w-4xl">
      <SaveErrorNotice message={saveError} onDismiss={() => setSaveError(null)}
        className="fixed bottom-4 left-4 right-4 sm:left-auto sm:max-w-md z-50 shadow-lg" />
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-forest-900 mb-1">Settings</h1>
        <p className="text-forest-600 text-sm">
          {isSubUser
            ? 'Manage your survey link and report preferences. Branding is controlled by your firm administrator.'
            : 'Your firm name and logo appear on every client questionnaire and report you generate.'}
        </p>
      </div>

      {/* Sub-user notice */}
      {isSubUser && (
        <div className="bg-forest-50 border border-forest-200 rounded-2xl px-5 py-4 mb-6">
          <p className="text-sm font-medium text-forest-900 mb-0.5">Team member account</p>
          <p className="text-xs text-forest-600">You&apos;re part of a firm team. Branding, firm name, and subscription are managed by your firm administrator.</p>
        </div>
      )}

      {/* Master survey link — admin only (sub-users see it in their settings block below) */}
      {!isSubUser && masterToken && (
        <div className="bg-forest-900 rounded-2xl p-6 mb-6 text-cream-100">
          <div className="flex items-start gap-3 mb-3">
            <svg className="w-5 h-5 text-gold-400 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M12.586 4.586a2 2 0 112.828 2.828l-3 3a2 2 0 01-2.828 0 1 1 0 00-1.414 1.414 4 4 0 005.656 0l3-3a4 4 0 00-5.656-5.656l-1.5 1.5a1 1 0 101.414 1.414l1.5-1.5zm-5 5a2 2 0 012.828 0 1 1 0 101.414-1.414 4 4 0 00-5.656 0l-3 3a4 4 0 105.656 5.656l1.5-1.5a1 1 0 10-1.414-1.414l-1.5 1.5a2 2 0 11-2.828-2.828l3-3z" clipRule="evenodd"/>
            </svg>
            <div>
              <h2 className="font-semibold text-cream-100">Your Master Survey Link</h2>
              <p className="text-sm text-cream-300 mt-0.5">Send this one link to any client. They enter their own details and complete the survey — no setup required on your end.</p>
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <div className="flex-1 bg-forest-800 border border-forest-700 rounded-xl px-4 py-2.5 text-xs text-cream-300 font-mono truncate">
              {typeof window !== 'undefined' ? window.location.origin : ''}/survey/{masterToken}
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(`${window.location.origin}/survey/${masterToken}`)
                setCopiedMaster(true)
                setTimeout(() => setCopiedMaster(false), 2000)
              }}
              className={`flex-shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl transition-all ${
                copiedMaster ? 'bg-forest-700 text-cream-100' : 'bg-gold-500 text-forest-900 hover:bg-gold-400'
              }`}
            >
              {copiedMaster ? 'Copied!' : 'Copy link'}
            </button>
          </div>
        </div>
      )}

      {/* ── Sub-user: simplified settings ────────────────────────────────────── */}
      {isSubUser && (
        <div className="space-y-6">
          {/* Master survey link */}
          {masterToken && (
            <div className="bg-forest-900 rounded-2xl p-6 text-cream-100">
              <div className="flex items-start gap-3 mb-3">
                <svg className="w-5 h-5 text-gold-400 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M12.586 4.586a2 2 0 112.828 2.828l-3 3a2 2 0 01-2.828 0 1 1 0 00-1.414 1.414 4 4 0 005.656 0l3-3a4 4 0 00-5.656-5.656l-1.5 1.5a1 1 0 101.414 1.414l1.5-1.5zm-5 5a2 2 0 012.828 0 1 1 0 101.414-1.414 4 4 0 00-5.656 0l-3 3a4 4 0 105.656 5.656l1.5-1.5a1 1 0 10-1.414-1.414l-1.5 1.5a2 2 0 11-2.828-2.828l3-3z" clipRule="evenodd"/>
                </svg>
                <div>
                  <h2 className="font-semibold text-cream-100">Your Master Survey Link</h2>
                  <p className="text-sm text-cream-300 mt-0.5">Send this one link to any client.</p>
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <div className="flex-1 bg-forest-800 border border-forest-700 rounded-xl px-4 py-2.5 text-xs text-cream-300 font-mono truncate">
                  {typeof window !== 'undefined' ? window.location.origin : ''}/survey/{masterToken}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/survey/${masterToken}`)
                    setCopiedMaster(true)
                    setTimeout(() => setCopiedMaster(false), 2000)
                  }}
                  className={`flex-shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl transition-all ${
                    copiedMaster ? 'bg-forest-700 text-cream-100' : 'bg-gold-500 text-forest-900 hover:bg-gold-400'
                  }`}
                >
                  {copiedMaster ? 'Copied!' : 'Copy link'}
                </button>
              </div>
            </div>
          )}
          {/* IPS Notes — read-only for sub-users, set by firm admin */}
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
            <div className="flex items-start justify-between mb-1">
              <div>
                <h2 className="font-semibold text-forest-900">Investor Understanding &amp; Acceptance</h2>
                <p className="text-sm text-forest-600 mt-0.5">Set by your firm administrator. Applied to every IPS above per-client Advisor Notes.</p>
              </div>
              <span className="flex-shrink-0 ml-4 text-xs font-medium text-forest-500 bg-cream-100 border border-cream-300 px-3 py-1.5 rounded-lg">
                Read-only
              </span>
            </div>
            <div
              className="mt-4 prose prose-sm max-w-none text-forest-800 bg-cream-50 border border-cream-200 rounded-xl px-4 py-3 pointer-events-none select-text"
              dangerouslySetInnerHTML={{ __html: ipsNotes || '<p class="text-forest-400 italic">No acceptance language configured by your administrator.</p>' }}
            />
          </div>
        </div>
      )}

      {/* ── Admin: full settings ──────────────────────────────────────────────── */}
      {!isSubUser && <div className="space-y-6">

        {/* Logo upload */}
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <h2 className="font-semibold text-forest-900 mb-4">Firm Logo</h2>
          <div className="flex items-center gap-5">
            <div className="w-20 h-20 rounded-2xl bg-cream-200 border-2 border-dashed border-cream-400 flex items-center justify-center overflow-hidden flex-shrink-0">
              {logoUrl ? (
                <Image src={logoUrl} alt="Firm logo" width={80} height={80} className="object-contain w-full h-full p-1" />
              ) : (
                <svg className="w-8 h-8 text-forest-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"/>
                </svg>
              )}
            </div>
            <div>
              <div className="flex gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 text-sm font-medium bg-forest-100 text-forest-800 px-4 py-2 rounded-lg hover:bg-forest-200 disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <svg className="animate-spin w-3.5 h-3.5" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                      </svg>
                      Uploading…
                    </>
                  ) : logoUrl ? 'Replace logo' : 'Upload logo'}
                </button>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="text-sm font-medium text-red-600 hover:text-red-700 px-3 py-2 rounded-lg hover:bg-red-50"
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="text-xs text-forest-500">PNG, JPG, or SVG · Max 2MB · Recommended: square, 400×400px</p>
              {uploadError && <p className="text-xs text-red-600 mt-1">{uploadError}</p>}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* Firm name */}
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <h2 className="font-semibold text-forest-900 mb-4">Firm Name</h2>
          <div>
            <label className="block text-sm font-medium text-forest-800 mb-1.5">Display name</label>
            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={firmName}
                onChange={e => setFirmName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSaveFirmName() }}
                placeholder="e.g. Westbrook Wealth Management"
                className="flex-1 px-4 py-3 rounded-xl border border-cream-300 bg-white text-forest-900 placeholder-forest-700/40 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent"
              />
              <button
                type="button"
                onClick={handleSaveFirmName}
                disabled={firmNameSaving || !firmNameDirty}
                title={firmNameDirty ? 'Save firm name' : 'No changes'}
                className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                  firmNameSaved
                    ? 'bg-forest-100 text-forest-600'
                    : firmNameDirty
                    ? 'bg-forest-700 text-white hover:bg-forest-600'
                    : 'bg-cream-100 text-forest-300 cursor-default'
                }`}
              >
                {firmNameSaving ? (
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                  </svg>
                )}
              </button>
            </div>
            <p className="text-xs text-forest-500 mt-2">
              {firmNameSaved
                ? <span className="text-forest-600 font-medium">✓ Saved</span>
                : firmNameDirty
                ? <span className="text-forest-400">Press Enter or click ✓ to save</span>
                : 'This name appears on your client questionnaires and reports.'}
            </p>
          </div>
        </div>

        {/* Timezone */}
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-semibold text-forest-900">Time Zone</h2>
            {timezoneSaved && (
              <span className="text-xs text-forest-600 font-medium flex items-center gap-1">
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                </svg>
                Saved
              </span>
            )}
          </div>
          <p className="text-xs text-forest-500 mb-4">Used to display survey completion times throughout the app.</p>
          <select
            value={timezone}
            onChange={e => handleTimezoneChange(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-white text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent"
          >
            {TIMEZONES.map(tz => (
              <option key={tz.value} value={tz.value}>{tz.label}</option>
            ))}
          </select>
        </div>

        {/* Brand Colors */}
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <h2 className="font-semibold text-forest-900 mb-1">Brand Colors</h2>
          <p className="text-xs text-forest-500 mb-5">These three colors control every shade throughout the portal and PDF reports. Click a swatch or type a hex code.</p>
          <div className="space-y-5">
            <ColorField
              label="Primary Color"
              description="Sidebar background, headings, buttons, score gauges, and most text."
              value={brandColor}
              defaultValue="#1b4332"
              onChange={handleBrandColorChange}
            />
            <ColorField
              label="Accent Color"
              description="Highlights, badges, active nav item indicators, and PDF decorative elements."
              value={brandAccent}
              defaultValue="#d4a017"
              onChange={handleBrandAccentChange}
            />
            <ColorField
              label="Background Color"
              description="Page background, card fills, and cream-toned surfaces throughout the app."
              value={brandSurface}
              defaultValue="#fefae0"
              onChange={handleBrandSurfaceChange}
            />
            <ColorField
              label="Text Color"
              description="Headings, body copy, labels, and UI text throughout the dashboard and reports."
              value={brandText}
              defaultValue="#1b4332"
              onChange={handleBrandTextChange}
            />
          </div>
          <div className="mt-5 flex items-center gap-2">
            <div className="h-8 rounded-lg flex-1" style={{ backgroundColor: brandColor }} />
            <div className="h-8 rounded-lg w-16" style={{ backgroundColor: brandAccent }} />
            <div className="h-8 rounded-lg w-16 border border-cream-300" style={{ backgroundColor: brandSurface }} />
            <div className="h-8 rounded-lg w-16 flex items-center justify-center text-xs font-semibold" style={{ backgroundColor: brandSurface, color: brandText }}>Aa</div>
            <div className="text-xs text-forest-400 flex-shrink-0">Preview</div>
          </div>
          <p className="text-xs text-forest-400 mt-3">Tip: keep text dark and high-contrast against the background for readability.</p>
        </div>

        {/* Signature Block */}
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <h2 className="font-semibold text-forest-900 mb-1">Signature Block</h2>
          <p className="text-xs text-forest-500 mb-4">When enabled, a signature page is added to the end of PDF reports — one line per client.</p>
          <label className="flex items-center gap-3 cursor-pointer select-none group w-fit">
            <div className="relative">
              <input
                type="checkbox"
                checked={signatureBlock}
                onChange={e => handleSignatureBlockChange(e.target.checked)}
                className="sr-only"
              />
              <div className={`w-10 h-6 rounded-full transition-colors ${signatureBlock ? 'bg-forest-700' : 'bg-cream-300'}`} />
              <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${signatureBlock ? 'translate-x-4' : 'translate-x-0'}`} />
            </div>
            <span className="text-sm font-medium text-forest-900">
              {signatureBlock ? 'Signature block enabled' : 'Signature block disabled'}
            </span>
          </label>
        </div>

        {/* Preview */}
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <h2 className="font-semibold text-forest-900 mb-4">Preview</h2>
          <div className="bg-cream-100 rounded-xl p-5 border border-cream-300">
            <div className="flex items-center gap-3 mb-3">
              {logoUrl ? (
                <Image src={logoUrl} alt="Logo" width={36} height={36} className="rounded-lg object-contain bg-white border border-cream-300" />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-forest-200 flex items-center justify-center text-xs font-bold text-forest-700">
                  {(firmName || 'FN')[0]}
                </div>
              )}
              <div>
                <div className="text-sm font-bold text-forest-900">{firmName || 'Your Firm Name'}</div>
                <div className="text-xs text-forest-600">Investment Profile Questionnaire</div>
              </div>
            </div>
            <div className="text-xs text-forest-500">This is how your branding appears at the top of your client&apos;s questionnaire.</div>
          </div>
        </div>

      </div>}
      {/* end admin full settings block */}

      {/* IPS Notes — visible to all (sub-users handled in their own block above) */}
      {!isSubUser && <div className="mt-6">
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <div className="flex items-start justify-between mb-1">
            <div>
              <h2 className="font-semibold text-forest-900">Investor Understanding &amp; Acceptance</h2>
              <p className="text-sm text-forest-600 mt-0.5">
                Enter your firm&apos;s standard language — investment philosophy, disclosures, or acceptance language. This text appears on every IPS above the per-client Advisor Notes.
              </p>
            </div>
            <div className="flex items-center gap-2 ml-4 flex-shrink-0">
              {ipsNotesSaved && <span className="text-xs text-forest-500">✓ Saved</span>}
              <button
                type="button"
                onClick={() => {
                  setIpsNotes(DEFAULT_IPS_NOTES)
                  setIpsNotesResetKey(k => k + 1)
                }}
                className="text-sm font-medium text-forest-500 hover:text-forest-800 border border-cream-300 px-4 py-1.5 rounded-lg hover:bg-cream-50 transition-colors"
              >
                Restore default
              </button>
              <button
                type="button"
                onClick={handleSaveIpsNotes}
                disabled={ipsNotesSaving}
                className="text-sm font-semibold bg-forest-900 text-cream-100 px-4 py-1.5 rounded-lg hover:bg-forest-800 disabled:opacity-60 transition-colors"
              >
                {ipsNotesSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
          <div className="mt-4">
            <RichTextEditor value={ipsNotes} onChange={setIpsNotes} resetKey={ipsNotesResetKey} />
          </div>
        </div>
      </div>}
      {/* end admin IPS Notes block */}

      {/* Investment Preferences */}
      <div className="mt-6">
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <div className="flex items-start justify-between mb-1">
            <div>
              <h2 className="font-semibold text-forest-900">Investment Preferences</h2>
              <p className="text-sm text-forest-600 mt-0.5">
                {isSubUser
                  ? 'Set by your firm administrator. Applied to every client survey.'
                  : 'These options appear as checkboxes on your client survey. Clients can select any that apply to them.'}
              </p>
            </div>
            {isSubUser ? (
              <span className="flex-shrink-0 ml-4 text-xs font-medium text-forest-500 bg-cream-100 border border-cream-300 px-3 py-1.5 rounded-lg">
                Read-only
              </span>
            ) : !showAddPref && (
              <button
                type="button"
                onClick={() => setShowAddPref(true)}
                className="flex-shrink-0 inline-flex items-center gap-1.5 text-sm font-medium text-forest-700 border border-forest-300 px-3 py-2 rounded-xl hover:bg-cream-50 ml-4"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd"/>
                </svg>
                Add option
              </button>
            )}
          </div>

          <div className="mt-5 space-y-2">
            {prefLoading ? (
              <div className="text-sm text-forest-500 py-4 text-center">Loading…</div>
            ) : preferences.length === 0 && !showAddPref ? (
              <div className="text-center py-6 border-2 border-dashed border-cream-300 rounded-xl">
                <p className="text-sm text-forest-600 font-medium">No preferences configured yet</p>
                <p className="text-xs text-forest-500 mt-1">Add options your clients can select from during their survey.</p>
              </div>
            ) : (
              preferences.map((pref, idx) => (
                <div key={pref.id}>
                  {editingPref?.id === pref.id ? (
                    /* Edit row */
                    <form onSubmit={handleSaveEdit} className="flex items-center gap-3 bg-cream-50 border border-forest-200 rounded-xl p-3">
                      <EmojiPicker value={editIcon} onChange={setEditIcon} />
                      <input
                        type="text"
                        value={editLabel}
                        onChange={e => setEditLabel(e.target.value)}
                        required
                        autoFocus
                        className="flex-1 px-3 py-2 rounded-lg border border-cream-300 bg-white text-sm text-forest-900 focus:outline-none focus:ring-2 focus:ring-forest-700"
                      />
                      <button type="submit" disabled={savingPref}
                        className="text-sm font-semibold text-white bg-forest-900 px-4 py-2 rounded-lg hover:bg-forest-800 disabled:opacity-60">
                        {savingPref ? '…' : 'Save'}
                      </button>
                      <button type="button" onClick={() => setEditingPref(null)}
                        className="text-sm text-forest-600 hover:text-forest-900 px-3 py-2 rounded-lg hover:bg-cream-100">
                        Cancel
                      </button>
                    </form>
                  ) : (
                    /* Display row */
                    <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-cream-200 hover:border-cream-300 bg-white group">
                      {/* Reorder — admin only */}
                      {!isSubUser && (
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveUp(pref, idx)}
                            disabled={idx === 0}
                            className="text-forest-300 hover:text-forest-600 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                            title="Move up"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M14.707 12.707a1 1 0 01-1.414 0L10 9.414l-3.293 3.293a1 1 0 01-1.414-1.414l4-4a1 1 0 011.414 0l4 4a1 1 0 010 1.414z" clipRule="evenodd"/>
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveDown(pref, idx)}
                            disabled={idx === preferences.length - 1}
                            className="text-forest-300 hover:text-forest-600 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                            title="Move down"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd"/>
                            </svg>
                          </button>
                        </div>
                      )}
                      <span className="text-xl w-8 text-center flex-shrink-0">{pref.icon}</span>
                      <span className="flex-1 text-sm font-medium text-forest-900">{pref.label}</span>
                      {/* Edit / delete — admin only */}
                      {!isSubUser && (
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(pref)}
                            className="p-1.5 rounded-lg text-forest-500 hover:text-forest-800 hover:bg-cream-100"
                            title="Edit"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                              <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/>
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreference(pref.id)}
                            disabled={deletingPrefId === pref.id}
                            className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50"
                            title="Delete"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd"/>
                            </svg>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {/* Add new preference form — admin only */}
            {!isSubUser && showAddPref && (
              <form onSubmit={handleAddPreference} className="flex items-center gap-3 bg-cream-50 border border-forest-200 rounded-xl p-3 mt-2">
                <EmojiPicker value={newPrefIcon} onChange={setNewPrefIcon} />
                <input
                  type="text"
                  value={newPrefLabel}
                  onChange={e => setNewPrefLabel(e.target.value)}
                  required
                  autoFocus
                  placeholder="e.g. Socially Responsible / ESG Investing"
                  className="flex-1 px-3 py-2 rounded-lg border border-cream-300 bg-white text-sm text-forest-900 placeholder-forest-700/40 focus:outline-none focus:ring-2 focus:ring-forest-700"
                />
                <button type="submit" disabled={savingPref}
                  className="text-sm font-semibold text-white bg-forest-900 px-4 py-2 rounded-lg hover:bg-forest-800 disabled:opacity-60">
                  {savingPref ? '…' : 'Add'}
                </button>
                <button type="button" onClick={() => { setShowAddPref(false); setNewPrefLabel(''); setNewPrefIcon('⭐') }}
                  className="text-sm text-forest-600 hover:text-forest-900 px-3 py-2 rounded-lg hover:bg-cream-100">
                  Cancel
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* ── Survey Questions ────────────────────────────────────────────────── */}
      {!isSubUser && (
        <div className="mt-6">
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
            <h2 className="font-semibold text-forest-900 mb-1">Survey Questions</h2>
            <p className="text-xs text-forest-500 mb-5">
              Add up to three custom questions to the end of the client questionnaire. Documentation
              only: answers appear on the report under Other Information and never affect risk scoring.
            </p>

            {customQuestions.length === 0 && (
              <p className="text-sm text-forest-400 italic mb-4">No custom questions yet.</p>
            )}

            <div className="space-y-4">
              {customQuestions.map((q, qi) => (
                <div key={q.id} className="rounded-xl border border-cream-300 bg-cream-50 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-semibold text-forest-500 uppercase tracking-wider">Question {qi + 1}</div>
                    <button
                      onClick={() => setCustomQuestions(prev => prev.filter(x => x.id !== q.id))}
                      className="text-xs font-semibold text-forest-400 hover:text-red-600 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    type="text"
                    value={q.question}
                    onChange={e => updateCustomQuestion(q.id, { question: e.target.value })}
                    placeholder="e.g. How would you describe your investing experience today?"
                    className="w-full px-4 py-3 rounded-xl border border-cream-300 bg-white text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent"
                  />
                  <div className="flex items-center gap-2 mt-3">
                    <label className="text-xs font-medium text-forest-600">Answer format</label>
                    <select
                      value={q.options.length > 0 ? 'choice' : 'text'}
                      onChange={e => updateCustomQuestion(q.id, { options: e.target.value === 'choice' ? ['', ''] : [] })}
                      className="px-3 py-1.5 rounded-lg border border-cream-300 bg-white text-forest-900 text-xs focus:outline-none focus:ring-2 focus:ring-forest-700"
                    >
                      <option value="choice">Multiple choice</option>
                      <option value="text">Free text</option>
                    </select>
                  </div>
                  {q.options.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {q.options.map((opt, oi) => (
                        <div key={oi} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={opt}
                            onChange={e => updateCustomQuestion(q.id, { options: q.options.map((o, i) => (i === oi ? e.target.value : o)) })}
                            placeholder={`Option ${oi + 1}`}
                            className="flex-1 px-3 py-2 rounded-lg border border-cream-300 bg-white text-forest-900 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700"
                          />
                          <button
                            onClick={() => updateCustomQuestion(q.id, { options: q.options.filter((_, i) => i !== oi) })}
                            title="Remove option"
                            className="flex-shrink-0 w-6 h-6 rounded-md border border-cream-300 text-forest-400 hover:text-red-600 hover:border-red-300 leading-none text-sm"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        onClick={() => updateCustomQuestion(q.id, { options: [...q.options, ''] })}
                        className="text-xs font-semibold text-forest-600 hover:text-forest-900 border border-dashed border-cream-400 px-2.5 py-1.5 rounded-lg hover:bg-white transition-colors"
                      >
                        + Add option
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 mt-4">
              {customQuestions.length < 3 && (
                <button
                  onClick={() => setCustomQuestions(prev => [...prev, { id: crypto.randomUUID(), question: '', options: ['', ''] }])}
                  className="text-sm font-semibold text-forest-700 hover:text-forest-900 border border-dashed border-cream-400 px-3.5 py-2 rounded-xl hover:bg-cream-50 transition-colors"
                >
                  + Add question
                </button>
              )}
              <button
                onClick={handleSaveCustomQuestions}
                disabled={savingQuestions}
                className="text-sm font-semibold bg-forest-900 text-cream-100 px-4 py-2 rounded-xl hover:bg-forest-800 disabled:opacity-60 transition-colors"
              >
                {savingQuestions ? 'Saving…' : 'Save questions'}
              </button>
              {questionsSaved && <span className="text-xs text-forest-500">✓ Questions saved</span>}
            </div>
          </div>
        </div>
      )}

      <AltruistSettingsCard />

      {/* ── Subscription ────────────────────────────────────────────────── */}
      {!isSubUser && (
        <div className="mt-6">
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
            <h2 className="text-base font-semibold text-forest-900 mb-4">Subscription</h2>
            {(() => {
              const isActive = subscriptionStatus === 'active'
              const isTrialing = subscriptionStatus === 'trialing'
              const days = trialEndsAt
                ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86400000))
                : null
              const planInfo = PLAN_META[advisorPlan as keyof typeof PLAN_META] ?? PLAN_META.solo
              const subUserLimit = planInfo.subUserLimit
              const subUserCount = subUsers.length

              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      {isActive && (
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" />
                          <span className="text-sm font-medium text-forest-900">
                            {planInfo.label} — {planInfo.price}
                          </span>
                        </div>
                      )}
                      {isTrialing && days != null && days > 0 && (
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-gold-500 flex-shrink-0" />
                          <span className="text-sm font-medium text-forest-900">
                            Trial — {days} day{days === 1 ? '' : 's'} remaining
                          </span>
                        </div>
                      )}
                      {subscriptionStatus === 'past_due' && (
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
                          <span className="text-sm font-medium text-red-700">Payment past due</span>
                        </div>
                      )}
                      <p className="text-xs text-forest-500 mt-1">
                        {isActive
                          ? subUserLimit > 0
                            ? `${subUserCount} of ${subUserLimit} team member slot${subUserLimit === 1 ? '' : 's'} used · Manage billing below.`
                            : 'Manage your payment method and billing history below.'
                          : isTrialing && days != null && days > 0
                            ? `Trial ends ${new Date(trialEndsAt!).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`
                            : 'Subscribe to keep full access.'}
                      </p>
                    </div>

                    {isActive || subscriptionStatus === 'past_due' ? (
                      <button
                        onClick={async () => {
                          setPortalLoading(true)
                          const res = await fetch('/api/stripe-portal', { method: 'POST' })
                          const { url, error } = await res.json()
                          if (url) window.location.href = url
                          else { alert(error || 'Unable to open billing portal.'); setPortalLoading(false) }
                        }}
                        disabled={portalLoading}
                        className="flex-shrink-0 text-sm font-semibold bg-forest-900 text-cream-100 px-5 py-2.5 rounded-xl hover:bg-forest-800 disabled:opacity-60 transition-colors"
                      >
                        {portalLoading ? 'Opening…' : 'Manage billing'}
                      </button>
                    ) : (
                      <a
                        href="/upgrade"
                        className="flex-shrink-0 text-sm font-semibold bg-forest-900 text-cream-100 px-5 py-2.5 rounded-xl hover:bg-forest-800 transition-colors"
                      >
                        View plans
                      </a>
                    )}
                  </div>

                  {/* Upgrade nudge for Solo users who want team features */}
                  {isActive && (advisorPlan === 'solo' || !advisorPlan) && (
                    <div className="bg-forest-50 border border-forest-200 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-forest-900">Need team access?</p>
                        <p className="text-xs text-forest-600 mt-0.5">Upgrade to Team ($27/mo) or Plus ($59/mo) to add up to 9 or 24 additional advisors.</p>
                      </div>
                      <button
                        disabled={portalLoading}
                        onClick={async () => {
                          setPortalLoading(true)
                          const res = await fetch('/api/stripe-portal', { method: 'POST' })
                          const { url, error } = await res.json()
                          if (url) window.location.href = url
                          else { alert(error || 'Unable to open billing portal.'); setPortalLoading(false) }
                        }}
                        className="flex-shrink-0 text-sm font-semibold text-forest-700 border border-forest-300 px-4 py-2 rounded-xl hover:bg-forest-100 disabled:opacity-60 transition-colors"
                      >
                        {portalLoading ? 'Opening…' : 'Upgrade'}
                      </button>
                    </div>
                  )}
                </div>
              )
            })()}
          </div>
        </div>
      )}

      {/* ── Team Members (admin only, Team/Plus plan) ───────────────────────── */}
      {!isSubUser && (
        <div className="mt-6">
          <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
            <div className="flex items-start justify-between mb-1">
              <div>
                <h2 className="font-semibold text-forest-900">Team Members</h2>
                <p className="text-sm text-forest-600 mt-0.5">
                  {subscriptionStatus !== 'active' || !advisorPlan || advisorPlan === 'solo'
                    ? 'Upgrade to Team or Plus to invite additional advisors to your account.'
                    : `Invite advisors to your firm. They inherit your branding and settings.`}
                </p>
              </div>
            </div>

            {subscriptionStatus === 'active' && advisorPlan && advisorPlan !== 'solo' ? (
              <div className="mt-5 space-y-4">
                {/* Invite form */}
                <form onSubmit={handleInviteSubUser} className="flex gap-2 items-start">
                  <div className="flex-1">
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={e => { setInviteEmail(e.target.value); setInviteError(null) }}
                      placeholder="advisor@theirfirm.com"
                      required
                      className="w-full px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-forest-900 placeholder-forest-700/40 text-sm focus:outline-none focus:ring-2 focus:ring-forest-700 focus:border-transparent"
                    />
                    {inviteError && <p className="text-xs text-red-600 mt-1">{inviteError}</p>}
                    {inviteSuccess && <p className="text-xs text-forest-600 font-medium mt-1">✓ Invitation sent!</p>}
                  </div>
                  <button
                    type="submit"
                    disabled={inviting || !inviteEmail.trim()}
                    className="flex-shrink-0 text-sm font-semibold bg-forest-900 text-cream-100 px-4 py-2.5 rounded-xl hover:bg-forest-800 disabled:opacity-60 transition-colors"
                  >
                    {inviting ? 'Sending…' : 'Invite'}
                  </button>
                </form>

                {/* Sub-user list */}
                {subUsersLoading ? (
                  <div className="text-sm text-forest-500 text-center py-4">Loading team…</div>
                ) : subUsers.length === 0 ? (
                  <div className="text-center py-5 border-2 border-dashed border-cream-300 rounded-xl">
                    <p className="text-sm text-forest-600 font-medium">No team members yet</p>
                    <p className="text-xs text-forest-500 mt-1">Invited advisors will appear here once they accept.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {subUsers.map(sub => (
                      <div key={sub.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-cream-200 bg-white">
                        <div className="w-8 h-8 rounded-full bg-forest-100 flex items-center justify-center text-xs font-bold text-forest-700 flex-shrink-0">
                          {(sub.email || sub.firm_name || '?')[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-forest-900 truncate">
                            {sub.email || sub.firm_name || 'Team member'}
                          </div>
                          <div className="text-xs text-forest-500">
                            Joined {new Date(sub.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRemoveSubUser(sub.id)}
                            disabled={removingId === sub.id}
                            className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50 transition-colors"
                            title="Remove team member"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd"/>
                            </svg>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Slot usage */}
                {(() => {
                  const limit = PLAN_META[advisorPlan as keyof typeof PLAN_META]?.subUserLimit ?? 0
                  return limit > 0 ? (
                    <p className="text-xs text-forest-500 text-right">
                      {subUsers.length} of {limit} team member slot{limit === 1 ? '' : 's'} used
                    </p>
                  ) : null
                })()}
              </div>
            ) : (
              <div className="mt-4">
                <button
                  disabled={portalLoading}
                  onClick={async () => {
                    setPortalLoading(true)
                    const res = await fetch('/api/stripe-portal', { method: 'POST' })
                    const { url, error } = await res.json()
                    if (url) window.location.href = url
                    else { alert(error || 'Unable to open billing portal.'); setPortalLoading(false) }
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold bg-forest-900 text-cream-100 px-5 py-2.5 rounded-xl hover:bg-forest-800 disabled:opacity-60 transition-colors"
                >
                  {portalLoading ? 'Opening…' : 'Upgrade to add team members →'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Notifications ───────────────────────────────────────────────────── */}
      <div className="mt-6">
        <div className="bg-white rounded-2xl border border-cream-300 shadow-card p-6">
          <h2 className="font-semibold text-forest-900 mb-1">Notifications</h2>
          <p className="text-xs text-forest-500 mb-5">Control which emails you receive from CalibrateIQ.</p>
          <label className="flex items-center justify-between gap-4 cursor-pointer select-none">
            <div>
              <div className="text-sm font-medium text-forest-900">Survey completion alerts</div>
              <div className="text-xs text-forest-500 mt-0.5">Get an email each time a client completes their investment profile questionnaire.</div>
            </div>
            <div className="relative flex-shrink-0" onClick={() => handleNotifyToggle(!notifyOnCompletion)}>
              <div className={`w-10 h-6 rounded-full transition-colors ${notifyOnCompletion ? 'bg-forest-700' : 'bg-cream-300'}`} />
              <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${notifyOnCompletion ? 'translate-x-4' : 'translate-x-0'}`} />
            </div>
          </label>
        </div>
      </div>
    </div>
  )
}

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export type CurrentAdvisor = {
  userId: string
  email: string
  advisorId: string
  /** The firm's advisor id: the admin's own id, or the parent's for sub-users. */
  firmId: string
  isFirmAdmin: boolean
}

/** The signed-in user's advisor row and firm, or null when signed out. Server only. */
export async function getCurrentAdvisor(): Promise<CurrentAdvisor | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: me } = await createAdminClient()
    .from('advisors')
    .select('id, parent_advisor_id')
    .eq('user_id', user.id)
    .single()
  if (!me) return null

  return {
    userId: user.id,
    email: user.email ?? '',
    advisorId: me.id,
    firmId: me.parent_advisor_id ?? me.id,
    isFirmAdmin: !me.parent_advisor_id,
  }
}

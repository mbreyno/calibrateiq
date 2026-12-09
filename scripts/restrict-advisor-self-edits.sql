-- Applied 2026-12-09 as migration restrict_advisor_self_edits. See supabase/schema.sql.
revoke insert, update, delete, truncate, references, trigger on table public.advisors from anon, authenticated;

grant update (
  firm_name, logo_url, timezone, signature_block,
  brand_color, brand_accent, brand_text, brand_surface,
  ips_notes, notify_on_completion, custom_questions
) on table public.advisors to authenticated;

drop policy if exists "Advisors can insert own row" on public.advisors;
drop policy if exists "Advisors can manage their own profile" on public.advisors;

alter policy "Advisors can update own row" on public.advisors
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- One-time backfill, run alongside: pending team invites created before the
-- app_metadata change get their firm recorded in app_metadata.
-- update auth.users u set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
--   || jsonb_build_object('role', 'sub_user', 'parent_advisor_id', u.raw_user_meta_data->>'parent_advisor_id')
-- where u.raw_user_meta_data->>'role' = 'sub_user' and u.invited_at is not null
--   and not exists (select 1 from public.advisors a where a.user_id = u.id);

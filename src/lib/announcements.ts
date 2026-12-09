/**
 * Dashboard announcements. Each has a stable ID; once an advisor closes one,
 * the ID is added to advisors.dismissed_announcements and it stays hidden.
 * To announce something new, add an ID here and render it on the dashboard.
 */
export const ALTRUIST_LAUNCH = 'altruist-launch-2026-12'

export const ANNOUNCEMENT_IDS: readonly string[] = [ALTRUIST_LAUNCH]

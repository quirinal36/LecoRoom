import type { Context } from 'hono'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  SITE_URL: string
  LOCAL_DEMO?: string
  BETTER_AUTH_SECRET?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  KAKAO_CLIENT_ID?: string
  KAKAO_CLIENT_SECRET?: string
  ADMIN_USER_IDS?: string
  TOSS_CLIENT_KEY?: string
  TOSS_SECRET_KEY?: string
  RESEND_API_KEY?: string
  QUOTE_FROM?: string
  SOLAPI_API_KEY?: string
  SOLAPI_API_SECRET?: string
  SOLAPI_SENDER?: string
  SOLAPI_PF_ID?: string
  SOLAPI_TEMPLATE_ID?: string
  SOLAPI_REMINDER_TEMPLATE_ID?: string
  BAROBILL_CERT_KEY?: string
  BAROBILL_CORP_NUM?: string
  BAROBILL_USER_ID?: string
  BAROBILL_CEO?: string
  BAROBILL_ADDR?: string
  BAROBILL_CONTACT?: string
  BAROBILL_EMAIL?: string
  BAROBILL_TEST_EMAIL?: string
  BAROBILL_MODE?: string
  // CLRouter key for the lobby guide's AI answers. Without it the guide answers by rule only.
  CLROUTER_API_KEY?: string
  // A model id from GET /v1/models. Defaults to plexus/gpt-sol.
  CLROUTER_MODEL?: string
  // Let's Coding Lounge's Supabase and its publishable key, for the works on the tour's monitors.
  LOUNGE_SUPABASE_URL?: string
  LOUNGE_SUPABASE_KEY?: string
}
export type Actor = { id: string; name: string; admin: boolean }
export type Bindings = { Bindings: Env; Variables: { demo: boolean; user: Actor | null } }
export type Ctx = Context<Bindings>
export const uid = () => crypto.randomUUID().replaceAll('-', '')
export const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
export const hash = async (text: string) =>
  hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

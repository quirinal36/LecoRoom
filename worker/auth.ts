import { betterAuth } from 'better-auth'
import { getCookie } from 'hono/cookie'
import { BookingError } from '../src/lib/booking'
import type { Actor, Ctx, Env } from './env'

export function providers(env: Env) {
  return {
    kakao: !!(env.BETTER_AUTH_SECRET && env.KAKAO_CLIENT_ID && env.KAKAO_CLIENT_SECRET),
    google: !!(env.BETTER_AUTH_SECRET && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  }
}
export function auth(env: Env) {
  const enabled = providers(env)
  if (!env.BETTER_AUTH_SECRET || (!enabled.google && !enabled.kakao))
    throw new BookingError('로그인 서비스 설정을 준비 중입니다.', 503)
  return betterAuth({
    appName: '렛츠코딩라운지',
    baseURL: env.SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    trustedOrigins: [env.SITE_URL],
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    socialProviders: {
      ...(enabled.google && {
        google: {
          clientId: env.GOOGLE_CLIENT_ID!,
          clientSecret: env.GOOGLE_CLIENT_SECRET!,
          // Sign-in asks for the profile only. Without this, Google re-requests every scope the
          // account once granted to another app in the same Cloud project and can reject the mix.
          includeGrantedScopes: false,
        },
      }),
      ...(enabled.kakao && {
        kakao: {
          clientId: env.KAKAO_CLIENT_ID!,
          clientSecret: env.KAKAO_CLIENT_SECRET!,
          disableDefaultScope: true,
          scope: ['profile_nickname'],
          // A stable provider identifier keeps personal and invoice email addresses separate.
          mapProfileToUser: (profile: { id: number }) => ({
            email: 'kakao-' + profile.id + '@accounts.invalid',
            emailVerified: false,
          }),
        },
      }),
    },
  })
}

export async function actor(c: Ctx): Promise<Actor | null> {
  if (c.var.demo) {
    const id = getCookie(c, 'leco_demo')
    return id && /^[0-9a-f]{32}$/.test(id) ? { id: 'dev-' + id, name: '테스트 담당자', admin: true } : null
  }
  const p = providers(c.env)
  if (!p.google && !p.kakao) return null
  const s = await auth(c.env).api.getSession({ headers: c.req.raw.headers })
  if (!s) return null
  return {
    id: s.user.id,
    name: s.user.name,
    admin: !!c.env.ADMIN_USER_IDS?.split(',')
      .map((x) => x.trim())
      .includes(s.user.id),
  }
}
export function member(c: Ctx) {
  if (!c.var.user) throw new BookingError('로그인이 필요합니다.', 401)
  return c.var.user
}
export function admin(c: Ctx) {
  const user = member(c)
  if (!user.admin) throw new BookingError('운영자 전용입니다.', 403)
  return user
}

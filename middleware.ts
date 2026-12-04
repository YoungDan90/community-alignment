import { NextResponse, type NextRequest } from 'next/server'

const protectedRoutes = [
  '/dashboard', '/selah', '/word-to-walk', '/prayer-wall',
  '/pastor', '/onboarding', '/rotas', '/my-rota', '/groups',
  '/members', '/inbox', '/announcements', '/documents',
  '/worship', '/profile', '/discipleship', '/one-to-one', '/calendar',
]

// Signed-in users land on /login (e.g. the native app's entry point, or a
// stale bookmark) should go straight to the dashboard instead of seeing
// the form again.
const signedInRedirects = ['/login', '/signup']

// Public marketing/visitor routes that make no sense inside the native
// app shell — a member opening the app should never land on the church
// website or the public join form.
const marketingRoutes = ['/', '/join']

// events.alignmentchurch.uk is served from app/events-site in this same
// deployment; the subdomain's own paths map onto that folder.
const EVENTS_HOST_PREFIX = 'events.'
const EVENTS_SITE_PATH = '/events-site'

// pastoral.alignmentchurch.uk is served from app/pastoral-site, but all of
// its data lives in a separate Supabase project.
const PASTORAL_HOST_PREFIX = 'pastoral.'
const PASTORAL_SITE_PATH = '/pastoral-site'

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const host = request.headers.get('host') ?? ''

  if (host.startsWith(PASTORAL_HOST_PREFIX)) {
    const url = request.nextUrl.clone()
    url.pathname = pathname === '/' ? PASTORAL_SITE_PATH : `${PASTORAL_SITE_PATH}${pathname}`
    const res = NextResponse.rewrite(url)
    // Sensitive records: never cache, never index, never leak the URL onward.
    res.headers.set('Cache-Control', 'no-store, max-age=0')
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set('Referrer-Policy', 'no-referrer')
    res.headers.set('X-Frame-Options', 'DENY')
    return res
  }

  if (pathname.startsWith(PASTORAL_SITE_PATH) && host.endsWith('alignmentchurch.uk')) {
    return NextResponse.redirect(`https://pastoral.alignmentchurch.uk${pathname.slice(PASTORAL_SITE_PATH.length) || '/'}`, 308)
  }

  if (host.startsWith(EVENTS_HOST_PREFIX)) {
    const url = request.nextUrl.clone()
    url.pathname = pathname === '/' ? EVENTS_SITE_PATH : `${EVENTS_SITE_PATH}${pathname}`
    return NextResponse.rewrite(url)
  }

  // On the main domain, send the internal folder path to the subdomain so
  // each event has one canonical, shareable URL.
  if (pathname.startsWith(EVENTS_SITE_PATH) && host.endsWith('alignmentchurch.uk')) {
    const rest = pathname.slice(EVENTS_SITE_PATH.length)
    return NextResponse.redirect(`https://events.alignmentchurch.uk${rest || '/'}${request.nextUrl.search}`, 308)
  }

  // capacitor.config.ts tags every native-app request with this UA suffix
  // so it can be told apart from someone just visiting the site in Safari.
  const isNativeApp = request.headers.get('user-agent')?.includes('AlignmentChurchNativeApp') ?? false

  // Supabase stores the session as sb-<project-ref>-auth-token
  // @supabase/ssr chunks the token: sb-<ref>-auth-token, sb-<ref>-auth-token.0, .1 …
  const hasSession = request.cookies.getAll().some(
    ({ name }) => name.startsWith('sb-') && name.includes('-auth-token')
  )

  if (isNativeApp && marketingRoutes.includes(pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = hasSession ? '/dashboard' : '/login'
    return NextResponse.redirect(url)
  }

  if (hasSession && signedInRedirects.some(route => pathname.startsWith(route))) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  const isProtected = protectedRoutes.some(route => pathname.startsWith(route))
  if (!isProtected) return NextResponse.next()

  if (!hasSession) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icons|manifest.json|sw.js|workbox|worker|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|api/).*)',
  ],
}

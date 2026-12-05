import type { Page, Route } from '@playwright/test'

export type ProductionNetworkGuard = {
  blockedExternalRequests: string[]
}

/** Allow only the deployed Pages origin to reach the network. Supabase calls must be intercepted by mockSupabase. */
export async function installProductionNetworkGuard(page: Page, allowedOrigin: string): Promise<ProductionNetworkGuard> {
  const allowed = new URL(allowedOrigin).origin
  const state: ProductionNetworkGuard = { blockedExternalRequests: [] }
  await page.route('**/*', async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    const isReadOnlyPageRequest = url.origin === allowed && ['GET', 'HEAD', 'OPTIONS'].includes(request.method())
    if (isReadOnlyPageRequest) {
      await route.continue()
      return
    }
    state.blockedExternalRequests.push(`${request.method()} ${url.origin}${url.pathname}`)
    await route.abort('blockedbyclient')
  })
  return state
}

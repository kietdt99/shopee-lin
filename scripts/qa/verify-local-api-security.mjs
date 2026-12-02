import { dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { loadLocalApiConfig, LocalApiConfigError } from './local-api-config.mjs'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const localEnvPath = resolve(process.argv.slice(2).find((argument) => argument !== '--') || resolve(projectRoot, '.env.development.local'))

function assert(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { safeToDisplay: true })
}

async function runApiSecurityChecks({ apiUrl, publishableKey, password, adminEmail, viewerEmail }) {
  const request = async (path, { method = 'GET', token, body, key = publishableKey, prefer } = {}) => {
    const headers = { apikey: key, ...(token ? { authorization: `Bearer ${token}` } : {}) }
    if (body !== undefined) headers['content-type'] = 'application/json'
    if (prefer) headers.prefer = prefer
    try {
      return await fetch(`${apiUrl}${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
    } catch {
      throw Object.assign(new Error('Could not reach isolated local Supabase. Start the local stack and retry; request details were suppressed.'), { safeToDisplay: true })
    }
  }

  async function signIn(email) {
    const response = await request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email, password },
    })
    assert(response.ok, `Local password sign-in failed for an allowlisted test role (HTTP ${response.status}); response details suppressed.`)
    try {
      return await response.json()
    } catch {
      throw Object.assign(new Error('Local password sign-in returned an unreadable response; response details were suppressed.'), { safeToDisplay: true })
    }
  }

  async function assertProfile(session, expectedRole, roleLabel) {
    const response = await request(`/rest/v1/profiles?id=eq.${session.user.id}&select=id,role,full_name`, { token: session.access_token })
    assert(response.ok, `${roleLabel} profile read failed (HTTP ${response.status}).`)
    let profiles
    try {
      profiles = await response.json()
    } catch {
      throw Object.assign(new Error(`${roleLabel} profile read returned an unreadable response; response details were suppressed.`), { safeToDisplay: true })
    }
    const [profile] = profiles
    assert(profile?.id === session.user.id && profile.role === expectedRole, `${roleLabel} profile does not have the expected local role.`)
  }

  async function assertAdminDenied(response, action) {
    assert(!response.ok, `Viewer unexpectedly succeeded at ${action}.`)
    let payload = {}
    try { payload = await response.json() } catch { /* Keep failure output free of backend details. */ }
    assert(/admin/i.test(payload.message ?? payload.msg ?? ''), `Viewer ${action} was rejected without the expected Admin-role guard (HTTP ${response.status}).`)
  }

  const adminSession = await signIn(adminEmail)
  const viewerSession = await signIn(viewerEmail)
  await assertProfile(adminSession, 'admin', 'Admin')
  await assertProfile(viewerSession, 'viewer', 'Viewer')
  console.log('PASS: local Admin and Viewer authenticate and resolve to their expected profiles.')

  const adminOrders = await request('/rest/v1/orders?select=id&limit=1', { token: adminSession.access_token })
  assert(adminOrders.ok, `Admin could not read orders (HTTP ${adminOrders.status}).`)
  const viewerOrders = await request('/rest/v1/orders?select=id&limit=1', { token: viewerSession.access_token })
  assert(viewerOrders.ok, `Viewer could not read orders (HTTP ${viewerOrders.status}).`)
  console.log('PASS: Admin and Viewer can read the Orders API.')

  const viewerPlanInsert = await request('/rest/v1/installment_plans', {
    method: 'POST',
    token: viewerSession.access_token,
    prefer: 'return=minimal',
    body: { name: `Local API QA probe ${randomUUID()}`, total_amount: 1234 },
  })
  assert([401, 403].includes(viewerPlanInsert.status), `Viewer plan insertion must be rejected by RLS (HTTP ${viewerPlanInsert.status}).`)
  console.log('PASS: Viewer installment-plan insertion is denied by local RLS; no row was created.')

  const viewerDelete = await request(`/rest/v1/orders?id=eq.${randomUUID()}`, {
    method: 'DELETE',
    token: viewerSession.access_token,
    prefer: 'return=minimal',
  })
  assert([401, 403].includes(viewerDelete.status), `Authenticated API must deny DELETE for business orders (HTTP ${viewerDelete.status}).`)
  console.log('PASS: Viewer cannot issue an Orders DELETE through PostgREST.')

  const adminOnlyCalls = [
    ['record_installment_payment', { p_plan_id: randomUUID(), p_paid_at: new Date().toISOString().slice(0, 10), p_amount: 1, p_note: 'Local QA authorization probe' }],
    ['soft_delete_order', { p_order_id: randomUUID() }],
    ['close_billing_cycle', { p_cycle_id: randomUUID() }],
    ['reopen_billing_cycle', { p_cycle_id: randomUUID() }],
  ]
  for (const [rpc, body] of adminOnlyCalls) {
    const response = await request(`/rest/v1/rpc/${rpc}`, { method: 'POST', token: viewerSession.access_token, body })
    await assertAdminDenied(response, `calling ${rpc}`)
  }
  console.log('PASS: Viewer is rejected by installment, soft-delete, close, and reopen RPC role guards.')

  const perPlanProbeId = randomUUID()
  const invalidPlanQrRequest = {
    p_plan_id: perPlanProbeId,
    p_qr_image_path: 'invalid-local-qa-path',
  }
  const anonPlanQr = await request('/rest/v1/rpc/update_installment_plan_qr', {
    method: 'POST',
    body: invalidPlanQrRequest,
  })
  assert([401, 403].includes(anonPlanQr.status), `Anonymous per-plan QR update must be rejected (HTTP ${anonPlanQr.status}).`)

  const viewerPlanQr = await request('/rest/v1/rpc/update_installment_plan_qr', {
    method: 'POST',
    token: viewerSession.access_token,
    body: invalidPlanQrRequest,
  })
  await assertAdminDenied(viewerPlanQr, 'calling update_installment_plan_qr')

  const adminPlanQr = await request('/rest/v1/rpc/update_installment_plan_qr', {
    method: 'POST',
    token: adminSession.access_token,
    body: invalidPlanQrRequest,
  })
  assert(!adminPlanQr.ok, `Admin invalid per-plan QR path must fail validation (HTTP ${adminPlanQr.status}).`)
  let adminPlanQrError = {}
  try { adminPlanQrError = await adminPlanQr.json() } catch { /* Keep failure output free of backend details. */ }
  assert(/Installment plan QR image path is invalid/i.test(adminPlanQrError.message ?? adminPlanQrError.msg ?? ''), `Admin invalid per-plan QR path did not reach the expected validation guard (HTTP ${adminPlanQr.status}).`)

  const probePlan = await request(`/rest/v1/installment_plans?id=eq.${perPlanProbeId}&select=id`, { token: adminSession.access_token })
  assert(probePlan.ok, `Admin could not confirm the per-plan QR probe did not create a plan (HTTP ${probePlan.status}).`)
  let probePlans = []
  try { probePlans = await probePlan.json() } catch {
    throw Object.assign(new Error('Per-plan QR probe verification returned an unreadable response; response details were suppressed.'), { safeToDisplay: true })
  }
  assert(Array.isArray(probePlans) && probePlans.length === 0, 'Per-plan QR authorization probe unexpectedly created a plan row.')
  console.log('PASS: Anonymous and Viewer per-plan QR updates are denied; Admin reaches invalid-path validation; no plan row or Storage object was written.')

  const paymentQrProbePath = `/storage/v1/object/payment-qr/${viewerSession.user.id}/local-qa-${randomUUID()}.png`
  const paymentQrProbeImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l5sAAAAASUVORK5CYII=', 'base64')
  for (const [role, token] of [['Anonymous', undefined], ['Viewer', viewerSession.access_token]]) {
    let uploadResponse
    try {
      uploadResponse = await fetch(`${apiUrl}${paymentQrProbePath}`, {
        method: 'POST',
        headers: {
          apikey: publishableKey,
          'content-type': 'image/png',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: paymentQrProbeImage,
      })
    } catch {
      throw Object.assign(new Error(`${role} payment QR Storage authorization probe could not reach local Supabase; request details were suppressed.`), { safeToDisplay: true })
    }
    let uploadError = {}
    try { uploadError = await uploadResponse.json() } catch { /* Keep failure output free of backend details. */ }
    assert(
      !uploadResponse.ok && /row-level security policy/i.test(uploadError.message ?? ''),
      `${role} payment QR Storage upload must be denied by RLS; received HTTP ${uploadResponse.status}.`,
    )
  }
  console.log('PASS: Anonymous and Viewer payment QR uploads are denied by Storage RLS; no probe object was written.')
}

try {
  await runApiSecurityChecks(loadLocalApiConfig(localEnvPath))
} catch (error) {
  const isSafeError = error instanceof LocalApiConfigError || (error && typeof error === 'object' && error.safeToDisplay === true)
  const safeMessage = isSafeError && error instanceof Error
    ? error.message
    : 'Local API security probe failed; unexpected diagnostic details were suppressed.'
  console.error(safeMessage)
  process.exitCode = 1
}


import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, ChevronDown, CircleX, CreditCard, Download, Eye, EyeOff, Info, LogOut, Package, Plus, QrCode, ReceiptText, RotateCcw, Search, Pencil, Trash2, Users, X } from 'lucide-react'
import { formatDate, formatVnd } from './lib/format'
import { billingCycleLabel, billingCycleRange } from './lib/billingCycle'
import { summarizeOrderPaymentsByCycle, type OrderPaymentAllocation } from './lib/orderCycleSummary'
import { orderFilterStatus, sortOrders, type OrderFilterStatus, type OrderSortDirection, type OrderSortKey } from './lib/orderSort'
import { parseVndInput } from './lib/vnd'
import { mapShopeeOrderOcrText } from './lib/shopeeOrderOcr'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { ProfileAvatar } from './ProfileAvatar'
import defaultAvatar from './avatar-default.svg'
import type { InstallmentPlan, Order, OrderItemSnapshot, Payment, PaymentSettings, Profile } from './types'
import { DebtSummaryCard } from './components/v020/DebtSummaryCard'
import { DebtSummaryGrid } from './components/v020/DebtSummaryGrid'
import { QrDialogShell, type QrDialogImageState } from './components/v020/QrDialogShell'
import { BrandLogo } from './components/BrandLogo'
import { decodeQrTransferNote, type QrTransferNoteResult } from './lib/qrTransferNote'
import ocrWorkerAssetUrl from 'tesseract.js/dist/worker.min.js?url'
import ocrCoreAssetUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'

type LocalOcrWorkerHandle = {
  terminate: () => Promise<unknown>
  recognize(image: string): Promise<{ data: { text: string } }>
}

function createOrderIdempotencyKey() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()

  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const pendingAddOrderIdempotencyStorageKey = 'shopeelin.pending-add-order-idempotency.v1'

function readPendingAddOrderIdempotencyKey(): string | null {
  try {
    const key = window.sessionStorage.getItem(pendingAddOrderIdempotencyStorageKey)
    return key && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key) ? key : null
  } catch {
    return null
  }
}

function persistPendingAddOrderIdempotencyKey(key: string): boolean {
  try {
    window.sessionStorage.setItem(pendingAddOrderIdempotencyStorageKey, key)
    return true
  } catch {
    return false
  }
}

function clearPendingAddOrderIdempotencyKey(expectedKey: string) {
  try {
    if (window.sessionStorage.getItem(pendingAddOrderIdempotencyStorageKey) === expectedKey) {
      window.sessionStorage.removeItem(pendingAddOrderIdempotencyStorageKey)
    }
  } catch {
    // A stale marker is safer than deleting an unknown session value.
  }
}

type InstallmentPlanWithQr = InstallmentPlan & { payment_qr_image_path: string | null }
type InstallmentQrLoadState = { status: 'missing' | 'loading' | 'error'; url: '' } | { status: 'ready'; url: string }
type InstallmentQrNoteState = QrTransferNoteResult | { status: 'loading'; note: '' }

async function readQrTransferNoteFromUrl(url: string): Promise<InstallmentQrNoteState> {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) return { status: 'unreadable', note: '' }
    return await decodeQrTransferNote(await response.blob())
  } catch {
    return { status: 'unreadable', note: '' }
  } finally {
    window.clearTimeout(timeoutId)
  }
}

function isValidInstallmentQrSignedUrl(value: string | null | undefined): value is string {
  if (!value) return false
  try {
    const url = new URL(value)
    const signedObjectPrefix = '/storage/v1/object/sign/payment-qr/'
    return (url.protocol === 'https:' || url.protocol === 'http:')
      && url.pathname.startsWith(signedObjectPrefix)
      && url.pathname.length > signedObjectPrefix.length
      && Boolean(url.searchParams.get('token'))
  } catch {
    return false
  }
}

type Tab = 'overview' | 'orders' | 'installments' | 'reports' | 'accounts' | 'payment-settings'

const validTabs: Tab[] = ['overview', 'orders', 'installments', 'reports', 'accounts', 'payment-settings']

function tabFromUrl(url: URL): Tab {
  const value = url.searchParams.get('tab')
  return validTabs.includes(value as Tab) ? value as Tab : 'overview'
}

function urlForTab(tab: Tab) {
  const url = new URL(window.location.href)
  if (tab === 'overview') url.searchParams.delete('tab')
  else url.searchParams.set('tab', tab)
  return `${url.pathname}${url.search}${url.hash}`
}

const payeeName = import.meta.env.VITE_PAYEE_NAME ?? ''
const payeeAccount = import.meta.env.VITE_PAYEE_ACCOUNT ?? ''
const payeeBank = import.meta.env.VITE_PAYEE_BANK ?? 'TPB'

const fallbackPaymentQrUrl = payeeName && payeeAccount
  ? `https://img.vietqr.io/image/${payeeBank}-${payeeAccount}-compact.png?accountName=${encodeURIComponent(payeeName)}`
  : ''
const defaultPaymentNote = 'Sau khi chuyển khoản xong, hãy thông báo cho bé Kịt để xác nhận thanh toán nhé 😘'
const installmentTransferAmount = 1_800_000
function installmentQrOverageWarning(remaining: number) {
  if (remaining <= 0 || remaining >= installmentTransferAmount) return ''
  return `Số tiền QR cố định ${formatVnd(installmentTransferAmount)} cao hơn số còn lại ${formatVnd(remaining)}. Ứng dụng không tự đối soát phần chênh lệch.`
}
function qrTransferNoteLabel(state: InstallmentQrNoteState | undefined) {
  if (!state || state.status === 'loading') return 'Đang đọc nội dung chuyển khoản từ QR…'
  if (state.status === 'unreadable') return 'Không đọc được nội dung chuyển khoản trong QR.'
  if (state.status === 'ambiguous') return 'QR có nhiều nội dung chuyển khoản khác nhau. Hãy chọn ảnh QR khác.'
  if (state.status === 'missing') return 'QR không có nội dung chuyển khoản.'
  return `Nội dung chuyển khoản: ${state.note}`
}
const localSupabaseUrl = (() => {
  if (!import.meta.env.DEV || import.meta.env.VITE_LOCAL_LOGIN_SHORTCUTS !== 'true' || !import.meta.env.VITE_LOCAL_DEV_PASSWORD) return false
  try {
    const url = new URL(import.meta.env.VITE_SUPABASE_URL)
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '54321'
  } catch {
    return false
  }
})()
const localLoginAccounts = localSupabaseUrl
  ? [
      { role: 'Admin', displayName: 'Bé Kịt Thần Kỳ', email: import.meta.env.VITE_LOCAL_ADMIN_EMAIL ?? '' },
      { role: 'Viewer', displayName: 'Tester Quèn', email: import.meta.env.VITE_LOCAL_VIEWER_EMAIL ?? '' },
    ].filter((account) => account.email)
  : []
const now = new Date()
const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
const cycleDisplay = (cycle: { label: string; starts_on: string; ends_on: string }) => `${cycle.label} (${formatDate(cycle.starts_on)} – ${formatDate(cycle.ends_on)})`
function cycleFilterSummary(selection: string[] | null, cycles: { id: string; label: string }[]) {
  if (selection === null || selection.length === 0) return 'Tất Cả'
  if (selection.length === 1) return cycles.find((cycle) => cycle.id === selection[0])?.label ?? '1 mục'
  return `${selection.length} mục`
}
const validShopeeOrderUrl = (value: string | null | undefined) => {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !['shopee.vn', 'www.shopee.vn'].includes(url.hostname) || !/^\/user\/purchase\/order\/\d+\/?$/.test(url.pathname)) return null
    return url.toString()
  } catch {
    return null
  }
}

export default function App() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState(() => new URLSearchParams(window.location.search).get('error_code') === 'otp_expired'
    ? 'Liên kết khôi phục đã hết hạn. Nhắn bé Kịt tạo liên kết mới nhé.'
    : '')
  const [passwordSetup, setPasswordSetup] = useState(() => {
    const searchParams = new URLSearchParams(window.location.search)
    const expiredAuthLink = searchParams.get('error_code') === 'otp_expired'
    return searchParams.get('set-password') === '1' && !expiredAuthLink
  })
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({ singleton: true, note: defaultPaymentNote, qr_image_path: null, installment_qr_image_path: null, updated_at: '', updated_by: null })
  const [paymentQrUrl, setPaymentQrUrl] = useState(fallbackPaymentQrUrl)
  const [installmentQrStates, setInstallmentQrStates] = useState<Record<string, InstallmentQrLoadState>>({})
  const [installmentQrNotes, setInstallmentQrNotes] = useState<Record<string, InstallmentQrNoteState>>({})
  const [plans, setPlans] = useState<InstallmentPlanWithQr[]>([])
  const [tab, setTab] = useState<Tab>(() => tabFromUrl(new URL(window.location.href)))
  const [showPayCard, setShowPayCard] = useState(false)
  const [payingInstallmentPlanId, setPayingInstallmentPlanId] = useState<string | null>(null)
  const [showDisplayName, setShowDisplayName] = useState(false)
  const [cycles, setCycles] = useState<any[]>([])
  const [allocations, setAllocations] = useState<OrderPaymentAllocation[]>([])
  const [ledgerEntries, setLedgerEntries] = useState<any[]>([])
  const [closings, setClosings] = useState<any[]>([])
  const [dataLoadedAt, setDataLoadedAt] = useState<Date | null>(null)
  const [installmentPayments, setInstallmentPayments] = useState<any[]>([])
  const [accounts, setAccounts] = useState<Profile[]>([])

  const client = supabase
  const isAdmin = profile?.role === 'admin'
  const displayTab = !isAdmin && tab === 'reports' ? 'orders' : tab

  const navigateToTab = (nextTab: Tab) => {
    if ((nextTab === 'accounts' || nextTab === 'payment-settings' || nextTab === 'reports') && !isAdmin) return
    setTab(nextTab)
    const nextUrl = urlForTab(nextTab)
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (nextUrl !== currentUrl) window.history.pushState(window.history.state, '', nextUrl)
  }

  useEffect(() => {
    const restoreTabFromUrl = () => {
      const currentUrl = new URL(window.location.href)
      const requestedTab = tabFromUrl(currentUrl)
      const restrictedTab = requestedTab === 'accounts' || requestedTab === 'payment-settings' || requestedTab === 'reports'
      const fallbackTab = requestedTab === 'reports' ? 'orders' : 'overview'
      const nextTab = restrictedTab && !loading && !isAdmin ? fallbackTab : requestedTab
      setTab(nextTab)

      const rawTab = currentUrl.searchParams.get('tab')
      const hasInvalidOrDefaultTab = rawTab !== null && (!validTabs.includes(rawTab as Tab) || nextTab === 'overview')
      if (nextTab !== requestedTab || hasInvalidOrDefaultTab) {
        window.history.replaceState(window.history.state, '', urlForTab(nextTab))
      }
    }

    window.addEventListener('popstate', restoreTabFromUrl)
    restoreTabFromUrl()
    return () => window.removeEventListener('popstate', restoreTabFromUrl)
  }, [isAdmin, loading])

  const outstanding = useMemo(
    () => {
      const activeOrders = orders.filter((order) => order.status !== 'cancelled' && !order.deleted_at)
      // A cancelled order no longer contributes its purchase amount, but retained payment allocations remain credits.
      const nonDeletedOrderIds = new Set(orders.filter((order) => !order.deleted_at).map((order) => order.id))
      const retainedAllocations = allocations.filter((allocation) => nonDeletedOrderIds.has(allocation.order_id))
      return Math.max(0, activeOrders.reduce((total, order) => total + order.amount, 0) - retainedAllocations.reduce((total, allocation) => total + allocation.amount, 0) + ledgerEntries.reduce((total, entry) => total + entry.amount, 0))
    },
    [orders, allocations, ledgerEntries],
  )
  const loadData = async () => {
    if (!client) return
    const { data: sessionData } = await client.auth.getSession()
    const user = sessionData.session?.user
    if (!user) {
      setProfile(null)
      setPaymentSettings({ singleton: true, note: defaultPaymentNote, qr_image_path: null, installment_qr_image_path: null, updated_at: '', updated_by: null })
      setPaymentQrUrl(fallbackPaymentQrUrl)
      setInstallmentQrStates({})
      setInstallmentQrNotes({})
      setLoading(false)
      return
    }

    const profilePromise = client.from('profiles').select('id,email,full_name,role,avatar_path').eq('id', user.id).single()
    const dataPromise = Promise.all([
      client.from('profiles').select('id,email,full_name,role').order('role').order('full_name'),
      client.from('orders').select('id,placed_at,description,notes,shopee_order_url,amount,status,billing_cycle_id,deleted_at,item_snapshot').order('placed_at', { ascending: false }),
      client.from('payments').select('id,paid_at,amount,note').order('paid_at', { ascending: false }),
      client.from('installment_summary').select('id,name,total_amount,total_paid,payment_qr_image_path'),
      client.from('billing_cycles').select('*').order('starts_on', { ascending: false }),
      client.from('installment_payments').select('*').order('paid_at', { ascending: false }),
      client.from('payment_allocations').select('payment_id,order_id,amount'),
      client.from('ledger_entries').select('*'),
      client.from('cycle_closings').select('*'),
      client.from('payment_settings').select('singleton,note,qr_image_path,installment_qr_image_path,updated_at,updated_by').eq('singleton', true).maybeSingle(),
    ])

    const profileResult = await profilePromise
    if (profileResult.error) {
      setMessage('Tài khoản này chưa được cấp quyền. Hãy liên hệ bé Kịt.')
      setProfile(null)
      setLoading(false)
      return
    }

    setProfile(profileResult.data as Profile)
    const [accountResult, orderResult, paymentResult, planResult, cycleResult, installmentPaymentResult, allocationResult, ledgerResult, closingResult, paymentSettingsResult] = await dataPromise
    const loadedPaymentSettings = (paymentSettingsResult.data as PaymentSettings | null) ?? {
      singleton: true,
      note: defaultPaymentNote,
      qr_image_path: null,
      installment_qr_image_path: null,
      updated_at: '',
      updated_by: null,
    }
    setPaymentSettings(loadedPaymentSettings)
    if (loadedPaymentSettings.qr_image_path) {
      const { data: signedQr, error: signedQrError } = await client.storage.from('payment-qr').createSignedUrl(loadedPaymentSettings.qr_image_path, 60 * 60 * 24)
      setPaymentQrUrl(signedQrError ? '' : (signedQr?.signedUrl ?? ''))
    } else {
      setPaymentQrUrl(fallbackPaymentQrUrl)
    }
    const loadedPlans = (planResult.data ?? []) as InstallmentPlanWithQr[]
    const signedPlanQrEntries = await Promise.all(loadedPlans.map(async (plan) => {
      if (!plan.payment_qr_image_path) return { id: plan.id, qrState: { status: 'missing', url: '' } as const, noteState: { status: 'missing', note: '' } as const }
      try {
        const { data: signedQr, error: signedQrError } = await client.storage.from('payment-qr').createSignedUrl(plan.payment_qr_image_path, 60 * 60 * 24)
        const url = signedQrError ? '' : signedQr?.signedUrl
        if (!isValidInstallmentQrSignedUrl(url)) return { id: plan.id, qrState: { status: 'error', url: '' } as const, noteState: { status: 'unreadable', note: '' } as const }
        return { id: plan.id, qrState: { status: 'ready', url } as const, noteUrl: url }
      } catch {
        return { id: plan.id, qrState: { status: 'error', url: '' } as const, noteState: { status: 'unreadable', note: '' } as const }
      }
    }))
    setInstallmentQrStates(Object.fromEntries(signedPlanQrEntries.map(({ id, qrState }) => [id, qrState])))
    setInstallmentQrNotes(Object.fromEntries(signedPlanQrEntries.map(({ id, noteState }) => [id, noteState ?? { status: 'loading', note: '' }])))
    void Promise.all(signedPlanQrEntries.flatMap((entry) => entry.noteUrl
      ? [readQrTransferNoteFromUrl(entry.noteUrl).then((noteState) => {
          setInstallmentQrNotes((current) => ({ ...current, [entry.id]: noteState }))
        })]
      : []))
    setAccounts((accountResult.data ?? []) as Profile[])
    if (!orderResult.error && orderResult.data) setOrders(orderResult.data as Order[])
    setPayments((paymentResult.data ?? []) as Payment[])
    setPlans(loadedPlans)
    if (!cycleResult.error && cycleResult.data) setCycles(cycleResult.data)
    setInstallmentPayments(installmentPaymentResult.data ?? [])
    setAllocations(allocationResult.data ?? [])
    setLedgerEntries(ledgerResult.data ?? [])
    setClosings(closingResult.data ?? [])
    setMessage('')
    setLoading(false)
    setDataLoadedAt(new Date())
  }

  const refreshInstallmentQrUrl = async (planId: string) => {
    if (!client) return ''
    const plan = plans.find((item) => item.id === planId)
    if (!plan?.payment_qr_image_path) {
      setInstallmentQrStates((current) => ({ ...current, [planId]: { status: 'missing', url: '' } }))
      setInstallmentQrNotes((current) => ({ ...current, [planId]: { status: 'missing', note: '' } }))
      return ''
    }
    setInstallmentQrStates((current) => ({ ...current, [planId]: { status: 'loading', url: '' } }))
    setInstallmentQrNotes((current) => ({ ...current, [planId]: { status: 'loading', note: '' } }))
    try {
      const { data, error } = await client.storage.from('payment-qr').createSignedUrl(plan.payment_qr_image_path, 60 * 60 * 24)
      const signedUrl = error ? '' : data?.signedUrl
      const validSignedUrl = isValidInstallmentQrSignedUrl(signedUrl)
      setInstallmentQrStates((current) => ({ ...current, [planId]: validSignedUrl ? { status: 'ready', url: signedUrl } : { status: 'error', url: '' } }))
      setInstallmentQrNotes((current) => ({ ...current, [planId]: validSignedUrl ? { status: 'loading', note: '' } : { status: 'unreadable', note: '' } }))
      if (validSignedUrl) {
        const noteState = await readQrTransferNoteFromUrl(signedUrl)
        setInstallmentQrNotes((current) => ({ ...current, [planId]: noteState }))
      }
      return validSignedUrl ? signedUrl : ''
    } catch {
      setInstallmentQrStates((current) => ({ ...current, [planId]: { status: 'error', url: '' } }))
      setInstallmentQrNotes((current) => ({ ...current, [planId]: { status: 'unreadable', note: '' } }))
      return ''
    }
  }

  useEffect(() => {
    // Older builds persisted this flag after sending an activation email. It must
    // never be used to classify a normal SIGNED_IN event as password setup.
    localStorage.removeItem('shopee-lin-password-setup')
    if (!client) {
      setLoading(false)
      return
    }
    void loadData()
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordSetup(true)
      }
      void loadData()
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const signIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!client) return
    setLoading(true)
    setMessage('')
    const { error } = await client.auth.signInWithPassword({ email, password })
    if (error) {
      setLoading(false)
      setMessage('Email hoặc mật khẩu chưa đúng.')
    }
  }

  const signInAsLocal = async (account: { role: string; displayName: string; email: string }) => {
    if (!client || !localSupabaseUrl || !import.meta.env.VITE_LOCAL_DEV_PASSWORD) return
    setEmail(account.email)
    setPassword('')
    setLoading(true)
    setMessage('')
    const { error } = await client.auth.signInWithPassword({ email: account.email, password: import.meta.env.VITE_LOCAL_DEV_PASSWORD })
    if (error) {
      setLoading(false)
      setMessage(`Đăng nhập ${account.displayName} chưa thành công. Hãy khởi động lại Supabase cục bộ.`)
    }
  }

  const startPasswordSetup = async () => {
    if (!client || !email) return setMessage('Nhập email trước nhé.')
    setMessage('Đang gửi link kích hoạt…')
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}?set-password=1`, shouldCreateUser: true },
    })
    if (error) {
      setMessage(error.message.toLowerCase().includes('rate limit')
        ? 'Đã vượt giới hạn gửi email tạm thời. Hãy thử lại sau.'
        : 'Không gửi được liên kết kích hoạt. Hãy thử lại sau hoặc liên hệ bé Kịt.')
    } else setMessage('Đã gửi liên kết. Mở email trên trình duyệt này để đặt mật khẩu một lần.')
  }

  const startPasswordReset = async () => {
    if (!client || !email) return setMessage('Nhập email trước nhé.')
    setMessage('Đang gửi liên kết đặt lại mật khẩu…')
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
    })
    setMessage(error
      ? error.message.toLowerCase().includes('rate limit')
        ? 'Đã vượt giới hạn gửi email tạm thời. Hãy thử lại sau.'
        : 'Không gửi được liên kết đặt lại mật khẩu. Hãy thử lại sau hoặc liên hệ bé Kịt.'
      : 'Nếu email đã được cấp quyền, liên kết đặt lại mật khẩu sẽ được gửi tới hộp thư.')
  }

  const updatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!client) return
    if (password.length < 8) return setMessage('Mật khẩu cần ít nhất 8 ký tự.')
    const { error } = await client.auth.updateUser({ password })
    if (error) return setMessage('Không thể cập nhật mật khẩu. Hãy thử lại hoặc liên hệ bé Kịt.')
    setPasswordSetup(false)
    setPassword('')
    const currentUrl = new URL(window.location.href)
    currentUrl.searchParams.delete('set-password')
    const cleanPath = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
    window.history.replaceState(window.history.state, '', cleanPath)
    setMessage('Đã đặt mật khẩu. Từ lần sau, đăng nhập bằng email và mật khẩu.')
    await loadData()
  }

  const signOut = async () => {
    await client?.auth.signOut()
    setProfile(null)
    setOrders([])
  }

  if (!isSupabaseConfigured) return <ConfigurationNotice />
  // Do not mount data-dependent panels until the initial profile and app data
  // have both loaded. Several panels initialize local state from these props.
  if (loading) return <LoadingScreen />
  if (passwordSetup) return <PasswordSetup email={email} password={password} message={message} onPasswordChange={setPassword} onSubmit={updatePassword} />
  if (!profile) return <Login email={email} password={password} message={message} localAccounts={localLoginAccounts} onLoginAsLocal={(account) => void signInAsLocal(account)} onEmailChange={setEmail} onPasswordChange={setPassword} onSubmit={signIn} onSetup={startPasswordSetup} onReset={startPasswordReset} />

  return (
    <main className={`app-shell${isAdmin ? '' : ' app-shell-viewer'}`} aria-busy={loading}>
      <aside className={`sidebar${isAdmin ? '' : ' viewer-sidebar'}`}>
        <button className="brand-link" type="button" aria-label="ShopeeLin" onClick={() => navigateToTab('overview')}>
          <BrandLogo size={isAdmin ? 'regular' : 'compact'} />
        </button>
        {isAdmin ? <nav className="tabs" aria-label="Điều hướng">
          <TabButton active={tab === 'overview'} onClick={() => navigateToTab('overview')} icon={<ReceiptText size={18} />} label="Tổng Quan" />
          <TabButton active={tab === 'orders'} onClick={() => navigateToTab('orders')} icon={<Package size={18} />} label="Đơn Hàng" />
          <TabButton active={tab === 'installments'} onClick={() => navigateToTab('installments')} icon={<CreditCard size={18} />} label="Trả Góp" />
          <TabButton active={tab === 'reports'} onClick={() => navigateToTab('reports')} icon={<ReceiptText size={18} />} label="Báo Cáo" />
          <TabButton active={tab === 'accounts'} onClick={() => navigateToTab('accounts')} icon={<Users size={18} />} label="Tài Khoản" />
          <TabButton active={tab === 'payment-settings'} onClick={() => navigateToTab('payment-settings')} icon={<QrCode size={18} />} label="Thanh Toán" />
        </nav> : <>
          <ViewerAccountControl profile={profile} onEdit={() => setShowDisplayName(true)} onSignOut={() => void signOut()} />
          <ViewerNavigation tab={displayTab} onNavigate={navigateToTab} />
        </>}
        {isAdmin && <div className="sidebar-footer">
          <SidebarProfile profile={profile} onEdit={() => setShowDisplayName(true)} onSignOut={() => void signOut()} />
          <span className="app-version">v0.2.0</span>
        </div>}
      </aside>

      <div className="main-area">
        {displayTab === 'overview' && <Overview outstanding={outstanding} plans={plans} installmentQrStates={installmentQrStates} installmentQrNotes={installmentQrNotes} hasPaymentQr={Boolean(paymentQrUrl)} isAdmin={isAdmin} onPay={() => setShowPayCard(true)} onPayInstallment={setPayingInstallmentPlanId} onRetryPlanQr={refreshInstallmentQrUrl} onNavigate={navigateToTab} />}
      {displayTab === 'orders' && <OrdersPanel orders={orders} allocations={allocations} cycles={cycles} isAdmin={isAdmin} onUpdated={async () => { await loadData() }} onCreateConfirmed={(savedOrder, cycle) => {
        setOrders((current) => current.some((item) => item.id === savedOrder.id) ? current.map((item) => item.id === savedOrder.id ? savedOrder : item) : [savedOrder, ...current])
        setCycles((current) => current.some((item) => item.id === cycle.id) ? current.map((item) => item.id === cycle.id ? { ...item, ...cycle } : item) : [cycle, ...current].sort((left, right) => right.starts_on.localeCompare(left.starts_on)))
      }} />}
        {displayTab === 'installments' && <InstallmentsPanel plans={plans} installmentQrStates={installmentQrStates} installmentQrNotes={installmentQrNotes} isAdmin={isAdmin} onRefreshPlanQr={refreshInstallmentQrUrl} onUpdated={loadData} />}
        {isAdmin && tab === 'reports' && <ReportsPanel orders={orders} allocations={allocations} plans={plans} cycles={cycles} outstanding={outstanding} dataLoadedAt={dataLoadedAt} onUpdated={loadData} />}
        {tab === 'accounts' && isAdmin && <AccountsPanel accounts={accounts} />}
        {tab === 'payment-settings' && isAdmin && <PaymentSettingsPanel settings={paymentSettings} currentImageUrl={paymentQrUrl} plans={plans} installmentQrStates={installmentQrStates} installmentQrNotes={installmentQrNotes} onRefreshPlanQr={refreshInstallmentQrUrl} onSaved={loadData} />}
      </div>

      {showPayCard && <PaymentCard imageUrl={paymentQrUrl} note={paymentSettings.note} onClose={() => setShowPayCard(false)} />}
      {payingInstallmentPlanId && <InstallmentQrDialog plan={plans.find((plan) => plan.id === payingInstallmentPlanId) ?? null} imageUrl={installmentQrStates[payingInstallmentPlanId]?.url ?? ''} transferNote={installmentQrNotes[payingInstallmentPlanId]} onRefreshImage={() => refreshInstallmentQrUrl(payingInstallmentPlanId)} onClose={() => setPayingInstallmentPlanId(null)} />}
      {showDisplayName && <DisplayNameDialog profile={profile} onClose={() => setShowDisplayName(false)} onSaved={loadData} />}
      {loading && <LoadingScreen />}
    </main>
  )
}

function SidebarProfile({ profile, onEdit, onSignOut }: { profile: Profile; onEdit: () => void; onSignOut: () => void }) {
  const [avatarUrl, setAvatarUrl] = useState('')

  useEffect(() => {
    let active = true
    setAvatarUrl('')
    if (!supabase || !profile.avatar_path) return () => { active = false }
    void supabase.storage.from('profile-avatars').createSignedUrl(profile.avatar_path, 1800).then(({ data, error }) => {
      if (active && !error) setAvatarUrl(data.signedUrl)
    })
    return () => { active = false }
  }, [profile.avatar_path])

  return <section className="sidebar-profile" aria-label="Hồ Sơ">
    <img className="sidebar-avatar" src={avatarUrl || defaultAvatar} alt={`Ảnh đại diện ${profile.full_name}`} />
    <div className="sidebar-profile-meta">
      <strong className="sidebar-profile-name">{profile.full_name}</strong>
      <span className="sidebar-profile-role">{profile.role === 'admin' ? 'Admin' : 'Viewer'}</span>
    </div>
    <div className="sidebar-profile-actions">
      <button className="sidebar-action sidebar-action-profile" aria-label="Hồ Sơ" onClick={onEdit}><Pencil size={15} />Hồ Sơ</button>
      <button className="sidebar-action" aria-label="Đăng Xuất" onClick={onSignOut}><LogOut size={15} />Đăng Xuất</button>
    </div>
  </section>
}

function ConfigurationNotice() {
  return <main className="centered"><section className="auth-card"><h1>Cần cấu hình Supabase</h1><p>Thêm Project URL và Publishable key vào file <code>.env.local</code> để chạy ứng dụng.</p></section></main>
}

function LoadingScreen() {
  return (
    <main className="loading-screen" role="status" aria-label="Đang tải ShopeeLin">
      <span className="loading-spinner" aria-hidden="true"><img src={`${import.meta.env.BASE_URL}shopeelin-lotus.svg`} alt="" /></span>
      <span className="loading-caption">Đang chuẩn bị ShopeeLin</span>
    </main>
  )
}

type LoginProps = {
  email: string
  password: string
  message: string
  localAccounts: { role: string; displayName: string; email: string }[]
  onLoginAsLocal: (account: { role: string; displayName: string; email: string }) => void
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
  onSetup: () => void
  onReset: () => void
}

function Login({ email, password, message, localAccounts, onLoginAsLocal, onEmailChange, onPasswordChange, onSubmit, onSetup, onReset }: LoginProps) {
  const [showPassword, setShowPassword] = useState(false)

  if (localAccounts.length > 0) {
    return (
      <main className="centered">
        <section className="auth-card">
          <div className="login-brand"><BrandLogo /></div>
          <p className="eyebrow">Dùng Thử</p>
          <h1>Chọn Tài Khoản</h1>
          <p>Chọn một tài khoản để kiểm tra quyền và giao diện.</p>
          <section className="local-login-picker" aria-label="Tài Khoản Dùng Thử">
            <div className="local-login-options">
              {localAccounts.map((account) => (
                <button
                  className="local-login-option"
                  data-testid={`local-login-${account.role === 'Admin' ? 'admin' : 'tester'}`}
                  key={account.email}
                  type="button"
                  onClick={() => onLoginAsLocal(account)}
                >
                  <strong>{account.role}</strong>
                  <span>{account.displayName}</span>
                </button>
              ))}
            </div>
            <p className="local-login-hint">Chỉ kết nối Supabase cục bộ; không đăng nhập vào bản chính thức.</p>
          </section>
          {message && <p className="form-message">{message}</p>}
        </section>
      </main>
    )
  }

  return (
    <main className="centered">
      <section className="auth-card">
        <h1 className="login-brand">
          <BrandLogo />
        </h1>
        <form onSubmit={onSubmit}>
          <div className="auth-field">
            <label htmlFor="login-email">Email</label>
            <input id="login-email" required type="email" autoComplete="username" value={email} onChange={(event) => onEmailChange(event.target.value)} placeholder="email@example.com" />
          </div>
          <div className="auth-field">
            <label htmlFor="login-password">Mật Khẩu</label>
            <div className="auth-password-input">
              <input id="login-password" required type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => onPasswordChange(event.target.value)} />
              <button
                className="password-visibility-toggle"
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
          <button className="primary-button" type="submit">Đăng nhập</button>
        </form>
        <div className="auth-links">
          <button className="text-button" type="button" onClick={onSetup}>Đặt mật khẩu lần đầu</button>
          <button className="text-button" type="button" onClick={onReset}>Quên mật khẩu?</button>
        </div>
        {message && <p className="form-message">{message}</p>}
      </section>
    </main>
  )
}

function PasswordSetup({ email, password, message, onPasswordChange, onSubmit }: { email: string; password: string; message: string; onPasswordChange: (value: string) => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  return <main className="centered"><section className="auth-card"><p className="eyebrow">Thiết Lập Tài Khoản</p><h1>Đặt Mật Khẩu</h1><p>{email ? `Tài khoản ${email}` : 'Tạo mật khẩu để lần sau đăng nhập không cần mở email.'}</p><form onSubmit={onSubmit}><label>Mật Khẩu Mới<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(event) => onPasswordChange(event.target.value)} /></label><button className="primary-button" type="submit">Lưu Mật Khẩu</button></form>{message && <p className="form-message">{message}</p>}</section></main>
}

function AccountsPanel({ accounts }: { accounts: Profile[] }) {
  const [resetting, setResetting] = useState<Profile | null>(null)
  return <section className="content-stack"><div className="page-heading"><div><p className="eyebrow">Admin</p><h2>Quản Lý Tài Khoản</h2></div></div><p className="hint">Tạo liên kết dùng một lần để người dùng đặt mật khẩu mới. Liên kết không gửi email và hết hạn sau 5 phút.</p><section className="list-card">{accounts.length === 0 ? <p className="empty-state">Chưa có tài khoản nào.</p> : accounts.map((account) => <article className="account-row" key={account.id}><div className="order-details"><strong>{account.full_name}</strong><span>{account.email} · {account.role === 'admin' ? 'Admin' : 'Người Xem'}</span></div>{account.role === 'viewer' && <button className="secondary-button" onClick={() => setResetting(account)}>Đặt Lại Mật Khẩu</button>}</article>)}</section>{resetting && <RecoveryLinkDialog account={resetting} onClose={() => setResetting(null)} />}</section>
}

function PaymentSettingsPanel({ settings, currentImageUrl, plans, installmentQrStates, installmentQrNotes, onRefreshPlanQr, onSaved }: { settings: PaymentSettings; currentImageUrl: string; plans: InstallmentPlanWithQr[]; installmentQrStates: Record<string, InstallmentQrLoadState>; installmentQrNotes: Record<string, InstallmentQrNoteState>; onRefreshPlanQr: (planId: string) => Promise<string>; onSaved: () => Promise<void> }) {
  const [note, setNote] = useState(settings.note)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [pendingUploadedPath, setPendingUploadedPath] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showInstallmentQrHelp, setShowInstallmentQrHelp] = useState(false)
  const [installmentQrHelpPlacement, setInstallmentQrHelpPlacement] = useState<'above' | 'below'>('below')
  const installmentQrHelpTriggerRef = useRef<HTMLButtonElement>(null)
  const installmentQrHelpContentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showInstallmentQrHelp) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowInstallmentQrHelp(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [showInstallmentQrHelp])

  useLayoutEffect(() => {
    if (!showInstallmentQrHelp) return

    const updateHelpPlacement = () => {
      const trigger = installmentQrHelpTriggerRef.current
      const content = installmentQrHelpContentRef.current
      if (!trigger || !content) return

      const triggerBounds = trigger.getBoundingClientRect()
      const availableBelow = window.innerHeight - triggerBounds.bottom
      const availableAbove = triggerBounds.top
      const requiredHeight = content.getBoundingClientRect().height + 8
      const placement = requiredHeight <= availableBelow
        ? 'below'
        : requiredHeight <= availableAbove
          ? 'above'
          : availableBelow >= availableAbove ? 'below' : 'above'

      setInstallmentQrHelpPlacement(placement)
    }

    updateHelpPlacement()
    window.addEventListener('resize', updateHelpPlacement)
    window.addEventListener('scroll', updateHelpPlacement, true)
    return () => {
      window.removeEventListener('resize', updateHelpPlacement)
      window.removeEventListener('scroll', updateHelpPlacement, true)
    }
  }, [showInstallmentQrHelp])

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl('')
      return
    }
    const objectUrl = URL.createObjectURL(imageFile)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [imageFile])

  const selectImage = async (file: File | undefined) => {
    setError('')
    setPendingUploadedPath(null)
    if (!file) {
      setImageFile(null)
      return
    }

    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!supportedTypes.includes(file.type)) {
      setImageFile(null)
      setError('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setImageFile(null)
      setError('Ảnh QR không được vượt quá 2 MB.')
      return
    }

    try {
      const image = await createImageBitmap(file)
      const isReadable = image.width >= 128 && image.height >= 128
      image.close()
      if (!isReadable) {
        setImageFile(null)
        setError('Ảnh quá nhỏ để hiển thị rõ. Hãy chọn ảnh có chiều rộng và cao tối thiểu 128 px.')
        return
      }
    } catch {
      setImageFile(null)
      setError('Không đọc được ảnh này. Hãy chọn một tệp ảnh hợp lệ.')
      return
    }

    setImageFile(file)
  }

  const saveSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return setError('Supabase chưa được cấu hình.')
    const cleanNote = note.trim()
    if (!cleanNote || cleanNote.length > 300) return setError('Nhập ghi chú từ 1 đến 300 ký tự.')

    setBusy(true)
    setError('')
    let qrImagePath = pendingUploadedPath ?? settings.qr_image_path

    if (imageFile && !pendingUploadedPath) {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      const userId = sessionData.session?.user.id
      if (sessionError || !userId) {
        setBusy(false)
        return setError('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
      }

      const extensionByType: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
      const imagePath = `${userId}/${crypto.randomUUID()}.${extensionByType[imageFile.type]}`
      const { error: uploadError } = await supabase.storage.from('payment-qr').upload(imagePath, imageFile, {
        cacheControl: '31536000',
        contentType: imageFile.type,
        upsert: false,
      })
      if (uploadError) {
        setBusy(false)
        return setError('Không tải được ảnh QR. Hãy kiểm tra quyền truy cập và thử lại.')
      }
      qrImagePath = imagePath
      setPendingUploadedPath(imagePath)
    }

    const { error: saveError } = await supabase.rpc('update_payment_settings', {
      p_note: cleanNote,
      p_qr_image_path: qrImagePath,
    })
    if (saveError) {
      setBusy(false)
      return setError('Không lưu được thiết lập thanh toán. Hãy thử lại.')
    }

    await onSaved()
    setImageFile(null)
    setPendingUploadedPath(null)
    setBusy(false)
  }

  return <section className="content-stack payment-settings-panel">
    <div className="page-heading"><div><p className="eyebrow">Admin</p><h2>Thiết Lập Thanh Toán</h2></div></div>
    <section className="section-card">
      <form className="form-stack" onSubmit={saveSettings}>
        <label className="payment-image-label">Ảnh QR Thanh Toán<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void selectImage(event.target.files?.[0])} /></label>
        <p className="hint">Ảnh được hiển thị nguyên bản cho Viewer. Hệ thống chỉ kiểm tra định dạng, dung lượng và khả năng đọc tệp; không giải mã hay kiểm tra đích nhận tiền trong QR.</p>
        <p className="hint">QR trả góp được quản lý riêng cho từng khoản ở bên dưới.</p>
        {(previewUrl || currentImageUrl) && <img className="payment-settings-preview" src={previewUrl || currentImageUrl} alt="Xem trước ảnh QR thanh toán" />}
        <label><span className="label-title"><span className="label-copy">Ghi Chú Thanh Toán</span><span className="required-marker" aria-hidden="true">*</span></span><textarea required maxLength={300} rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        {error && <p className="form-message" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Đang Lưu…' : 'Lưu Thay Đổi'}</button>
      </form>
    </section>
    <section className="section-card installment-payment-settings">
      <div className="section-heading"><div><p className="overview-cycle-label">Khoản riêng</p><h2>QR Thanh Toán Trả Góp</h2></div><div className="installment-qr-help">
        <button ref={installmentQrHelpTriggerRef} className="installment-qr-help__trigger" type="button" aria-label="Giải thích về QR trả góp" aria-expanded={showInstallmentQrHelp} aria-controls="installment-qr-help-text" aria-describedby={showInstallmentQrHelp ? 'installment-qr-help-text' : undefined} onClick={() => setShowInstallmentQrHelp((visible) => !visible)}><Info size={18} aria-hidden="true" /></button>
        <div ref={installmentQrHelpContentRef} className="installment-qr-help__content" data-placement={installmentQrHelpPlacement} id="installment-qr-help-text" role="tooltip" hidden={!showInstallmentQrHelp}>Mỗi QR gắn riêng với một khoản trả góp. Ảnh được giữ nguyên; ứng dụng chỉ đọc nội dung chuyển khoản để hiển thị, không xác minh ngân hàng, người nhận, đích nhận tiền hay trạng thái thanh toán.</div>
      </div></div>
      {plans.length === 0 ? <p className="empty-state">Tạo khoản trả góp trước khi thiết lập QR.</p> : <div className="installment-qr-admin-list">{plans.map((plan) => <article className="installment-qr-admin-card" key={plan.id}>
        <div className="installment-qr-admin-heading"><strong>{plan.name}</strong><span>Còn lại {formatVnd(Math.max(0, plan.total_amount - plan.total_paid))}</span></div>
        <InstallmentQrSettings plan={plan} qrState={installmentQrStates[plan.id] ?? { status: plan.payment_qr_image_path ? 'error' : 'missing', url: '' }} transferNote={installmentQrNotes[plan.id]} onRefreshImage={() => onRefreshPlanQr(plan.id)} onSaved={onSaved} />
      </article>)}</div>}
    </section>
  </section>
}

function RecoveryLinkDialog({ account, onClose }: { account: Profile; onClose: () => void }) {
  const [link, setLink] = useState('')
  const [expiresAt, setExpiresAt] = useState(0)
  const [remaining, setRemaining] = useState(300)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const createLink = async () => {
    if (!supabase) return setError('Supabase chưa được cấu hình.')
    setLoading(true)
    setError('')
    setLink('')
    setCopied(false)
    const redirectUrl = `${window.location.origin}${import.meta.env.BASE_URL}`
    const { data, error: invokeError } = await supabase.functions.invoke('admin-reset-password-link', { body: { targetUserId: account.id, redirectUrl } })
    setLoading(false)
    if (invokeError) return setError('Không thể tạo liên kết khôi phục. Hãy thử lại hoặc liên hệ bé Kịt.')
    setLink(data.actionLink as string)
    setExpiresAt(Date.parse(data.expiresAt as string))
  }

  useEffect(() => {
    if (!expiresAt) return
    const update = () => setRemaining(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)))
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setError('Không copy tự động được. Chọn và copy link trong ô bên dưới nhé.')
    }
  }

  return <Dialog title="Đặt Lại Mật Khẩu" onClose={onClose}><div className="form-stack"><p>Tài khoản: <strong>{account.full_name}</strong> · {account.email}</p>{!link && <><p className="hint">Tạo liên kết đặt lại mật khẩu dùng một lần. Liên kết không gửi email; hãy gửi riêng cho người dùng.</p><button className="primary-button" type="button" disabled={loading} onClick={() => void createLink()}>{loading ? 'Đang tạo liên kết…' : 'Tạo Liên Kết'}</button></>}{error && <p className="form-message">{error}</p>}{link && <><label>Liên Kết Khôi Phục<input readOnly value={link} onFocus={(event) => event.currentTarget.select()} /></label><div className="recovery-link-actions"><span className={remaining === 0 ? 'expired' : 'hint'}>{remaining === 0 ? 'Liên kết đã hết hạn' : `Hết hạn sau ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}</span><button className="primary-button compact" type="button" disabled={remaining === 0} onClick={() => void copyLink()}>{copied ? 'Đã Sao Chép' : 'Sao Chép Liên Kết'}</button></div><p className="hint">Gửi liên kết riêng cho người dùng. Liên kết chỉ dùng một lần; khi mở, người dùng sẽ đặt mật khẩu mới. Đóng cửa sổ sẽ xóa liên kết khỏi ứng dụng.</p></>}</div></Dialog>
}

function DisplayNameDialog({ profile, onClose, onSaved }: { profile: Profile; onClose: () => void; onSaved: () => Promise<void> }) {
  const [displayName, setDisplayName] = useState(profile.full_name)
  const [avatarPath, setAvatarPath] = useState(profile.avatar_path ?? null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setSaving(true)
    const { error: updateError } = await supabase.rpc('update_my_profile', { p_display_name: displayName.trim(), p_avatar_path: avatarPath })
    setSaving(false)
    if (updateError) return setError('Không thể lưu hồ sơ. Hãy kiểm tra thông tin rồi thử lại.')
    await onSaved()
    onClose()
  }
  return <Dialog title="Hồ Sơ" onClose={onClose}><form className="form-stack" onSubmit={save}><ProfileAvatar userId={profile.id} avatarPath={avatarPath} displayName={displayName} onPathChange={setAvatarPath} /><label><span className="label-title"><span className="label-copy">Tên Hiển Thị</span><span className="required-marker" aria-hidden="true">*</span></span><input required aria-required="true" maxLength={50} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label><label>Email<input className="readonly-input" type="email" readOnly aria-readonly="true" value={profile.email} /></label>{error && <p className="form-message">{error}</p>}<button className="primary-button" type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu Thay Đổi'}</button></form></Dialog>
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return <button type="button" className={`tab ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClick}>{icon}<span>{label}</span></button>
}

function ViewerAccountControl({ profile, onEdit, onSignOut }: { profile: Profile; onEdit: () => void; onSignOut: () => void }) {
  return <details className="viewer-account-control">
    <summary><img src={defaultAvatar} alt="" /><span><strong>{profile.full_name}</strong><small>Viewer</small></span><ChevronDown size={16} aria-hidden="true" /></summary>
    <div className="viewer-account-actions">
      <button type="button" className="sidebar-action" onClick={onEdit}><Pencil size={15} aria-hidden="true" />Hồ Sơ</button>
      <button type="button" className="sidebar-action" onClick={onSignOut}><LogOut size={15} aria-hidden="true" />Đăng Xuất</button>
    </div>
  </details>
}

function ViewerNavigation({ tab, onNavigate }: { tab: Tab; onNavigate: (tab: Tab) => void }) {
  return <nav className="tabs viewer-tabs" aria-label="Điều hướng chính">
    <TabButton active={tab === 'overview'} onClick={() => onNavigate('overview')} icon={<ReceiptText size={18} />} label="Tổng Quan" />
    <TabButton active={tab === 'orders'} onClick={() => onNavigate('orders')} icon={<Package size={18} />} label="Đơn Hàng" />
    <TabButton active={tab === 'installments'} onClick={() => onNavigate('installments')} icon={<CreditCard size={18} />} label="Trả Góp" />
  </nav>
}

function Overview({ outstanding, plans, installmentQrStates, installmentQrNotes, hasPaymentQr, isAdmin, onPay, onPayInstallment, onRetryPlanQr, onNavigate }: { outstanding: number; plans: InstallmentPlanWithQr[]; installmentQrStates: Record<string, InstallmentQrLoadState>; installmentQrNotes: Record<string, InstallmentQrNoteState>; hasPaymentQr: boolean; isAdmin: boolean; onPay: () => void; onPayInstallment: (planId: string) => void; onRetryPlanQr: (planId: string) => Promise<string>; onNavigate: (tab: Tab) => void }) {
  const installmentRemaining = isAdmin ? plans.reduce((total, plan) => total + plan.total_amount - plan.total_paid, 0) : 0
  const currentCycleLabel = billingCycleLabel(today)
  const currentCycle = { label: currentCycleLabel, ...billingCycleRange(currentCycleLabel) }
  if (!isAdmin) {
    return <section className="content-stack viewer-overview">
      <DebtSummaryGrid>
        <DebtSummaryCard
          title="Dư nợ Shopee"
          amountLabel={formatVnd(outstanding)}
          supportingText={outstanding > 0 ? 'Sau các khoản thanh toán và điều chỉnh đã ghi nhận.' : 'Hiện không còn dư nợ Shopee.'}
          icon={<Package size={19} />}
          actionLabel="Thanh Toán"
          actionDisabled={outstanding <= 0 || !hasPaymentQr}
          actionDisabledReason={!hasPaymentQr ? 'Chưa có ảnh QR thanh toán.' : 'Hiện không có dư nợ cần thanh toán.'}
          variant="featured"
          onAction={onPay}
        />
        {plans.filter((plan) => plan.total_amount > plan.total_paid).map((plan) => {
          const remaining = Math.max(0, plan.total_amount - plan.total_paid)
          const qrState = installmentQrStates[plan.id] ?? { status: plan.payment_qr_image_path ? 'error' : 'missing', url: '' }
          const imageUrl = qrState.url
          const overageWarning = installmentQrOverageWarning(remaining)
          const transferNoteLabel = plan.payment_qr_image_path ? qrTransferNoteLabel(installmentQrNotes[plan.id]) : ''
          const supportingText = remaining === 0
            ? 'Đã góp đủ.'
            : qrState.status === 'error'
              ? 'QR đã được thiết lập nhưng hiện chưa tải được. Hãy thử mở lại để tải ảnh.'
              : qrState.status === 'loading'
                ? 'Đang tải ảnh QR…'
                : imageUrl
              ? `Số tiền theo QR cố định: ${formatVnd(installmentTransferAmount)}.`
              : 'Admin chưa thiết lập QR cho khoản này.'
          return <DebtSummaryCard
            key={plan.id}
            title={`Còn trả góp · ${plan.name}`}
            amountLabel={formatVnd(remaining)}
            supportingText={[supportingText, transferNoteLabel, overageWarning].filter(Boolean).join(' ')}
            icon={<CreditCard size={19} />}
            progress={plan.total_amount > 0 ? {
              value: Math.round((plan.total_paid / plan.total_amount) * 100),
              label: 'Đã góp',
              detail: `${formatVnd(plan.total_paid)} / ${formatVnd(plan.total_amount)}`,
            } : undefined}
            actionLabel={remaining > 0 && plan.payment_qr_image_path ? (qrState.status === 'error' ? 'Thử tải lại QR' : 'Thanh Toán') : undefined}
            actionDisabled={remaining === 0 || !plan.payment_qr_image_path || qrState.status === 'loading'}
            variant="installment"
            onAction={() => {
              if (qrState.status === 'error') {
                void onRetryPlanQr(plan.id).finally(() => onPayInstallment(plan.id))
                return
              }
              onPayInstallment(plan.id)
            }}
          />
        })}
      </DebtSummaryGrid>
      {plans.every((plan) => plan.total_amount <= plan.total_paid) && <section className="viewer-empty-installments"><p>{plans.length === 0 ? 'Chưa có khoản trả góp nào.' : 'Không còn khoản trả góp cần thanh toán.'}</p><button className="secondary-button" type="button" onClick={() => onNavigate('installments')}>Xem Trả Góp</button></section>}
      <section className="section-card viewer-details-card">
        <div className="section-heading"><div><p className="overview-cycle-label">Kỳ Hiện Tại</p><h2>{cycleDisplay(currentCycle)}</h2></div></div>
      </section>
    </section>
  }
  return <section className="content-stack">
    <section className="balance-card"><p>Dư nợ Shopee hiện tại</p><strong>{formatVnd(outstanding)}</strong><span>Cập nhật từ các đơn chưa thanh toán</span>{!isAdmin && <button className="light-button" onClick={onPay}><QrCode size={18} />Thanh toán</button>}</section>
    <section className="metric-grid metric-grid-single"><article className="metric"><span>Còn trả góp</span><strong>{formatVnd(installmentRemaining)}</strong></article></section>
    <section className="section-card"><div className="section-heading"><div><p className="overview-cycle-label">Kỳ Hiện Tại</p><h2>{cycleDisplay(currentCycle)}</h2></div></div><p>{isAdmin ? 'Thêm đơn hàng hoặc ghi nhận khoản Bé Lin đã trả ở tab Đơn hàng.' : 'Theo dõi các đơn chưa trả và dùng QR khi cần thanh toán.'}</p></section>
  </section>
}

function OrderSortIcon({ active, direction }: { active: boolean; direction: OrderSortDirection }) {
  if (!active) return <ArrowUpDown size={14} aria-hidden="true" />
  return direction === 'asc' ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />
}

function OrderSortHeader({ field, label, active, direction, onSort, className = '' }: { field: OrderSortKey; label: string; active: boolean; direction: OrderSortDirection; onSort: (field: OrderSortKey) => void; className?: string }) {
  const ariaSort = !active ? 'none' : direction === 'asc' ? 'ascending' : 'descending'
  const directionLabel = direction === 'asc' ? 'Tăng Dần' : 'Giảm Dần'
  const buttonLabel = active ? `Sắp Xếp Theo ${label}, ${directionLabel}` : `Sắp Xếp Theo ${label}`

  return <th className={`orders-sort-heading ${className}`} aria-sort={ariaSort}>
    <button type="button" className="orders-sort-button" aria-label={buttonLabel} onClick={() => onSort(field)}>
      {label}<OrderSortIcon active={active} direction={direction} />
    </button>
  </th>
}

function orderDescriptionLines(description: string) {
  const blocks = description.split(/\n\s*\n+/).map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (blocks.length > 1) return blocks

  const flat = description.replace(/\s+/g, ' ').trim()
  const quantityMarkers = [...flat.matchAll(/\bx\d+(?=\s+\S)/gi)]
  if (quantityMarkers.length < 1) return [flat]
  const chunks: string[] = []
  let start = 0
  for (const marker of quantityMarkers) {
    const end = (marker.index ?? 0) + marker[0].length
    chunks.push(flat.slice(start, end).trim())
    start = end
    while (/\s/.test(flat[start] ?? '')) start += 1
  }
  chunks.push(flat.slice(start).trim())
  const reliable = chunks.length > 1 && chunks.every((chunk) => /Phân loại hàng:/i.test(chunk) && /\bx\d+$/i.test(chunk))
  return reliable ? chunks : [flat]
}

const shopeeProductImageHost = 'down-vn.img.susercontent.com'

function safeShopeeProductImageUrl(value?: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname !== shopeeProductImageHost || url.port || url.username || url.password || url.search || url.hash) return null
    return url.href
  } catch {
    return null
  }
}

function showOrderItemImageFallback(event: React.SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.hidden = true
  const placeholder = event.currentTarget.nextElementSibling as HTMLElement | null
  if (placeholder) placeholder.hidden = false
}

function OrderItemThumbnail({ name, imageUrl }: { name: string; imageUrl?: string | null }) {
  const safeUrl = safeShopeeProductImageUrl(imageUrl)

  return <span className="order-item-thumbnail">
    {safeUrl && <img src={safeUrl} alt={`Ảnh sản phẩm: ${name}`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={showOrderItemImageFallback} />}
    <span className="order-item-thumbnail-placeholder" aria-hidden="true" hidden={Boolean(safeUrl)} />
  </span>
}

function OrderItemSnapshotList({ items }: { items: OrderItemSnapshot['items'] }) {
  return <ul className="order-item-snapshot-lines" aria-label="Chi tiết sản phẩm">
    {items.map((item, index) => <li key={`${index}-${item.name}`}>
      <OrderItemThumbnail name={item.name} imageUrl={'image_url' in item ? item.image_url : undefined} />
      <span className="order-item-snapshot-copy">
        <strong>{item.name}</strong>
        {item.variant && <span>{item.variant}</span>}
        <span>× {item.quantity}</span>
      </span>
    </li>)}
  </ul>
}

function shortenOrderDescription(description: string, maxLength = 88) {
  const text = description.replace(/\s+/g, ' ').trim()
  const characters = Array.from(text)
  return characters.length > maxLength ? `${characters.slice(0, maxLength - 1).join('').trimEnd()}…` : text
}

function positionOrdersFilterMenu(filter: HTMLDetailsElement) {
  const menu = filter.querySelector<HTMLElement>('.filter-select-menu')
  if (!menu) return
  if (!filter.open || !window.matchMedia('(max-width: 600px)').matches) {
    menu.removeAttribute('style')
    return
  }

  const orderToolsBounds = filter.closest<HTMLElement>('.order-tools')?.getBoundingClientRect()
  if (!orderToolsBounds) return
  const viewportMargin = 12
  const menuWidth = Math.min(340, window.innerWidth - viewportMargin * 2)
  const menuLeft = Math.max(viewportMargin, (window.innerWidth - menuWidth) / 2)
  const preferredHeight = Math.min(360, window.innerHeight * 0.5, menu.scrollHeight)
  const belowTop = Math.ceil(orderToolsBounds.bottom + 8)
  const belowHeight = Math.max(0, window.innerHeight - belowTop - viewportMargin)
  const aboveHeight = Math.max(0, orderToolsBounds.top - 8 - viewportMargin)
  const placeAbove = belowHeight < Math.min(preferredHeight, 160) && aboveHeight > belowHeight
  const availableHeight = placeAbove ? aboveHeight : belowHeight
  const menuTop = placeAbove
    ? Math.max(viewportMargin, Math.floor(orderToolsBounds.top - Math.min(preferredHeight, availableHeight) - 8))
    : belowTop
  const menuMaxHeight = Math.max(120, Math.min(preferredHeight || 360, availableHeight || window.innerHeight - viewportMargin * 2))

  menu.style.position = 'fixed'
  menu.style.top = `${menuTop}px`
  menu.style.right = 'auto'
  menu.style.bottom = 'auto'
  menu.style.left = `${menuLeft}px`
  menu.style.width = `${menuWidth}px`
  menu.style.maxHeight = `${menuMaxHeight}px`
  menu.style.transformOrigin = 'top left'
}

function OrdersPanel({ orders, allocations, cycles, isAdmin, onUpdated, onCreateConfirmed }: { orders: Order[]; allocations: OrderPaymentAllocation[]; cycles: { id: string; label: string; starts_on: string; ends_on: string; status?: 'open' | 'closed' }[]; isAdmin: boolean; onUpdated: () => Promise<void>; onCreateConfirmed: (order: Order, cycle: { id: string; label: string; starts_on: string; ends_on: string; status: 'open' }) => void }) {
  const filterControlsRef = useRef<HTMLDivElement>(null)
  const searchFormRef = useRef<HTMLFormElement>(null)
  const [pendingOrderAction, setPendingOrderAction] = useState<{ type: 'delete' | 'restore' | 'cancel'; order: Order } | null>(null)
  const [notice, setNotice] = useState('')
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const [recentlyCreatedOrderId, setRecentlyCreatedOrderId] = useState<string | null>(null)
  const [cancelError, setCancelError] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [editing, setEditing] = useState<Order | null>(null)
  const [showPaymentConfirm, setShowPaymentConfirm] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [searchSuggestionsOpen, setSearchSuggestionsOpen] = useState(false)
  const [activeSearchSuggestion, setActiveSearchSuggestion] = useState(-1)
  const [cycleSearch, setCycleSearch] = useState('')
  // loadData sorts cycles newest-first, so a newly opened Orders tab starts on the latest cycle.
  const defaultCycleSelection = cycles[0] ? [cycles[0].id] : []
  const [pendingCycles, setPendingCycles] = useState<string[] | null>(() => [...defaultCycleSelection])
  const [pendingStatuses, setPendingStatuses] = useState<OrderFilterStatus[] | null>([])
  const [appliedCycles, setAppliedCycles] = useState<string[] | null>(() => [...defaultCycleSelection])
  const [appliedStatuses, setAppliedStatuses] = useState<OrderFilterStatus[] | null>(null)
  const [sortKey, setSortKey] = useState<OrderSortKey | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  useEffect(() => {
    if (!recentlyCreatedOrderId) return
    const row = document.getElementById('recently-created-order')
    if (!row) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    row.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center', inline: 'nearest' })
    const timer = window.setTimeout(() => setRecentlyCreatedOrderId(null), 5000)
    return () => window.clearTimeout(timer)
  }, [orders, recentlyCreatedOrderId])
  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const controls = filterControlsRef.current
      if (controls && !controls.contains(event.target as Node)) controls.querySelectorAll('details[open]').forEach((item) => item.removeAttribute('open'))
      if (!searchFormRef.current?.contains(event.target as Node)) {
        setSearchSuggestionsOpen(false)
        setActiveSearchSuggestion(-1)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const openFilter = filterControlsRef.current?.querySelector('details[open]')
      if (!openFilter) return
      openFilter.removeAttribute('open')
      openFilter.querySelector('summary')?.focus()
    }
    const repositionOpenFilter = () => {
      const openFilter = filterControlsRef.current?.querySelector<HTMLDetailsElement>('details[open]')
      if (openFilter) positionOrdersFilterMenu(openFilter)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', repositionOpenFilter)
    document.addEventListener('scroll', repositionOpenFilter, true)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', repositionOpenFilter)
      document.removeEventListener('scroll', repositionOpenFilter, true)
    }
  }, [])
  const remainingFor = (order: Order) => order.amount - allocations.filter((allocation) => allocation.order_id === order.id).reduce((sum, allocation) => sum + allocation.amount, 0)
  const allocatedFor = (order: Order) => allocations.filter((allocation) => allocation.order_id === order.id).reduce((sum, allocation) => sum + allocation.amount, 0)
  const statusFor = orderFilterStatus
  const cycleIsClosed = (order: Order) => cycles.some((cycle) => cycle.id === order.billing_cycle_id && cycle.status === 'closed')
  const unpaid = orders.filter((order) => statusFor(order) === 'unpaid' && !cycleIsClosed(order))
  const selectedOrders = unpaid.filter((order) => selected.includes(order.id))
  const selectedAmount = selectedOrders.reduce((total, order) => total + remainingFor(order), 0)
  const cycleLabels = new Map(cycles.map((cycle) => [cycle.id, cycle.label]))
  const statusLabels: Record<OrderFilterStatus, string> = { unpaid: 'Chưa Thanh Toán', paid: 'Đã Thanh Toán', cancelled: 'Đã Hủy', deleted: 'Đã Xóa' }
  const statuses = new Set<OrderFilterStatus>(orders.map(statusFor))
  if (isAdmin) statuses.add('deleted')
  const availableStatuses = Object.keys(statusLabels).filter((value) => statuses.has(value as OrderFilterStatus)) as OrderFilterStatus[]
  const matchingCycles = cycles.filter((cycle) => cycle.label.toLocaleLowerCase('vi').includes(cycleSearch.trim().toLocaleLowerCase('vi')))
  const filteredOrders = orders.filter((order) => {
    const matchesSearch = !appliedSearch || order.description.toLocaleLowerCase('vi').includes(appliedSearch.toLocaleLowerCase('vi'))
    const matchesCycle = !appliedCycles?.length || appliedCycles.includes(order.billing_cycle_id ?? '')
    const matchesStatus = !appliedStatuses?.length || appliedStatuses.includes(statusFor(order))
    return matchesSearch && matchesCycle && matchesStatus
  })
  const cyclePaymentSummary = useMemo(
    () => summarizeOrderPaymentsByCycle(orders, allocations, appliedCycles),
    [orders, allocations, appliedCycles],
  )
  const selectedAppliedCycle = appliedCycles?.length === 1
    ? cycles.find((cycle) => cycle.id === appliedCycles[0])
    : undefined
  const appliedCycleContext = !appliedCycles?.length
    ? 'Tất cả kỳ'
    : selectedAppliedCycle
      ? cycleDisplay(selectedAppliedCycle)
      : `${appliedCycles.length} kỳ đã chọn`
  const cycleStartById = new Map(cycles.map((cycle) => [cycle.id, cycle.starts_on]))
  const sortedOrders = sortOrders(filteredOrders, sortKey, sortDirection, cycleStartById)
  const searchSuggestions = useMemo(() => {
    const query = searchInput.trim().toLocaleLowerCase('vi')
    if (!query) return []
    const seen = new Set<string>()
    return orders.filter((order) => order.description.toLocaleLowerCase('vi').includes(query)).filter((order) => {
      const key = order.description.trim().toLocaleLowerCase('vi')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }).slice(0, 6)
  }, [orders, searchInput])

  const toggleOrder = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const toggleFilterValue = <T extends string>(selection: T[] | null, value: T, allValues: T[], update: (next: T[] | null) => void) => {
    const selected = selection ?? [...allValues]
    const next = selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]
    update(next.length === allValues.length ? null : next)
  }
  const allSelected = <T extends string>(selection: T[] | null, allValues: T[]) => selection === null || (allValues.length > 0 && selection.length === allValues.length)
  const toggleSort = (key: OrderSortKey) => {
    if (sortKey === key) setSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDirection('asc') }
  }
  const chooseMobileSort = (value: string) => {
    const nextKey = value as OrderSortKey | ''
    setSortKey(nextKey || null)
    if (nextKey) setSortDirection('asc')
  }
  const applyFilters = () => {
    const nextCycles = pendingCycles === null || pendingCycles.length === 0 ? null : pendingCycles
    const nextStatuses = pendingStatuses === null || pendingStatuses.length === 0 ? null : pendingStatuses
    setAppliedCycles(nextCycles)
    setAppliedStatuses(nextStatuses)
    setCycleSearch('')
    filterControlsRef.current?.querySelectorAll('details[open]').forEach((item) => item.removeAttribute('open'))
  }
  const selectSearchSuggestion = (order: Order) => {
    setSearchInput(order.description)
    setAppliedSearch(order.description.trim())
    setSearchSuggestionsOpen(false)
    setActiveSearchSuggestion(-1)
  }
  const handleCreatedOrder = async (savedOrder: Order, cycle: { id: string; label: string; starts_on: string; ends_on: string; status: 'open' }) => {
    const confirmedOrder = { ...savedOrder, billing_cycle_id: savedOrder.billing_cycle_id ?? cycle.id }
    onCreateConfirmed(confirmedOrder, cycle)
    setSearchInput('')
    setAppliedSearch('')
    setSearchSuggestionsOpen(false)
    setActiveSearchSuggestion(-1)
    setPendingCycles([confirmedOrder.billing_cycle_id])
    setAppliedCycles([confirmedOrder.billing_cycle_id])
    setPendingStatuses(null)
    setAppliedStatuses(null)
    setRecentlyCreatedOrderId(confirmedOrder.id)
    setShowNew(false)
    try {
      await onUpdated()
    } catch {
      // The confirmed insert row is already upserted; a list refresh failure must not invite a duplicate retry.
    }
    setToast({ message: 'Vừa thêm 1 đơn hàng mới', tone: 'success' })
  }
  const handleDuplicateOrder = async (existingOrder: Pick<Order, 'id' | 'placed_at' | 'description' | 'billing_cycle_id'>) => {
    setSearchInput(existingOrder.description)
    setAppliedSearch(existingOrder.description)
    setSearchSuggestionsOpen(false)
    setActiveSearchSuggestion(-1)
    const cycleSelection = existingOrder.billing_cycle_id ? [existingOrder.billing_cycle_id] : null
    setPendingCycles(cycleSelection)
    setAppliedCycles(cycleSelection)
    setPendingStatuses(null)
    setAppliedStatuses(null)
    setRecentlyCreatedOrderId(existingOrder.id)
    setShowNew(false)
    try {
      await onUpdated()
    } catch {
      // Duplicate detection is confirmed; a refresh failure must not invite another insert attempt.
    }
    setToast({ message: `Đơn hàng “${existingOrder.description}” ngày ${formatDate(existingOrder.placed_at)} đã tồn tại. Đã chuyển đến đơn hàng hiện có.`, tone: 'success' })
  }
  const showCreateFailureToast = (message = 'Thêm đơn hàng không thành công, vui lòng thử lại.') => {
    setShowNew(false)
    setToast({ message, tone: 'error' })
  }
  const markPaid = async () => {
    if (!supabase || selectedOrders.length === 0) return
    setBusy(true)
    const { error } = await supabase.rpc('record_order_payment', { p_order_ids: selectedOrders.map((order) => order.id), p_amount: selectedAmount, p_paid_at: today, p_note: 'Admin xác nhận thanh toán' })
    if (error) setNotice('Không thể ghi nhận thanh toán. Hãy kiểm tra trạng thái các đơn rồi thử lại.')
    else { setSelected([]); setShowPaymentConfirm(false) }
    setBusy(false)
    await onUpdated()
  }
  const softDeleteOrder = async (order: Order) => {
    setPendingOrderAction({ type: 'delete', order })
  }
  const confirmSoftDelete = async () => {
    const order = pendingOrderAction?.order
    if (!supabase || !order) return
    setBusy(true)
    const { error } = await supabase.rpc('soft_delete_order', { p_order_id: order.id })
    setPendingOrderAction(null)
    setBusy(false)
    if (error) setNotice('Không thể đánh dấu đơn đã xóa. Hãy kiểm tra trạng thái đơn và kỳ sổ rồi thử lại.')
    else { setSelected((current) => current.filter((id) => id !== order.id)); await onUpdated() }
  }
  const restoreOrder = async (order: Order) => {
    setPendingOrderAction({ type: 'restore', order })
  }
  const confirmRestore = async () => {
    const order = pendingOrderAction?.order
    if (!supabase || !order) return
    setBusy(true)
    const { error } = await supabase.rpc('restore_deleted_order', { p_order_id: order.id })
    setPendingOrderAction(null)
    setBusy(false)
    if (error) setNotice('Không thể khôi phục đơn. Hãy kiểm tra trạng thái kỳ sổ rồi thử lại.'); else await onUpdated()
  }
  const cancelOrder = async (order: Order) => {
    setCancelError('')
    setPendingOrderAction({ type: 'cancel', order })
  }
  const confirmCancel = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const order = pendingOrderAction?.order
    if (!supabase || !order || pendingOrderAction?.type !== 'cancel') return
    const allocated = allocatedFor(order)
    const form = new FormData(event.currentTarget)
    const refundValue = allocated > 0 ? parseVndInput(String(form.get('refund') ?? '')) : 0
    if (refundValue === null || refundValue < 0 || refundValue > allocated) return setCancelError('Số tiền hoàn phải là số nguyên không âm và không vượt quá tiền đã phân bổ.')
    setBusy(true)
    const { error } = await supabase.rpc('cancel_order', { p_order_id: order.id, p_refund_amount: refundValue, p_note: `Hoàn tiền đơn ${order.description}` })
    setBusy(false)
    if (error) setCancelError('Không thể ghi nhận hủy hoặc hoàn tiền. Hãy kiểm tra lại trạng thái đơn và số tiền hoàn.')
    else { setPendingOrderAction(null); await onUpdated() }
  }

  return <section className="content-stack">
    <div className="page-heading orders-page-heading"><div><h2>Đơn Hàng</h2></div></div>
    <section className="order-tools">
      <form className="order-search" role="search" ref={searchFormRef} onSubmit={(event) => { event.preventDefault(); setAppliedSearch(searchInput.trim()); setSearchSuggestionsOpen(false); setActiveSearchSuggestion(-1) }}>
        <input aria-label="Tìm Kiếm Đơn Hàng" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={searchSuggestionsOpen && searchSuggestions.length > 0} aria-controls={searchSuggestionsOpen && searchSuggestions.length > 0 ? 'order-search-suggestions' : undefined} aria-activedescendant={activeSearchSuggestion >= 0 ? `order-search-suggestion-${activeSearchSuggestion}` : undefined} placeholder="Tìm Kiếm Đơn Hàng" value={searchInput} onFocus={() => { if (searchSuggestions.length) setSearchSuggestionsOpen(true) }} onChange={(event) => { setSearchInput(event.target.value); setSearchSuggestionsOpen(true); setActiveSearchSuggestion(-1) }} onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && searchSuggestions.length) { event.preventDefault(); setSearchSuggestionsOpen(true); setActiveSearchSuggestion((index) => Math.min(index + 1, searchSuggestions.length - 1)) }
          else if (event.key === 'ArrowUp' && searchSuggestions.length) { event.preventDefault(); setSearchSuggestionsOpen(true); setActiveSearchSuggestion((index) => Math.max(index - 1, 0)) }
          else if (event.key === 'Enter' && searchSuggestionsOpen && activeSearchSuggestion >= 0) { event.preventDefault(); selectSearchSuggestion(searchSuggestions[activeSearchSuggestion]) }
          else if (event.key === 'Escape') { setSearchSuggestionsOpen(false); setActiveSearchSuggestion(-1) }
        }} />
        {searchSuggestionsOpen && searchSuggestions.length > 0 && <div className="order-search-suggestions" id="order-search-suggestions" role="listbox" aria-label="Gợi Ý Đơn Hàng">{searchSuggestions.map((order, index) => <button className="order-search-suggestion" id={`order-search-suggestion-${index}`} type="button" role="option" aria-selected={activeSearchSuggestion === index} aria-label={order.description} key={order.id} onMouseDown={(event) => event.preventDefault()} onClick={() => selectSearchSuggestion(order)}>{shortenOrderDescription(order.description)}</button>)}</div>}
        {searchInput && <button className="icon-button search-clear" type="button" aria-label="Xóa Tìm Kiếm" title="Xóa Tìm Kiếm" onClick={() => { setSearchInput(''); setAppliedSearch(''); setSearchSuggestionsOpen(false); setActiveSearchSuggestion(-1) }}><X size={18} /></button>}
        <button className="icon-button search-submit" type="submit" aria-label="Tìm Kiếm" title="Tìm Kiếm"><Search size={19} /></button>
      </form>
      <div className="order-filter-controls" ref={filterControlsRef} aria-label="Bộ Lọc Đơn Hàng">
          <details className="filter-select cycle-filter-select" name="orders-filter-select" onToggle={(event) => positionOrdersFilterMenu(event.currentTarget)}>
            <summary aria-label={`Kỳ: ${cycleFilterSummary(pendingCycles, cycles)}`}><span className="filter-summary-label">Kỳ · {cycleFilterSummary(pendingCycles, cycles)}</span><ChevronDown size={15} aria-hidden="true" /></summary>
            <div className="filter-select-menu"><fieldset className="cycle-filter-fieldset"><legend>Kỳ Sổ</legend><input className="cycle-filter-search" type="search" aria-label="Tìm Kỳ Sổ" placeholder="Tìm Kỳ Sổ (ví dụ: 11.2026)" value={cycleSearch} onChange={(event) => setCycleSearch(event.target.value)} /><label className="filter-option cycle-filter-option filter-select-all"><input type="checkbox" aria-label="Chọn Tất Cả Kỳ" checked={allSelected(pendingCycles, cycles.map((cycle) => cycle.id))} onChange={(event) => setPendingCycles(event.target.checked ? null : [])} /><strong>Chọn Tất Cả</strong></label><div className="cycle-filter-list">{matchingCycles.map((cycle) => <label className="filter-option cycle-filter-option" aria-label={cycleDisplay(cycle)} key={cycle.id}><input type="checkbox" checked={pendingCycles === null || pendingCycles.includes(cycle.id)} onChange={() => toggleFilterValue(pendingCycles, cycle.id, cycles.map((item) => item.id), setPendingCycles)} /><span className="cycle-filter-copy"><strong>{cycle.label}</strong><span>{formatDate(cycle.starts_on)} – {formatDate(cycle.ends_on)}</span></span></label>)}</div>{matchingCycles.length === 0 && <p className="cycle-filter-empty">Không Tìm Thấy Kỳ Sổ.</p>}</fieldset></div>
          </details>
          <details className="filter-select status-filter-select" name="orders-filter-select" onToggle={(event) => positionOrdersFilterMenu(event.currentTarget)}>
            <summary aria-label={`Trạng Thái: ${allSelected(pendingStatuses, availableStatuses) || pendingStatuses?.length === 0 ? 'Tất Cả' : `${pendingStatuses?.length} mục`}`}><span className="filter-summary-label">Trạng Thái · {allSelected(pendingStatuses, availableStatuses) || pendingStatuses?.length === 0 ? 'Tất Cả' : `${pendingStatuses?.length} mục`}</span><ChevronDown size={15} aria-hidden="true" /></summary>
            <div className="filter-select-menu"><fieldset className="status-filter-fieldset"><legend>Trạng Thái</legend><label className="filter-option filter-select-all"><input type="checkbox" aria-label="Chọn Tất Cả Trạng Thái" checked={allSelected(pendingStatuses, availableStatuses)} onChange={(event) => setPendingStatuses(event.target.checked ? null : [])} /><strong>Chọn Tất Cả</strong></label>{Object.entries(statusLabels).filter(([value]) => statuses.has(value as OrderFilterStatus)).map(([value, label]) => <label className="filter-option" key={value}><input type="checkbox" checked={pendingStatuses === null || pendingStatuses.includes(value as OrderFilterStatus)} onChange={() => toggleFilterValue(pendingStatuses, value as OrderFilterStatus, availableStatuses, setPendingStatuses)} />{label}</label>)}</fieldset></div>
          </details>
          <button type="button" className="primary-button compact apply-order-filters" onClick={applyFilters}>Áp Dụng Bộ Lọc</button>
      </div>
      <div className="orders-mobile-sort" role="group" aria-label="Sắp Xếp Đơn Hàng">
        <label htmlFor="orders-mobile-sort-field">Sắp Xếp</label>
        <select id="orders-mobile-sort-field" value={sortKey ?? ''} onChange={(event) => chooseMobileSort(event.target.value)}>
          <option value="">Mặc Định</option>
          <option value="date">Ngày</option>
          <option value="amount">Số Tiền</option>
          <option value="cycle">Kỳ</option>
          <option value="status">Trạng Thái</option>
        </select>
        <button className="orders-mobile-sort-direction" type="button" aria-label={sortDirection === 'asc' ? 'Đổi Sang Giảm Dần' : 'Đổi Sang Tăng Dần'} title={sortDirection === 'asc' ? 'Đổi Sang Giảm Dần' : 'Đổi Sang Tăng Dần'} disabled={sortKey === null} onClick={() => setSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc')}>
          {sortDirection === 'asc' ? <ArrowUp size={18} aria-hidden="true" /> : <ArrowDown size={18} aria-hidden="true" />}
        </button>
      </div>
      {isAdmin && <button className="primary-button compact orders-add-button" onClick={() => setShowNew(true)}><Plus size={18} />Thêm Đơn Hàng</button>}
    </section>
    <section className="cycle-payment-summary" aria-label="Tổng thanh toán theo kỳ">
      <div className="cycle-payment-summary-context">
        <span>Tổng theo kỳ áp dụng</span>
        <strong>{appliedCycleContext}</strong>
        <small>Tính độc lập với nội dung tìm kiếm và trạng thái đang hiển thị.</small>
      </div>
      <div className="cycle-payment-summary-metrics">
        <article className="cycle-payment-metric">
          <span>Tổng Đã Thanh Toán</span>
          <strong>{formatVnd(cyclePaymentSummary.paidAmount)}</strong>
        </article>
        <article className="cycle-payment-metric">
          <span>Tổng Chưa Thanh Toán</span>
          <strong>{formatVnd(cyclePaymentSummary.unpaidAmount)}</strong>
        </article>
      </div>
    </section>
    {isAdmin && selectedOrders.length > 0 && <section className="selection-bar"><span>Chọn {selectedOrders.length} Đơn · tổng {formatVnd(selectedAmount)}</span><button className="primary-button compact" disabled={busy} onClick={() => setShowPaymentConfirm(true)}><CheckCircle2 size={17} />Ghi Nhận Đã Thanh Toán</button></section>}
    <section className={`list-card orders-list${isAdmin ? '' : ' viewer-orders-list'}`}>
      {orders.length === 0 ? <p className="empty-state">Chưa Có Đơn Hàng.</p> : filteredOrders.length === 0 ? <p className="empty-state">Không Tìm Thấy Đơn Hàng Phù Hợp.</p> : <div className="orders-table-scroll"><table className="orders-table">
        <thead><tr>
          <th className="selection-heading"><span className="sr-only">Chọn</span></th>
          <OrderSortHeader field="date" label="Ngày" active={sortKey === 'date'} direction={sortDirection} onSort={toggleSort} />
          <th>Đơn Hàng</th>
          <OrderSortHeader field="amount" label="Số Tiền" active={sortKey === 'amount'} direction={sortDirection} onSort={toggleSort} />
          <OrderSortHeader field="cycle" label="Kỳ" active={sortKey === 'cycle'} direction={sortDirection} onSort={toggleSort} />
          <OrderSortHeader className="orders-status-heading" field="status" label="Trạng Thái" active={sortKey === 'status'} direction={sortDirection} onSort={toggleSort} />
          {isAdmin && <th>Hành Động</th>}
        </tr></thead>
        <tbody>{sortedOrders.map((order) => {
          const state = statusFor(order)
          const allocated = allocatedFor(order)
          const itemLines = orderDescriptionLines(order.description)
          const canSoftDelete = state === 'unpaid' && allocated === 0
          const cycle = order.billing_cycle_id ? cycleLabels.get(order.billing_cycle_id) : null
          const closed = cycleIsClosed(order)
          const orderUrl = validShopeeOrderUrl(order.shopee_order_url)
          return <tr id={order.id === recentlyCreatedOrderId ? 'recently-created-order' : undefined} className={`order-row ${state === 'deleted' ? 'is-deleted' : ''} ${state === 'paid' ? 'is-paid' : ''} ${order.id === recentlyCreatedOrderId ? 'is-newly-created' : ''}`} key={order.id}>
            <td className="selection-cell">{isAdmin && state === 'unpaid' && !closed && <input aria-label={`Chọn ${order.description}`} type="checkbox" checked={selected.includes(order.id)} onChange={() => toggleOrder(order.id)} />}</td>
            <td data-label="Ngày">{formatDate(order.placed_at)}</td>
            <td data-label="Đơn Hàng">{order.item_snapshot?.items?.length
              ? <OrderItemSnapshotList items={order.item_snapshot.items} />
              : <div className="order-item-lines">{itemLines.map((line, index) => <span key={`${index}-${line}`}>{line}</span>)}</div>}</td>
            <td className="amount-cell" data-label="Số Tiền"><strong>{formatVnd(order.amount)}</strong>{allocated > 0 && state !== 'deleted' && <small>Còn {formatVnd(remainingFor(order))}</small>}</td>
            <td data-label="Kỳ">{cycle ? `${cycle}${closed ? ' · Đã Khóa' : ''}` : 'Chưa Xác Định'}</td>
            <td className="status-cell" data-label="Trạng Thái"><span className={`order-status ${state}`}>{statusLabels[state]}</span></td>
            {isAdmin && <td data-label="Hành Động"><div className="order-actions">
              {isAdmin && <a className={`icon-button ${orderUrl ? '' : 'disabled-action'}`} href={orderUrl ?? undefined} target="_blank" rel="noopener noreferrer" aria-label={orderUrl ? 'Xem Đơn Trên Shopee' : 'Chưa Có Mã Đơn Shopee'} title={orderUrl ? 'Xem Đơn Trên Shopee' : 'Chưa Có Mã Đơn Shopee'} aria-disabled={!orderUrl} onClick={(event) => { if (!orderUrl) event.preventDefault() }}><Eye size={18} /></a>}
              {isAdmin && state === 'deleted' && <button className={`icon-button ${closed ? 'disabled-action' : ''}`} type="button" aria-label="Khôi Phục Đơn" title={closed ? 'Mở khóa kỳ để khôi phục' : 'Khôi Phục Đơn'} disabled={closed} onClick={() => void restoreOrder(order)}><RotateCcw size={18} /></button>}
              {isAdmin && state !== 'deleted' && state !== 'cancelled' && !closed && <>
                <button className={`icon-button ${state === 'paid' ? 'disabled-action' : ''}`} type="button" aria-label="Sửa Đơn" title={state === 'paid' ? 'Đơn đã thanh toán không thể chỉnh sửa' : 'Sửa Đơn'} disabled={state === 'paid'} onClick={() => setEditing(order)}><Pencil size={18} /></button>
                {state !== 'paid' && (canSoftDelete ? <button className="icon-button" type="button" aria-label="Xóa Đơn" title="Xóa Đơn" onClick={() => void softDeleteOrder(order)}><Trash2 size={18} /></button> : <button className="icon-button" type="button" aria-label="Hủy Đơn" title="Chỉ hủy khi Shopee dừng đơn trước khi hoàn tất; nhập tiền đã hoàn nếu có." onClick={() => void cancelOrder(order)}><CircleX size={18} /></button>)}
              </>}
            </div></td>}
          </tr>
        })}</tbody>
      </table></div>}
    </section>
    {showNew && <OrderDialog onClose={() => setShowNew(false)} onCreateFailure={showCreateFailureToast} onDuplicateOrder={handleDuplicateOrder} onSaved={async (savedOrder, cycle) => { if (savedOrder && cycle) await handleCreatedOrder(savedOrder, cycle) }} />}{editing && <OrderDialog order={editing} lockFinancialFields={allocatedFor(editing) > 0 || editing.status === 'paid'} onClose={() => setEditing(null)} onSaved={async () => { await onUpdated() }} />}
    {showPaymentConfirm && <Dialog title="Xác Nhận Thanh Toán" onClose={() => setShowPaymentConfirm(false)}><div className="form-stack"><p>Xác nhận đã nhận đủ tiền thanh toán cho các đơn đã chọn?</p><div className="payment-confirmation-summary"><span>Số Đơn</span><strong>{selectedOrders.length}</strong><span>Tổng Thanh Toán</span><strong>{formatVnd(selectedAmount)}</strong></div><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setShowPaymentConfirm(false)}>Hủy</button><button className="primary-button" type="button" disabled={busy} onClick={() => void markPaid()}>{busy ? 'Đang Ghi Nhận…' : 'Xác Nhận Thanh Toán'}</button></div></div></Dialog>}
    {pendingOrderAction?.type === 'delete' && <Dialog title="Xóa Đơn Hàng" onClose={() => setPendingOrderAction(null)}><div className="form-stack"><p>Đánh dấu đơn “{pendingOrderAction.order.description}” là Đã Xóa? Đơn vẫn được lưu và có thể khôi phục.</p><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setPendingOrderAction(null)}>Hủy</button><button className="primary-button" type="button" disabled={busy} onClick={() => void confirmSoftDelete()}>Xác Nhận Xóa</button></div></div></Dialog>}
    {pendingOrderAction?.type === 'restore' && <Dialog title="Khôi Phục Đơn Hàng" className="restore-order-dialog" closeIcon onClose={() => setPendingOrderAction(null)}><div className="restore-order-confirmation"><p className="restore-order-message">Khôi phục đơn hàng này về danh sách?</p><div className="restore-order-preview"><span className="restore-order-preview-label">Đơn Hàng</span><p title={pendingOrderAction.order.description}>{pendingOrderAction.order.description}</p></div><p className="restore-order-impact">Đơn sẽ xuất hiện lại với trạng thái Chưa Thanh Toán.</p><div className="restore-order-actions"><button className="secondary-button" type="button" onClick={() => setPendingOrderAction(null)}>Hủy</button><button className="primary-button" type="button" disabled={busy} onClick={() => void confirmRestore()}>{busy ? 'Đang Khôi Phục…' : 'Khôi Phục Đơn'}</button></div></div></Dialog>}
    {pendingOrderAction?.type === 'cancel' && <Dialog title="Hủy Đơn Trên Shopee" onClose={() => { setPendingOrderAction(null); setCancelError('') }}><form className="form-stack" onSubmit={confirmCancel}><p>Chỉ dùng khi Shopee đã dừng đơn trước khi hoàn tất.</p>{allocatedFor(pendingOrderAction.order) > 0 && <label>Số Tiền Đã Hoàn (VND)<input required name="refund" inputMode="numeric" defaultValue={String(allocatedFor(pendingOrderAction.order))} /><span className="hint">Tối đa {formatVnd(allocatedFor(pendingOrderAction.order))}; nhập 0 nếu chưa hoàn.</span></label>}{cancelError && <p className="form-message" role="alert">{cancelError}</p>}<div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => { setPendingOrderAction(null); setCancelError('') }}>Đóng</button><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Đang Ghi Nhận…' : 'Xác Nhận Hủy Đơn'}</button></div></form></Dialog>}
    {notice && <NoticeDialog message={notice} onClose={() => setNotice('')} />}
    {toast && <AppToast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
  </section>
}

function OrderDialog({ order, lockFinancialFields = false, onClose, onSaved, onCreateFailure, onDuplicateOrder }: { order?: Order; lockFinancialFields?: boolean; onClose: () => void; onSaved: (savedOrder?: Order, cycle?: { id: string; label: string; starts_on: string; ends_on: string; status: 'open' }) => Promise<void> | void; onCreateFailure?: (message?: string) => void; onDuplicateOrder?: (order: Pick<Order, 'id' | 'placed_at' | 'description' | 'billing_cycle_id'>) => Promise<void> | void }) {
  const [pendingKeyRecovery, setPendingKeyRecovery] = useState<string | null>(() => order ? null : readPendingAddOrderIdempotencyKey())
  const [pendingOrdersChecked, setPendingOrdersChecked] = useState(false)
  const idempotencyKeyRef = useRef<{ key: string; payloadFingerprint: string | null } | null>(null)
  if (!order && !idempotencyKeyRef.current) idempotencyKeyRef.current = { key: pendingKeyRecovery ?? createOrderIdempotencyKey(), payloadFingerprint: null }
  const [description, setDescription] = useState(order?.description ?? '')
  const [shopeeOrderUrl, setShopeeOrderUrl] = useState(order?.shopee_order_url ?? '')
  const [amount, setAmount] = useState(order ? String(order.amount) : '')
  const [placedAt, setPlacedAt] = useState(order?.placed_at ?? today)
  const [itemDrafts, setItemDrafts] = useState<Array<{ name: string; variant: string; quantity: string; image_url?: string }>>(() => order ? [] : [{ name: '', variant: '', quantity: '1' }])
  const [screenshotOcrState, setScreenshotOcrState] = useState<'idle' | 'running' | 'complete' | 'error'>('idle')
  const [screenshotOcrProgress, setScreenshotOcrProgress] = useState(0)
  const [screenshotOcrMessage, setScreenshotOcrMessage] = useState('')
  const [screenshotOcrText, setScreenshotOcrText] = useState('')
  const [deliveryConfirmed, setDeliveryConfirmed] = useState(false)
  const [screenshotOcrReview, setScreenshotOcrReview] = useState('')
  const screenshotOcrRunRef = useRef(0)
  const screenshotOcrWorkerRef = useRef<LocalOcrWorkerHandle | null>(null)
  const screenshotOcrAbortRef = useRef<AbortController | null>(null)
  const screenshotObjectUrlRef = useRef<string | null>(null)
  const descriptionTouchedRef = useRef(false)
  const deliveryDateTouchedRef = useRef(false)
  const amountTouchedRef = useRef(false)
  const itemDraftTouchedRef = useRef(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uncertainSubmission, setUncertainSubmission] = useState(false)
  const handleDialogClose = () => {
    if (saving || uncertainSubmission) {
      setError(saving
        ? 'Đang gửi yêu cầu lưu. Hãy chờ kết quả trước khi đóng hộp thoại.'
        : 'Chưa xác định được kết quả lần lưu. Hãy giữ hộp thoại và bấm Lưu lại để đối chiếu bằng cùng một mã yêu cầu.')
      return
    }
    onClose()
  }
  const resolvePendingKey = (resolution: 'order-found' | 'order-not-found') => {
    if (!pendingKeyRecovery || !pendingOrdersChecked) return
    clearPendingAddOrderIdempotencyKey(pendingKeyRecovery)
    setPendingKeyRecovery(null)
    setPendingOrdersChecked(false)
    if (resolution === 'order-found') {
      onClose()
      return
    }
    idempotencyKeyRef.current = { key: createOrderIdempotencyKey(), payloadFingerprint: null }
    setError('Yêu cầu cũ đã được gỡ sau khi kiểm tra danh sách. Hãy rà soát thông tin trước khi lưu yêu cầu mới.')
  }
  useEffect(() => () => {
    screenshotOcrRunRef.current += 1
    screenshotOcrAbortRef.current?.abort()
    const worker = screenshotOcrWorkerRef.current
    screenshotOcrWorkerRef.current = null
    const objectUrl = screenshotObjectUrlRef.current
    screenshotObjectUrlRef.current = null
    const revokeObjectUrl = () => { if (objectUrl) URL.revokeObjectURL(objectUrl) }
    if (worker) void worker.terminate().catch(() => undefined).finally(revokeObjectUrl)
    else revokeObjectUrl()
  }, [])

  const cancelScreenshotOcr = () => {
    screenshotOcrRunRef.current += 1
    screenshotOcrAbortRef.current?.abort()
    screenshotOcrAbortRef.current = null
    const worker = screenshotOcrWorkerRef.current
    screenshotOcrWorkerRef.current = null
    const objectUrl = screenshotObjectUrlRef.current
    screenshotObjectUrlRef.current = null
    const revokeObjectUrl = () => { if (objectUrl) URL.revokeObjectURL(objectUrl) }
    if (worker) void worker.terminate().catch(() => undefined).finally(revokeObjectUrl)
    else revokeObjectUrl()
    setScreenshotOcrState('idle')
    setScreenshotOcrProgress(0)
    setScreenshotOcrMessage('')
    setScreenshotOcrText('')
    setDeliveryConfirmed(false)
    setScreenshotOcrReview('')
  }

  const readScreenshotLocally = async (file: File) => {
    setScreenshotOcrText('')
    setScreenshotOcrProgress(0)
    setScreenshotOcrMessage('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setScreenshotOcrState('error')
      setScreenshotOcrMessage('Chọn ảnh PNG, JPG hoặc WebP để đọc.')
      return
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setScreenshotOcrState('error')
      setScreenshotOcrMessage('Ảnh phải nhỏ hơn hoặc bằng 10 MB.')
      return
    }

    const runId = ++screenshotOcrRunRef.current
    const objectUrl = URL.createObjectURL(file)
    screenshotObjectUrlRef.current = objectUrl
    setScreenshotOcrState('running')
    setScreenshotOcrProgress(0.02)
    setScreenshotOcrMessage('Đang tải dữ liệu tiếng Việt từ ứng dụng…')
    setScreenshotOcrText('')
    setError('')
    const abortController = new AbortController()
    screenshotOcrAbortRef.current = abortController
    let worker: LocalOcrWorkerHandle | null = null
    let recognizedTextForUi = ''

    try {
      const languagePathUrl = new URL(`${import.meta.env.BASE_URL}ocr`, window.location.origin)
      if (languagePathUrl.origin !== window.location.origin) throw new Error('Unexpected OCR asset origin')
      setScreenshotOcrMessage('Đang khởi tạo OCR cục bộ…')
      const tesseract = await import('tesseract.js')
      if (abortController.signal.aborted || runId !== screenshotOcrRunRef.current) return
      const workerUrl = new URL(ocrWorkerAssetUrl, window.location.origin)
      const coreUrl = new URL(ocrCoreAssetUrl, window.location.origin)
      if (workerUrl.origin !== window.location.origin || coreUrl.origin !== window.location.origin) throw new Error('Unexpected OCR asset origin')
      if (abortController.signal.aborted || runId !== screenshotOcrRunRef.current) return

      let workerInitializationStopped = false
      let rejectWorkerInitialization: ((reason: Error) => void) | null = null
      const spawnedWorkers: Worker[] = []
      const workerInitializationStoppedPromise = new Promise<never>((_resolve, reject) => {
        rejectWorkerInitialization = reject
      })
      const stopWorkerInitialization = (message: string) => {
        if (workerInitializationStopped) return
        workerInitializationStopped = true
        spawnedWorkers.forEach((spawnedWorker) => spawnedWorker.terminate())
        rejectWorkerInitialization?.(new Error(message))
      }
      const abortWorkerInitialization = () => stopWorkerInitialization('OCR initialization was cancelled')
      abortController.signal.addEventListener('abort', abortWorkerInitialization, { once: true })
      const workerInitializationTimeout = window.setTimeout(() => {
        stopWorkerInitialization('OCR initialization timed out')
      }, 45_000)

      let createdWorker: LocalOcrWorkerHandle
      try {
        if (abortController.signal.aborted || runId !== screenshotOcrRunRef.current) return
        const originalWorkerConstructor = window.Worker
        const workerConstructorDescriptor = Object.getOwnPropertyDescriptor(window, 'Worker')
        if (!workerConstructorDescriptor?.configurable) throw new Error('Unable to safely capture OCR worker')
        const trackingWorkerConstructor = new Proxy(originalWorkerConstructor, {
          construct(target, args) {
            const spawnedWorker = Reflect.construct(target, args, target) as Worker
            spawnedWorkers.push(spawnedWorker)
            return spawnedWorker
          },
        })
        let workerInitializationPromise: Promise<LocalOcrWorkerHandle>
        const workerOptions = {
          workerPath: workerUrl.href,
          corePath: coreUrl.href,
          langPath: languagePathUrl.href,
          workerBlobURL: false,
          cacheMethod: 'none' as const,
          gzip: true,
          logger: (progress: { status: string; progress: number }) => {
            if (runId !== screenshotOcrRunRef.current) return
            const ratio = Number.isFinite(progress.progress) ? Math.max(0, Math.min(1, progress.progress)) : 0
            setScreenshotOcrProgress((current) => Math.max(current, ratio))
            const statusLabels: Record<string, string> = {
              'loading tesseract core': 'Đang nạp bộ máy OCR cục bộ…',
              'loading language traineddata': 'Đang nạp dữ liệu tiếng Việt…',
              'initializing api': 'Đang chuẩn bị nhận dạng…',
              'recognizing text': 'Đang đọc chữ trong ảnh…',
            }
            setScreenshotOcrMessage(statusLabels[progress.status] ?? 'Đang xử lý ảnh cục bộ…')
          },
          errorHandler: () => stopWorkerInitialization('OCR worker initialization failed'),
        }

        try {
          window.Worker = trackingWorkerConstructor
          workerInitializationPromise = tesseract.createWorker('vie', tesseract.OEM.LSTM_ONLY, workerOptions)
          if (spawnedWorkers.length === 0) {
            stopWorkerInitialization('Tesseract worker was not created synchronously')
            throw new Error('Unable to capture OCR worker')
          }
        } catch (initializationError) {
          stopWorkerInitialization('OCR worker initialization failed')
          throw initializationError
        } finally {
          window.Worker = originalWorkerConstructor
        }

        void workerInitializationPromise.then((lateWorker) => {
          if (workerInitializationStopped || runId !== screenshotOcrRunRef.current) {
            void lateWorker.terminate().catch(() => undefined)
          }
        }).catch(() => undefined)
        createdWorker = await Promise.race([workerInitializationPromise, workerInitializationStoppedPromise])
      } finally {
        window.clearTimeout(workerInitializationTimeout)
        abortController.signal.removeEventListener('abort', abortWorkerInitialization)
      }
      worker = createdWorker
      if (runId !== screenshotOcrRunRef.current) return
      screenshotOcrWorkerRef.current = worker
      const result = await worker.recognize(objectUrl)
      if (runId !== screenshotOcrRunRef.current) return
      const recognizedText = result.data.text.trim()
      if (!recognizedText) {
        setScreenshotOcrState('error')
        setScreenshotOcrMessage('Không đọc được chữ rõ ràng. Hãy thử ảnh rõ hơn hoặc nhập thủ công.')
        return
      }
      setScreenshotOcrText(recognizedText)
      const mapping = mapShopeeOrderOcrText(recognizedText)
      const suggested: string[] = []
      const needsManualReview: string[] = []
      if (!descriptionTouchedRef.current) {
        setDescription(mapping.description ?? '')
        if (mapping.description) suggested.push('mô tả/sản phẩm')
        else needsManualReview.push('mô tả/sản phẩm')
      }
      if (!deliveryDateTouchedRef.current) {
        setPlacedAt(mapping.deliveryDate ?? '')
        if (mapping.deliveryDate) suggested.push('ngày giao')
        else needsManualReview.push(mapping.ambiguous.deliveryDate ? 'ngày giao (có ngày mâu thuẫn)' : 'ngày giao (không có nhãn giao/nhận rõ ràng)')
      }
      if (!amountTouchedRef.current) {
        setAmount(mapping.payableAmountVnd === null ? '' : String(mapping.payableAmountVnd))
        if (mapping.payableAmountVnd !== null) suggested.push('tổng thanh toán')
        else needsManualReview.push(mapping.ambiguous.payableAmountVnd ? 'tổng thanh toán (có nhiều số tiền khác nhau)' : 'tổng thanh toán cuối cùng')
      }
      if (!itemDraftTouchedRef.current) {
        if (mapping.items?.length) {
          setItemDrafts(mapping.items.map((item) => ({ name: item.name, variant: item.variant ?? '', quantity: String(item.quantity) })))
          suggested.push('chi tiết sản phẩm')
        } else {
          setItemDrafts([{ name: '', variant: '', quantity: '1' }])
          needsManualReview.push(mapping.ambiguous.items ? 'chi tiết sản phẩm (thiếu hoặc mâu thuẫn dữ liệu)' : 'chi tiết sản phẩm (không có nhãn rõ ràng)')
        }
      }
      setScreenshotOcrReview([
        suggested.length ? `Gợi ý cần đối chiếu và có thể sửa: ${suggested.join(', ')}.` : '',
        needsManualReview.length ? `Cần tự nhập/đối chiếu: ${needsManualReview.join(', ')}.` : '',
        'Ảnh chụp không chứng minh đơn đã giao thành công. Hãy tự xác nhận đã nhận hàng trước khi lưu.',
      ].filter(Boolean).join(' '))
      setScreenshotOcrProgress(1)
      setScreenshotOcrMessage('Đã nhận dạng chữ. Đang dọn dữ liệu OCR tạm thời…')
      recognizedTextForUi = recognizedText
    } catch {
      if (runId === screenshotOcrRunRef.current) {
        setScreenshotOcrState('error')
        setScreenshotOcrMessage('Không thể đọc ảnh. Hãy thử ảnh khác hoặc nhập thủ công.')
      }
    } finally {
      if (screenshotOcrAbortRef.current === abortController) screenshotOcrAbortRef.current = null
      if (screenshotOcrWorkerRef.current === worker) screenshotOcrWorkerRef.current = null
      if (worker) await worker.terminate().catch(() => undefined)
      if (screenshotObjectUrlRef.current === objectUrl) screenshotObjectUrlRef.current = null
      URL.revokeObjectURL(objectUrl)
      if (runId === screenshotOcrRunRef.current && recognizedTextForUi) {
        setScreenshotOcrState('complete')
        setScreenshotOcrMessage('Đã tạo nháp từ OCR trên thiết bị. Kiểm tra và sửa mọi gợi ý trước khi lưu.')
      }
    }
  }

  const selectScreenshot = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    cancelScreenshotOcr()
    if (file) {
      if (!descriptionTouchedRef.current) setDescription('')
      if (!deliveryDateTouchedRef.current) setPlacedAt('')
      if (!amountTouchedRef.current) setAmount('')
      if (!itemDraftTouchedRef.current) {
        setItemDrafts([{ name: '', variant: '', quantity: '1' }])
      }
      setDeliveryConfirmed(false)
      void readScreenshotLocally(file)
    }
  }
  const failCreate = (message = 'Thêm đơn hàng không thành công, vui lòng thử lại.') => {
    setUncertainSubmission(false)
    if (order) setError(message)
    else {
      onClose()
      onCreateFailure?.(message)
    }
  }
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedDescription = description.trim()
    const vnd = parseVndInput(amount)
    if (screenshotOcrState === 'running') return setError('Hãy chờ OCR hoàn tất hoặc hủy đọc ảnh trước khi lưu.')
    if (!normalizedDescription) return setError('Mô tả đơn hàng không được để trống.')
    if (!order && !deliveryConfirmed) return setError('Hãy tự xác nhận đơn đã giao thành công trước khi lưu.')
    if (!supabase || vnd === null || vnd <= 0) return setError('Nhập số tiền VND là số nguyên dương.')
    const normalizedItems = itemDrafts.map((item) => {
      const imageUrl = safeShopeeProductImageUrl(item.image_url)
      return {
        name: item.name.trim(),
        variant: item.variant.trim() || null,
        quantity: Number(item.quantity),
        ...(imageUrl ? { image_url: imageUrl } : {}),
      }
    })
    if (!order && (itemDrafts.length === 0 || itemDrafts.some((item) => !item.name.trim() || !/^[1-9]\d*$/.test(item.quantity) || !Number.isSafeInteger(Number(item.quantity))))) return setError('Mỗi đơn hàng cần ít nhất một sản phẩm có tên và số lượng nguyên dương.')
    if (itemDrafts.some((item) => item.image_url?.trim() && !safeShopeeProductImageUrl(item.image_url))) return setError('Link ảnh chỉ hỗ trợ HTTPS từ down-vn.img.susercontent.com.')
    const enteredShopeeOrderUrl = shopeeOrderUrl.trim()
    const normalizedShopeeOrderUrl = validShopeeOrderUrl(enteredShopeeOrderUrl)
    if (enteredShopeeOrderUrl && !normalizedShopeeOrderUrl) return setError('Nhập link đơn hàng Shopee hợp lệ, ví dụ https://shopee.vn/user/purchase/order/248511385254562?type=3.')
    const cycleLabel = billingCycleLabel(placedAt)
    setError('')
    setSaving(true)
    try {
    if (order) {
      const result = await supabase.rpc('update_order_for_delivery', {
        p_order_id: order.id,
        p_delivery_date: placedAt,
        p_description: normalizedDescription,
        p_amount: vnd,
        p_notes: order.notes ?? null,
        p_shopee_order_url: normalizedShopeeOrderUrl,
      })
      setSaving(false)
      if (result.error) return setError('Không lưu được đơn hàng. Hãy kiểm tra dữ liệu và thử lại.')
      await onSaved()
      onClose()
      return
    }
    const itemSnapshot: OrderItemSnapshot = { schemaVersion: 2, items: normalizedItems }
    const payloadFingerprint = JSON.stringify({
      deliveryDate: placedAt,
      description: normalizedDescription,
      amount: vnd,
      deliveryConfirmed: true,
      shopeeOrderUrl: normalizedShopeeOrderUrl,
      itemSnapshot,
    })
    const idempotencyState = idempotencyKeyRef.current
    if (uncertainSubmission && idempotencyState?.payloadFingerprint !== payloadFingerprint) {
      setSaving(false)
      return setError('Lần lưu trước chưa được xác định. Không sửa dữ liệu trước khi thử lại cùng yêu cầu.')
    }
    if (!idempotencyState || idempotencyState.payloadFingerprint !== payloadFingerprint) {
      idempotencyKeyRef.current = {
        key: idempotencyState?.payloadFingerprint === null ? idempotencyState.key : createOrderIdempotencyKey(),
        payloadFingerprint,
      }
    }
    const idempotencyKey = idempotencyKeyRef.current!.key
    if (!persistPendingAddOrderIdempotencyKey(idempotencyKey)) {
      setSaving(false)
      return setError('Không thể lưu mã yêu cầu trong phiên trình duyệt. Hãy bật bộ nhớ phiên rồi thử lại để tránh tạo đơn trùng.')
    }
    setPendingKeyRecovery(idempotencyKey)
    const result = await supabase.rpc('create_order_with_snapshot', {
      p_delivery_date: placedAt,
      p_description: normalizedDescription,
      p_amount: vnd,
      p_delivery_confirmed: true,
      p_idempotency_key: idempotencyKey,
      p_shopee_order_url: normalizedShopeeOrderUrl,
      p_item_snapshot: itemSnapshot,
    })
    const created = result.data as (
      | { result: 'duplicate'; order: Pick<Order, 'id' | 'placed_at' | 'description' | 'billing_cycle_id'> }
      | { result?: 'created' | 'idempotent_replay'; order: Order; cycle: { id: string; label: string; starts_on: string; ends_on: string; status: 'open' } }
      | null
    )
    setSaving(false)
    if (result.error) {
      const isIdempotencyConflict = result.error.code === '23505' && result.error.message.includes('Idempotency key was already used with a different order payload')
      const isUncertainTransportError = !result.error.code
      if (isUncertainTransportError) {
        setUncertainSubmission(true)
        setError('Chưa xác định được kết quả lần lưu. Hãy kiểm tra kết nối rồi bấm Lưu lại; yêu cầu sẽ dùng cùng một mã để tránh tạo trùng.')
        return
      }
      if (!isIdempotencyConflict) {
        clearPendingAddOrderIdempotencyKey(idempotencyKey)
        setPendingKeyRecovery(null)
      }
      return failCreate(isIdempotencyConflict
        ? 'Dữ liệu đã thay đổi sau một lần lưu chưa xác định. Hãy tải lại danh sách để kiểm tra đơn trước khi nhập lại.'
        : 'Thêm đơn hàng không thành công, vui lòng thử lại.')
    }
    if (created?.result === 'duplicate') {
      clearPendingAddOrderIdempotencyKey(idempotencyKey)
      setPendingKeyRecovery(null)
      const existingOrder = created.order
      if (!existingOrder?.id || !existingOrder.description || !existingOrder.placed_at || !onDuplicateOrder) return failCreate()
      await onDuplicateOrder(existingOrder)
      onClose()
      return
    }
    if (!created || !created.order.id || !created.cycle.id) {
      setUncertainSubmission(true)
      setError('Chưa xác định được kết quả lần lưu. Hãy bấm Lưu lại để đối chiếu cùng một yêu cầu.')
      return
    }
    setUncertainSubmission(false)
    await onSaved(created.order, created.cycle)
    clearPendingAddOrderIdempotencyKey(idempotencyKey)
    setPendingKeyRecovery(null)
    onClose()
    } catch {
      setSaving(false)
      setUncertainSubmission(true)
      setError('Chưa xác định được kết quả lần lưu. Hãy kiểm tra kết nối rồi bấm Lưu lại; yêu cầu sẽ dùng cùng một mã để tránh tạo trùng.')
    }
  }
  return <Dialog title={order ? 'Sửa Đơn Hàng' : 'Thêm Đơn Hàng'} onClose={handleDialogClose}><form className="form-stack" onSubmit={save}>
    <fieldset className="order-form-fields" disabled={saving || uncertainSubmission}>
    {!order && pendingKeyRecovery && <section className="order-pending-recovery" aria-label="Khôi phục lần lưu đơn hàng trước">
      <p>Phiên trước có lần lưu chưa xác định. Nếu nhập lại đúng thông tin, ứng dụng sẽ dùng lại mã yêu cầu để kiểm tra và tránh tạo đơn trùng.</p>
      <label className="filter-option"><input type="checkbox" checked={pendingOrdersChecked} onChange={(event) => setPendingOrdersChecked(event.target.checked)} /><span>Tôi đã kiểm tra danh sách Đơn Hàng trước khi xử lý yêu cầu cũ</span></label>
      <div className="order-pending-recovery-actions">
        <button className="secondary-button compact" type="button" disabled={!pendingOrdersChecked} onClick={() => resolvePendingKey('order-found')}>Đã thấy đơn đã lưu</button>
        <button className="secondary-button compact" type="button" disabled={!pendingOrdersChecked} onClick={() => resolvePendingKey('order-not-found')}>Không thấy đơn, tạo yêu cầu mới</button>
      </div>
    </section>}
    {!order && <section className="order-screenshot-ocr" aria-label="Nhập đơn hàng từ ảnh chụp">
      <h3>Đọc ảnh đơn hàng bằng OCR</h3>
      <p className="hint">Chọn ảnh chụp đơn đã giao để tạo nháp tự động. Ảnh được xử lý ngay trên thiết bị; ứng dụng không tải ảnh hoặc văn bản OCR lên máy chủ. Các gợi ý có thể sửa ở biểu mẫu bên dưới. Nếu không có ảnh, có thể nhập tay.</p>
      <div className="order-screenshot-ocr-content">
        <label className="order-screenshot-ocr-file">Chọn ảnh PNG, JPG hoặc WebP để đọc<input type="file" accept="image/png,image/jpeg,image/webp" disabled={screenshotOcrState === 'running' || saving} onChange={selectScreenshot} /><span className="hint">OCR tự chạy ngay sau khi chọn ảnh.</span></label>
        {screenshotOcrState === 'running' && <div className="order-screenshot-ocr-progress" role="status" aria-live="polite"><span>{screenshotOcrMessage}</span><progress aria-label="Tiến độ đọc ảnh" max="1" value={screenshotOcrProgress} /><button className="secondary-button compact" type="button" onClick={cancelScreenshotOcr}>Hủy đọc ảnh</button></div>}
        {screenshotOcrState === 'error' && <p className="form-message" role="alert">{screenshotOcrMessage}</p>}
        {screenshotOcrState === 'complete' && <>
          <p className="order-screenshot-ocr-result" role="status">{screenshotOcrMessage}</p>
          <p className="hint">{screenshotOcrReview}</p>
          <label>Văn bản OCR để đối chiếu (không lưu)<textarea readOnly rows={5} value={screenshotOcrText} /></label>
        </>}
      </div>
    </section>}
    {!order && <label className="filter-option order-delivery-confirmation"><input type="checkbox" required checked={deliveryConfirmed} disabled={saving} onChange={(event) => setDeliveryConfirmed(event.target.checked)} /><span>Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công</span></label>}
    <label><span className="label-title"><span className="label-copy">Mô Tả Đơn Hàng</span><span className="required-marker" aria-hidden="true">*</span></span><input required value={description} readOnly={Boolean(order?.item_snapshot)} aria-describedby={order?.item_snapshot ? 'snapshot-backed-description-hint' : undefined} onChange={(event) => { descriptionTouchedRef.current = true; setDescription(event.target.value) }} />{order?.item_snapshot && <span id="snapshot-backed-description-hint" className="hint">Mô tả được tạo từ chi tiết sản phẩm đã lưu nên chỉ xem để tránh lệch dữ liệu.</span>}</label>
    {order?.item_snapshot && <section className="order-snapshot-readonly" aria-label="Chi tiết sản phẩm đã lưu, chỉ xem">
      <h3>Chi tiết sản phẩm <span>(chỉ xem)</span></h3>
      <OrderItemSnapshotList items={order.item_snapshot.items} />
    </section>}
    {order && <label>Đơn Hàng Shopee (Không Bắt Buộc)<input type="url" value={shopeeOrderUrl} onChange={(event) => setShopeeOrderUrl(event.target.value)} placeholder="https://shopee.vn/user/purchase/order/248511385254562?type=3" /><span className="hint">Link chỉ được lưu làm tham chiếu; ứng dụng không tự đọc dữ liệu đơn từ URL.</span></label>}
    <label><span className="label-title"><span className="label-copy">Ngày Giao</span><span className="required-marker" aria-hidden="true">*</span></span><input required type="date" value={placedAt} disabled={lockFinancialFields || saving} onChange={(event) => { deliveryDateTouchedRef.current = true; setPlacedAt(event.target.value) }} /></label>
    <label><span className="label-title"><span className="label-copy">Số Tiền (VND)</span><span className="required-marker" aria-hidden="true">*</span></span><input required inputMode="numeric" value={amount} disabled={lockFinancialFields || saving} onChange={(event) => { amountTouchedRef.current = true; setAmount(event.target.value.replace(/\D/g, '')) }} /></label>
    {!order && <section className="order-items-editor" aria-label="Chi tiết sản phẩm đơn hàng">
      <div className="order-items-heading"><strong id="order-items-heading">Chi tiết sản phẩm <span className="required-marker" aria-hidden="true">*</span></strong></div>
      <p className="hint">Thêm ít nhất một sản phẩm. Tổng tiền đơn hàng bên trên vẫn là số tiền dùng để tính dư nợ.</p>
      {itemDrafts.map((item, index) => <fieldset className="order-item-draft" key={index}>
        <legend>Sản phẩm {index + 1}</legend>
        <OrderItemThumbnail name={item.name} imageUrl={item.image_url} />
        <label>Tên sản phẩm<input aria-label={`Tên sản phẩm ${index + 1}`} required value={item.name} disabled={saving} onChange={(event) => { itemDraftTouchedRef.current = true; setItemDrafts((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row)) }} /></label>
        <label>Phân loại (không bắt buộc)<input aria-label={`Phân loại sản phẩm ${index + 1}`} value={item.variant} disabled={saving} onChange={(event) => { itemDraftTouchedRef.current = true; setItemDrafts((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, variant: event.target.value } : row)) }} /></label>
        <label>Số lượng<input aria-label={`Số lượng sản phẩm ${index + 1}`} required type="text" inputMode="numeric" value={item.quantity} disabled={saving} onChange={(event) => { itemDraftTouchedRef.current = true; setItemDrafts((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row)) }} /></label>
        <label className="order-item-image-url">Link ảnh Shopee (không bắt buộc)<input aria-label={`Link ảnh sản phẩm ${index + 1}`} type="url" inputMode="url" placeholder="https://down-vn.img.susercontent.com/file/..." value={item.image_url ?? ''} disabled={saving} onChange={(event) => { itemDraftTouchedRef.current = true; setItemDrafts((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, image_url: event.target.value } : row)) }} /><span className="hint">Lưu URL ảnh được allowlist; không tải ảnh lên ShopeeLin.</span></label>
        {itemDrafts.length > 1 && <button className="text-button order-item-remove" type="button" disabled={saving} onClick={() => { itemDraftTouchedRef.current = true; setItemDrafts((items) => items.filter((_, rowIndex) => rowIndex !== index)) }}>Xóa sản phẩm {index + 1}</button>}
      </fieldset>)}
      <button className="secondary-button compact" type="button" disabled={saving} onClick={() => { itemDraftTouchedRef.current = true; setItemDrafts((items) => [...items, { name: '', variant: '', quantity: '1' }]) }}>+ Thêm sản phẩm</button>
    </section>}
    {!order && <label>Đơn Hàng Shopee (Không Bắt Buộc)<input type="url" value={shopeeOrderUrl} onChange={(event) => setShopeeOrderUrl(event.target.value)} placeholder="https://shopee.vn/user/purchase/order/248511385254562?type=3" /><span className="hint">Link chỉ được lưu làm tham chiếu; ứng dụng không tự đọc dữ liệu đơn từ URL.</span></label>}
    </fieldset>
    <p className="required-note"><span aria-hidden="true">*</span> Trường bắt buộc</p>{lockFinancialFields && <p className="hint">Đơn đã có phân bổ thanh toán nên ngày giao và số tiền được khóa để giữ đúng lịch sử.</p>}{error && <p className="form-message" role="alert">{error}</p>}<button className="primary-button" type="submit" disabled={saving}>{saving ? 'Đang Lưu…' : uncertainSubmission ? 'Thử Lưu Lại An Toàn' : 'Lưu Đơn Hàng'}</button></form></Dialog>
}

function InstallmentsPanel({ plans, installmentQrStates, installmentQrNotes, isAdmin, onRefreshPlanQr, onUpdated }: { plans: InstallmentPlanWithQr[]; installmentQrStates: Record<string, InstallmentQrLoadState>; installmentQrNotes: Record<string, InstallmentQrNoteState>; isAdmin: boolean; onRefreshPlanQr: (planId: string) => Promise<string>; onUpdated: () => Promise<void> }) {
  const [showCreate, setShowCreate] = useState(false)
  const [showPayment, setShowPayment] = useState<string | null>(null)
  const [payments, setPayments] = useState<any[]>([])
  const [formError, setFormError] = useState('')

  useEffect(() => {
    void supabase?.from('installment_payments').select('*').order('paid_at', { ascending: false }).then(({ data }) => setPayments(data ?? []))
  }, [plans])

  const addPlan = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const amount = parseVndInput(String(form.get('amount') ?? ''))
    if (!supabase || !name || amount === null || amount <= 0) return setFormError('Tên khoản và tổng tiền VND chưa hợp lệ.')

    const { error } = await supabase.from('installment_plans').insert({ name, total_amount: amount })
    if (error) {
      setFormError('Không thể tạo khoản trả góp. Hãy kiểm tra dữ liệu và thử lại.')
      return
    }
    setShowCreate(false)
    setFormError('')
    await onUpdated()
  }

  const addPayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !showPayment) return
    const form = new FormData(event.currentTarget)
    const amount = parseVndInput(String(form.get('amount') ?? ''))
    const paidAt = String(form.get('paid_at') ?? today)
    const note = String(form.get('note') ?? '')
    if (amount === null || amount <= 0) return setFormError('Số tiền VND phải là số nguyên dương.')
    const plan = plans.find((item) => item.id === showPayment)
    const remaining = plan ? plan.total_amount - plan.total_paid : 0
    if (amount > remaining) return setFormError(`Số tiền góp vượt quá số còn lại ${formatVnd(remaining)}.`)

    const { error } = await supabase.rpc('record_installment_payment', {
      p_plan_id: showPayment,
      p_amount: amount,
      p_paid_at: paidAt,
      p_note: note || null,
    })
    if (error) {
      setFormError('Không thể ghi nhận lần góp. Hãy kiểm tra số tiền và số dư còn lại.')
      return
    }
    setShowPayment(null)
    setFormError('')
    await onUpdated()
  }

  return <section className="content-stack">
    <div className="page-heading">
      <div><p className="eyebrow">Khoản riêng</p><h2>Trả Góp</h2></div>
      {isAdmin && <button className="primary-button compact" type="button" onClick={() => setShowCreate(true)}><Plus size={18} aria-hidden="true" />Tạo Khoản Trả Góp</button>}
    </div>
    <section className={`list-card${isAdmin ? '' : ' viewer-installments-list'}`}>
      {plans.length === 0 ? <p className="empty-state">Chưa có khoản trả góp.</p> : plans.map((plan) => {
        const remaining = Math.max(0, plan.total_amount - plan.total_paid)
        const qrState = installmentQrStates[plan.id] ?? { status: plan.payment_qr_image_path ? 'error' : 'missing', url: '' }
        const transferNote = plan.payment_qr_image_path ? qrTransferNoteLabel(installmentQrNotes[plan.id]) : ''
        const progress = plan.total_amount > 0 ? Math.min(100, Math.round((plan.total_paid / plan.total_amount) * 100)) : 0
        const planPayments = payments.filter((payment) => payment.plan_id === plan.id)
        return <article className="installment-block" key={plan.id}>
          <div className="installment-row">
            <div><strong>{plan.name}</strong><span>Đã góp {formatVnd(plan.total_paid)} / {formatVnd(plan.total_amount)}</span><div className="progress"><i style={{ width: `${progress}%` }} /></div></div>
            <strong>{formatVnd(remaining)}<small>còn lại</small></strong>
          </div>
          {!isAdmin && remaining > 0 && plan.payment_qr_image_path ? <>{transferNote && <p className="hint installment-qr-transfer-note" role="note">{transferNote}</p>}<button className="primary-button compact" type="button" disabled={qrState.status === 'loading'} onClick={() => {
            if (qrState.status === 'error') {
              void onRefreshPlanQr(plan.id).finally(() => setShowPayment(plan.id))
              return
            }
            setShowPayment(plan.id)
          }}><QrCode size={17} aria-hidden="true" />{qrState.status === 'error' ? 'Thử tải lại QR' : 'Thanh Toán'} · QR {formatVnd(installmentTransferAmount)}</button>{qrState.status === 'error' && <p className="hint" role="status">QR đã được thiết lập nhưng hiện chưa tải được.</p>}{installmentQrOverageWarning(remaining) && <p className="hint installment-qr-overage-warning">{installmentQrOverageWarning(remaining)}</p>}</> : !isAdmin ? <p className="hint">{remaining === 0 ? 'Đã góp đủ.' : 'Admin chưa thiết lập QR cho khoản này.'}</p> : null}
          {isAdmin && <button className="secondary-button" type="button" onClick={() => { setShowPayment(plan.id); setFormError('') }}>Ghi Nhận Lần Góp</button>}
          <div className="payment-history">{planPayments.map((payment) => <div key={payment.id}><span>{formatDate(payment.paid_at)} · {payment.note || 'Đã góp'}</span><strong>{formatVnd(payment.amount)}</strong></div>)}</div>
        </article>
      })}
    </section>
    {showCreate && <Dialog title="Tạo Khoản Trả Góp" onClose={() => { setShowCreate(false); setFormError('') }}><form className="form-stack" onSubmit={addPlan}><label>Tên Khoản<input required name="name" /></label><label>Tổng Tiền (VND)<input required name="amount" inputMode="numeric" /></label>{formError && <p className="form-message" role="alert">{formError}</p>}<button className="primary-button">Tạo Khoản Trả Góp</button></form></Dialog>}
    {showPayment && isAdmin && <Dialog title="Ghi Nhận Lần Góp" onClose={() => { setShowPayment(null); setFormError('') }}><form className="form-stack" onSubmit={addPayment}><label>Ngày Góp<input required type="date" name="paid_at" defaultValue={today} /></label><label>Số Tiền (VND)<input required name="amount" inputMode="numeric" /></label><label>Ghi Chú<input name="note" /></label>{formError && <p className="form-message" role="alert">{formError}</p>}<button className="primary-button">Lưu Lần Góp</button></form></Dialog>}
    {showPayment && !isAdmin && <InstallmentQrDialog plan={plans.find((plan) => plan.id === showPayment) ?? null} imageUrl={installmentQrStates[showPayment]?.url ?? ''} transferNote={installmentQrNotes[showPayment]} onRefreshImage={() => onRefreshPlanQr(showPayment)} onClose={() => setShowPayment(null)} />}
  </section>
}

function InstallmentQrSettings({ plan, qrState, transferNote, onRefreshImage, onSaved }: { plan: InstallmentPlanWithQr; qrState: InstallmentQrLoadState; transferNote?: InstallmentQrNoteState; onRefreshImage: () => Promise<string>; onSaved: () => Promise<void> }) {
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [uploadedPath, setUploadedPath] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [selectedQrNote, setSelectedQrNote] = useState<QrTransferNoteResult | null>(null)

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl('')
      return
    }
    const objectUrl = URL.createObjectURL(imageFile)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [imageFile])

  const selectImage = async (file: File | undefined) => {
    setError('')
    setUploadedPath('')
    setSelectedQrNote(null)
    if (!file) return setImageFile(null)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageFile(null)
      return setError('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.')
    }
    if (file.size > 2 * 1024 * 1024) {
      setImageFile(null)
      return setError('Ảnh QR không được vượt quá 2 MB.')
    }
    try {
      const image = await createImageBitmap(file)
      const readable = image.width >= 128 && image.height >= 128
      image.close()
      if (!readable) {
        setImageFile(null)
        return setError('Ảnh quá nhỏ để hiển thị rõ. Hãy chọn ảnh có chiều rộng và cao tối thiểu 128 px.')
      }
    } catch {
      setImageFile(null)
      return setError('Không đọc được ảnh này. Hãy chọn một tệp ảnh hợp lệ.')
    }
    const decodedNote = await decodeQrTransferNote(file)
    if (decodedNote.status !== 'found') {
      setImageFile(null)
      setSelectedQrNote(decodedNote)
      return setError(decodedNote.status === 'missing'
        ? 'QR không có nội dung chuyển khoản có thể đọc được. Ảnh QR hiện tại vẫn được giữ nguyên.'
        : decodedNote.status === 'ambiguous'
          ? 'QR có nhiều nội dung chuyển khoản khác nhau. Hãy chọn ảnh QR khác. Ảnh QR hiện tại vẫn được giữ nguyên.'
          : 'Không đọc được nội dung chuyển khoản từ QR. Ảnh QR hiện tại vẫn được giữ nguyên.')
    }
    setImageFile(file)
    setSelectedQrNote(decodedNote)
  }

  const saveQr = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return setError('Supabase chưa được cấu hình.')
    if (imageFile && selectedQrNote?.status !== 'found') return setError('Chỉ lưu được QR khi đọc được nội dung chuyển khoản. QR đang dùng vẫn được giữ nguyên.')
    if (!imageFile && !uploadedPath) return setError('Chọn ảnh QR cho khoản trả góp này.')
    setSaving(true)
    setError('')
    let imagePath = uploadedPath

    if (!imagePath && imageFile) {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      const userId = sessionData.session?.user.id
      if (sessionError || !userId) {
        setSaving(false)
        return setError('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
      }
      const extensionByType: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
      imagePath = `${userId}/${crypto.randomUUID()}.${extensionByType[imageFile.type]}`
      const { error: uploadError } = await supabase.storage.from('payment-qr').upload(imagePath, imageFile, {
        cacheControl: '31536000',
        contentType: imageFile.type,
        upsert: false,
      })
      if (uploadError) {
        setSaving(false)
        return setError('Không tải được ảnh QR. Hãy kiểm tra quyền truy cập và thử lại.')
      }
      setUploadedPath(imagePath)
    }

    const { error: saveError } = await supabase.rpc('update_installment_plan_qr', {
      p_plan_id: plan.id,
      p_qr_image_path: imagePath,
    })
    if (saveError) {
      setSaving(false)
      return setError('Không lưu được QR cho khoản này. Hãy thử lại.')
    }
    await onSaved()
    setImageFile(null)
    setUploadedPath('')
    setSaving(false)
  }

  return <form className="installment-qr-settings" onSubmit={saveQr}>
    <div className="installment-qr-preview-wrap">
      {(previewUrl || qrState.url) ? <img className="payment-settings-preview" src={previewUrl || qrState.url} alt={`Xem trước QR ${plan.name}`} /> : plan.payment_qr_image_path ? <div><p className="hint" role="status">QR đã được cấu hình nhưng chưa tải được ảnh xem trước.</p><button className="secondary-button" type="button" disabled={qrState.status === 'loading'} onClick={() => void onRefreshImage()}>{qrState.status === 'loading' ? 'Đang tải…' : 'Thử tải lại ảnh'}</button></div> : <p className="hint">Chưa có QR cho khoản này.</p>}
      {selectedQrNote?.status === 'found' ? <p className="installment-qr-transfer-note" role="note"><span>Nội dung chuyển khoản (đọc từ QR)</span><strong>{selectedQrNote.note}</strong></p> : plan.payment_qr_image_path ? <p className="installment-qr-transfer-note" role="note"><span>Nội dung chuyển khoản</span><strong>{qrTransferNoteLabel(transferNote)}</strong></p> : null}
      {previewUrl && <p className="hint">Ảnh xem trước chưa được áp dụng; QR hiện tại chỉ đổi sau khi lưu thành công.</p>}
      <div className="installment-transfer-details" aria-label="Số tiền được cài sẵn trong QR, chỉ xem"><div><span>Số tiền theo QR</span><strong>{formatVnd(installmentTransferAmount)}</strong></div></div>
    </div>
    <label className="payment-image-label">Ảnh QR cho {plan.name}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={(event) => void selectImage(event.target.files?.[0])} /></label>
    <button className="secondary-button" type="submit" disabled={saving || !imageFile || selectedQrNote?.status !== 'found'}>{saving ? 'Đang Lưu…' : 'Lưu QR Cho Khoản Này'}</button>
    {error && <NoticeDialog title="Không thể thiết lập QR" message={error} onClose={() => setError('')} />}
  </form>
}

function InstallmentQrDialog({ plan, imageUrl, transferNote, onRefreshImage, onClose }: { plan: InstallmentPlanWithQr | null; imageUrl: string; transferNote?: InstallmentQrNoteState; onRefreshImage: () => Promise<string>; onClose: () => void }) {
  const qrConfigured = Boolean(plan?.payment_qr_image_path)
  const [imageState, setImageState] = useState<QrDialogImageState>(imageUrl ? 'loading' : qrConfigured ? 'error' : 'unavailable')
  const [actionError, setActionError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null)
  const remaining = plan ? Math.max(0, plan.total_amount - plan.total_paid) : 0

  useEffect(() => {
    if (!imageUrl) {
      setImageState(qrConfigured ? 'error' : 'unavailable')
      return
    }
    setImageState('loading')
    const image = new Image()
    image.onload = () => setImageState('ready')
    image.onerror = () => setImageState('error')
    image.src = imageUrl
    return () => {
      image.onload = null
      image.onerror = null
    }
  }, [imageUrl, retryCount, qrConfigured])

  const fetchQrImage = async () => {
    let requestUrl = imageUrl
    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(requestUrl)
        if (!response.ok) throw new Error('QR download failed')
        return await response.blob()
      } catch (error) {
        lastError = error
        if (attempt === 0) {
          const refreshedUrl = await onRefreshImage()
          if (refreshedUrl) requestUrl = refreshedUrl
        }
      }
    }
    throw lastError ?? new Error('QR download failed')
  }

  const downloadQr = async () => {
    if (busyAction) return
    setBusyAction('download')
    setActionError('')
    try {
      const image = await fetchQrImage()
      const objectUrl = URL.createObjectURL(image)
      const extension = image.type === 'image/jpeg' ? 'jpg' : image.type === 'image/webp' ? 'webp' : 'png'
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `ShopeeLin-QR-Tra-Gop.${extension}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch {
      setActionError('Không tải được ảnh QR. Hãy thử lại hoặc mở ảnh QR riêng.')
    } finally {
      setBusyAction(null)
    }
  }

  const shareQr = async () => {
    if (busyAction || !supportsQrFileSharing()) return
    setBusyAction('share')
    setActionError('')
    try {
      const image = await fetchQrImage()
      const mimeType = image.type.startsWith('image/') ? image.type : 'image/png'
      const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png'
      const file = new File([image], `ShopeeLin-QR-Tra-Gop.${extension}`, { type: mimeType })
      if (!navigator.canShare({ files: [file] })) {
        setActionError('Thiết bị này không hỗ trợ chia sẻ ảnh QR. Hãy dùng nút tải ảnh QR.')
        return
      }
      await navigator.share({ files: [file], title: `QR thanh toán ${plan?.name ?? 'trả góp'}` })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setActionError('Không chia sẻ được ảnh QR. Hãy tải ảnh hoặc mở QR trên thiết bị khác.')
      }
    } finally {
      setBusyAction(null)
    }
  }

  const retryImage = async () => {
    setActionError('')
    const refreshedUrl = await onRefreshImage()
    if (refreshedUrl) {
      setImageState('loading')
      setRetryCount((count) => count + 1)
    } else {
      setImageState('error')
      setActionError('Không lấy được ảnh QR mới. Hãy thử lại sau.')
    }
  }

  const openImage = () => {
    if (imageUrl) window.open(imageUrl, '_blank', 'noopener,noreferrer')
  }
  const shareSupported = supportsQrFileSharing()
  const deviceHint = /Android/i.test(navigator.userAgent)
    ? 'Trên Android, Tải ảnh QR lưu tệp trong Tệp của tôi > Tải xuống; ảnh có thể không hiện trong Bộ sưu tập. Chọn Chia sẻ ảnh QR để mở menu chia sẻ, rồi chọn Ảnh/Photos nếu máy có tùy chọn này. Nếu ứng dụng ngân hàng không hỗ trợ chọn ảnh QR, hãy mở ShopeeLin trên thiết bị khác để quét.'
    : 'Trên điện thoại, Chia sẻ ảnh QR sẽ mở menu ứng dụng nhận ảnh nếu thiết bị hỗ trợ. Ứng dụng ngân hàng có thể không hỗ trợ chọn ảnh QR; khi đó hãy mở ShopeeLin trên thiết bị khác để quét.'

  return <QrDialogShell
    title={`Thanh Toán · ${plan?.name ?? 'Trả Góp'}`}
    imageState={imageState}
    imageUrl={imageUrl}
    imageAlt={`Ảnh QR thanh toán ${plan?.name ?? 'trả góp'}`}
    imageMessage={imageState === 'loading' ? 'Đang tải ảnh QR…' : imageState === 'error' ? qrConfigured ? 'QR đã được cấu hình nhưng hiện không lấy được ảnh. Hãy thử tải lại.' : 'Không tải được ảnh QR. Bạn có thể tải lại hoặc mở ảnh QR riêng.' : imageState === 'unavailable' ? 'Khoản này chưa có ảnh QR thanh toán.' : undefined}
    onImageError={() => setImageState('error')}
    deviceHint={deviceHint}
    details={[
      { label: 'Còn lại của khoản này', value: formatVnd(remaining) },
      { label: 'Số tiền theo QR (cố định)', value: formatVnd(installmentTransferAmount) },
      ...(qrConfigured ? [{ label: 'Nội dung chuyển khoản', value: qrTransferNoteLabel(transferNote) }] : []),
    ]}
    warning={installmentQrOverageWarning(remaining)}
    note={actionError || 'Sau khi chuyển khoản xong, hãy thông báo cho bé Kịt để xác nhận thanh toán nhé 😘'}
    downloadAction={imageUrl ? { label: busyAction === 'download' ? 'Đang tải ảnh…' : 'Tải ảnh QR', disabled: busyAction !== null, onClick: () => void downloadQr() } : undefined}
    shareAction={imageUrl && shareSupported ? { label: busyAction === 'share' ? 'Đang chia sẻ…' : 'Chia sẻ ảnh QR', disabled: busyAction !== null, hint: 'Mở menu chia sẻ của thiết bị', onClick: () => void shareQr() } : undefined}
    retryAction={imageState === 'error' || (qrConfigured && imageState === 'unavailable') ? { label: 'Thử tải lại', disabled: busyAction !== null, onClick: () => void retryImage() } : undefined}
    openImageAction={imageUrl && (imageState === 'error' || Boolean(actionError)) ? { label: 'Mở ảnh QR', onClick: openImage } : undefined}
    onClose={onClose}
  />
}

function supportsQrFileSharing() {
  if (typeof window === 'undefined' || !window.isSecureContext || typeof File === 'undefined') return false
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false
  try {
    return navigator.canShare({ files: [new File([], 'ShopeeLin-QR.png', { type: 'image/png' })] })
  } catch {
    return false
  }
}

function ReportsPanel({orders,allocations,plans,cycles,outstanding,dataLoadedAt,onUpdated}:{orders:Order[];allocations:OrderPaymentAllocation[];plans:InstallmentPlan[];cycles:any[];outstanding:number;dataLoadedAt:Date|null;onUpdated:()=>Promise<void>}){
  const [showSendConfirmation, setShowSendConfirmation] = useState(false)
  const [notice, setNotice] = useState('')
  const [sendToAdmin, setSendToAdmin] = useState(true)
  const [sendToViewer, setSendToViewer] = useState(true)
  const selectedRecipients = [
    ...(sendToAdmin ? ['Admin'] : []),
    ...(sendToViewer ? ['Bé Lin'] : []),
  ]
  const outstandingCycles = cycles
    .map((cycle) => ({
      cycle,
      amount: summarizeOrderPaymentsByCycle(orders, allocations, [cycle.id]).unpaidAmount,
    }))
    .filter(({ amount }) => amount > 0)
    .sort((left, right) => right.cycle.starts_on.localeCompare(left.cycle.starts_on))
  const activePlans = plans.filter((plan) => plan.total_amount > plan.total_paid)
  const reportTimestamp = dataLoadedAt ? new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(dataLoadedAt) : 'chưa tải được số liệu'
  const appLink = new URL(window.location.href)
  appLink.searchParams.set('tab', 'installments')

  const toggleClose = async (cycle: { id: string; status: string }) => {
    if (!supabase) return
    const { error } = await supabase.rpc(cycle.status === 'closed' ? 'reopen_billing_cycle' : 'close_billing_cycle', { p_cycle_id: cycle.id })
    if (error) {
      setNotice('Không thể khóa hoặc mở khóa kỳ sổ. Hãy kiểm tra trạng thái kỳ rồi thử lại.')
      return
    }
    await onUpdated()
  }

  const confirmSend = () => {
    setShowSendConfirmation(false)
    setNotice('Chức năng gửi email chưa được cấu hình. Báo cáo chưa được gửi.')
  }

  return <>
    <section className="content-stack new-report-page">
      <div className="page-heading"><div><p className="eyebrow">Admin · New Report</p><h2>Báo Cáo</h2></div></div>
      <section className="new-report-shell" aria-label="Bản xem trước email báo cáo">
        <div className="new-report-meta">
          <div><span>Người nhận</span><strong>{selectedRecipients.length ? selectedRecipients.join(' · ') : 'Chưa chọn'}</strong></div>
          <div><span>Nội dung email</span><strong>Bản xem trước chính xác</strong></div>
        </div>
        <article className="new-report-email">
          <h3>ShopeeLin · Báo cáo dư nợ</h3>
          <p className="new-report-timestamp">Số liệu đã tải lúc {reportTimestamp}</p>

          <section className="new-report-shopee" aria-labelledby="report-shopee-heading">
            <span id="report-shopee-heading">Tổng dư nợ Shopee chưa thanh toán</span>
            <strong>{formatVnd(outstanding)}</strong>
          </section>

          <section className="new-report-section" aria-labelledby="report-cycles-heading">
            <h4 id="report-cycles-heading">Các kỳ Shopee còn dư nợ</h4>
            {outstandingCycles.length > 0 ? <ul className="new-report-cycle-list">
              {outstandingCycles.map(({ cycle, amount }) => <li key={cycle.id}>
                <span>{cycleDisplay(cycle)}</span><strong>{formatVnd(amount)}</strong>
              </li>)}
            </ul> : <p className="new-report-empty">Hiện không còn kỳ Shopee nào có dư nợ.</p>}
          </section>

          <section className="new-report-section new-report-installments" aria-labelledby="report-installments-heading">
            <h4 id="report-installments-heading">Các khoản trả góp còn dư nợ</h4>
            {activePlans.length > 0 ? <div className="new-report-plan-list">
              {activePlans.map((plan) => {
                const remaining = Math.max(0, plan.total_amount - plan.total_paid)
                const progress = plan.total_amount > 0
                  ? Math.min(100, Math.round((plan.total_paid / plan.total_amount) * 100))
                  : 0
                return <article className="new-report-plan" key={plan.id}>
                  <strong className="new-report-plan-name">{plan.name}</strong>
                  <div className="new-report-plan-summary">
                    <span>Tổng góp: {formatVnd(plan.total_amount)}</span>
                    <span>Đã góp: {formatVnd(plan.total_paid)}</span>
                    <strong>Còn lại: {formatVnd(remaining)}</strong>
                  </div>
                  <div className="new-report-progress" role="progressbar" aria-label={`Đã góp ${plan.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={`Đã góp ${formatVnd(plan.total_paid)} trên tổng ${formatVnd(plan.total_amount)}`}>
                    <span style={{ width: `${progress}%` }} />
                  </div>
                </article>
              })}
            </div> : <p className="new-report-empty">Hiện không còn khoản trả góp nào có dư nợ.</p>}
          </section>

          <a className="new-report-app-link" href={appLink.toString()} target="_blank" rel="noreferrer">Mở ShopeeLin để xem chi tiết</a>
        </article>
        <fieldset className="new-report-recipient-options">
          <legend>Gửi đến</legend>
          <label className="new-report-recipient-toggle">
            <span>Admin</span>
            <input type="checkbox" role="switch" aria-label="Gửi báo cáo cho Admin" checked={sendToAdmin} onChange={(event) => setSendToAdmin(event.target.checked)} />
          </label>
          <label className="new-report-recipient-toggle">
            <span>Viewer · Bé Lin</span>
            <input type="checkbox" role="switch" aria-label="Gửi báo cáo cho Viewer, Bé Lin" checked={sendToViewer} onChange={(event) => setSendToViewer(event.target.checked)} />
          </label>
          {selectedRecipients.length === 0 && <p className="new-report-recipient-error" role="status">Chọn ít nhất một người nhận.</p>}
        </fieldset>
        <div className="new-report-actions">
          <button className="primary-button" type="button" disabled={selectedRecipients.length === 0} onClick={() => setShowSendConfirmation(true)}>Gửi Báo Cáo</button>
          <p>Chức năng gửi email chưa được cấu hình. Bấm nút để xem bước xác nhận; email sẽ không được gửi.</p>
        </div>
      </section>
      {cycles.length > 0 && <details className="new-report-cycle-management">
        <summary>Quản lý kỳ sổ</summary>
        <ul>
          {cycles.map((cycle) => <li key={cycle.id}>
            <span>{cycleDisplay(cycle)} · {cycle.status === 'closed' ? 'Đã khóa' : 'Đang mở'}</span>
            <button className="secondary-button" type="button" onClick={() => void toggleClose(cycle)}>{cycle.status === 'closed' ? 'Mở khóa' : 'Khóa kỳ'}</button>
          </li>)}
        </ul>
      </details>}
    </section>
    {showSendConfirmation && <Dialog title="Xác nhận gửi báo cáo" onClose={() => setShowSendConfirmation(false)}>
      <div className="form-stack new-report-confirmation">
        <p>Báo cáo sẽ được gửi đến:</p>
        <ul className="new-report-recipient-list" aria-label="Danh sách người nhận">
          {selectedRecipients.map((recipient) => <li key={recipient}>{recipient}</li>)}
        </ul>
        <p>Số liệu chốt lúc {reportTimestamp}.</p>
        <p className="new-report-send-blocked" role="status">Gửi email chưa được cấu hình. Xác nhận bên dưới chỉ đóng hộp thoại; không có email nào được gửi.</p>
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={() => setShowSendConfirmation(false)}>Hủy</button>
          <button className="primary-button" type="button" onClick={confirmSend}>Gửi Báo Cáo</button>
        </div>
      </div>
    </Dialog>}
    {notice && <NoticeDialog message={notice} onClose={() => setNotice('')} />}
  </>
}

function PaymentCard({ imageUrl, note, transferAmount, transferContent, title = 'Thanh toán', onClose }: { imageUrl: string; note: string; transferAmount?: number; transferContent?: string; title?: string; onClose: () => void }) {
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')

  const downloadQr = async () => {
    if (!imageUrl || downloading) return
    setDownloading(true)
    setDownloadError('')
    try {
      const response = await fetch(imageUrl)
      if (!response.ok) throw new Error('QR download failed')
      const image = await response.blob()
      const objectUrl = URL.createObjectURL(image)
      const link = document.createElement('a')
      link.href = objectUrl
      const extension = image.type === 'image/jpeg' ? 'jpg' : image.type === 'image/webp' ? 'webp' : 'png'
      link.download = `ShopeeLin-QR-Thanh-Toan.${extension}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch {
      setDownloadError('Không thể tải ảnh QR. Bạn có thể mở ảnh riêng rồi chọn lưu, hoặc dùng thiết bị khác để quét.')
    } finally {
      setDownloading(false)
    }
  }

  return <Dialog title={title} onClose={onClose}>
    <div className="payment-card">
      {imageUrl ? <img src={imageUrl} alt={transferAmount !== undefined ? 'Ảnh QR thanh toán trả góp' : 'Ảnh QR thanh toán'} /> : <p className="form-message">Chưa có ảnh QR thanh toán.</p>}
      {transferAmount !== undefined && <div className="installment-transfer-details" aria-label="Thông tin chuyển khoản, chỉ xem"><div><span>Số tiền</span><strong>{formatVnd(transferAmount)}</strong></div><div><span>Nội dung chuyển khoản</span><strong>{transferContent}</strong></div></div>}
      {imageUrl && <div className="payment-qr-actions"><button className="secondary-button" type="button" onClick={() => void downloadQr()} disabled={downloading}><Download size={17} aria-hidden="true" />{downloading ? 'Đang tải ảnh QR…' : 'Tải ảnh QR'}</button><p>Trên điện thoại, lưu ảnh rồi chọn ảnh đó trong mục quét QR của ứng dụng ngân hàng.</p></div>}
      {downloadError && <p className="form-message" role="alert">{downloadError} <a href={imageUrl} target="_blank" rel="noopener noreferrer">Mở ảnh QR trong tab mới</a></p>}
      <p className="payment-note">{note}</p>
    </div>
  </Dialog>
}

function NoticeDialog({ message, onClose, title = 'Thông Báo' }: { message: string; onClose: () => void; title?: string }) {
  return <Dialog title={title} onClose={onClose}><div className="form-stack"><p role="alert">{message}</p><button className="primary-button" type="button" onClick={onClose}>Đóng</button></div></Dialog>
}

function AppToast({ message, tone, onClose }: { message: string; tone: 'success' | 'error'; onClose: () => void }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const timer = window.setTimeout(() => closeRef.current(), 5000)
    return () => window.clearTimeout(timer)
  }, [message])
  return <div className={`app-toast app-toast--${tone}`} role={tone === 'error' ? 'alert' : 'status'} aria-live={tone === 'error' ? 'assertive' : 'polite'} aria-atomic="true">
    <span>{message}</span>
    <button type="button" aria-label="Đóng thông báo" onClick={onClose}><X size={18} /></button>
  </div>
}

function Dialog({ title, children, onClose, className, closeIcon = false }: { title: string; children: React.ReactNode; onClose: () => void; className?: string; closeIcon?: boolean }) {
  return <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}><section className={`dialog ${className ?? ''}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><h2>{title}</h2>{closeIcon ? <button className="dialog-close-icon" type="button" aria-label="Đóng" title="Đóng" onClick={onClose}><X size={18} aria-hidden="true" /></button> : <button className="text-button" onClick={onClose}>Đóng</button>}</div>{children}</section></div>
}

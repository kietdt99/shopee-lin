export type Role = 'admin' | 'viewer'
export type OrderStatus = 'unpaid' | 'paid' | 'cancelled'

type OrderItemSnapshotItem = {
  name: string
  variant: string | null
  quantity: number
}

export type OrderItemSnapshot =
  | { schemaVersion: 1; items: OrderItemSnapshotItem[] }
  | { schemaVersion: 2; items: Array<OrderItemSnapshotItem & { image_url?: string }> }

export type Profile = {
  id: string
  email: string
  full_name: string
  role: Role
  avatar_path?: string | null
}

export type Order = {
  id: string
  placed_at: string
  description: string
  notes?: string | null
  shopee_order_url: string | null
  amount: number
  status: OrderStatus
  billing_cycle_id: string | null
  deleted_at: string | null
  item_snapshot?: OrderItemSnapshot | null
}

export type ShopeeOrderOcrItem = {
  name: string
  variant: string | null
  quantity: number
}

export type ShopeeOrderOcrMapping = {
  description: string | null
  deliveryDate: string | null
  payableAmountVnd: number | null
  items: ShopeeOrderOcrItem[] | null
  ambiguous: {
    deliveryDate: boolean
    payableAmountVnd: boolean
    items: boolean
  }
}

export type Payment = {
  id: string
  paid_at: string
  amount: number
  note: string | null
}

export type PaymentSettings = {
  singleton: boolean
  note: string
  qr_image_path: string | null
  installment_qr_image_path: string | null
  updated_at: string
  updated_by: string | null
}

export type InstallmentPlan = {
  id: string
  name: string
  total_amount: number
  total_paid: number
}


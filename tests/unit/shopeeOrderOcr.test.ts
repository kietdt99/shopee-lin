import { describe, expect, it } from 'vitest'
import { mapShopeeOrderOcrText } from '../../src/lib/shopeeOrderOcr'

describe('mapShopeeOrderOcrText', () => {
  it('maps a synthetic Shopee delivered-order layout with wrapped items and exact payable total', () => {
    const result = mapShopeeOrderOcrText(`Shopee\nCửa hàng: Shop Hoa Nắng\nĐơn hàng đã giao thành công\n19/11/2026 20:15\n\nÁo thun cotton nữ form rộng\nMàu kem, chất liệu cotton\nPhân loại hàng: Kem, size L\n189.000 đ\nx2\n\nBình giữ nhiệt inox 750ml\nPhân loại hàng: Màu xanh\n150.000 đ\nx1\nTổng tiền hàng 528.000 đ\nVoucher của Shop -20.000 đ\nPhí vận chuyển 10.000 đ\nThành tiền\n528.000 đ`)

    expect(result).toEqual({
      description: 'Áo thun cotton nữ form rộng Màu kem, chất liệu cotton (Kem, size L) ×2; Bình giữ nhiệt inox 750ml (Màu xanh) ×1',
      deliveryDate: '2026-11-19',
      payableAmountVnd: 528000,
      items: [
        { name: 'Áo thun cotton nữ form rộng Màu kem, chất liệu cotton', variant: 'Kem, size L', quantity: 2 },
        { name: 'Bình giữ nhiệt inox 750ml', variant: 'Màu xanh', quantity: 1 },
      ],
      ambiguous: { deliveryDate: false, payableAmountVnd: false, items: false },
    })
  })

  it('does not infer delivery date from order date or undelivered status', () => {
    const result = mapShopeeOrderOcrText('Ngày đặt hàng: 18/11/2026\nĐang vận chuyển\nThành tiền 100.000 đ\nTên sản phẩm: Hàng mẫu\nx1')
    expect(result.deliveryDate).toBeNull()
    expect(result.ambiguous.deliveryDate).toBe(false)
  })

  it('flags conflicting delivered dates and payable totals for manual review', () => {
    const result = mapShopeeOrderOcrText('Đơn hàng đã giao thành công: 19/11/2026\nĐã nhận hàng 20/11/2026\nThành tiền 528.000 đ\nTổng thanh toán 538.000 đ\nTên sản phẩm: Hàng mẫu\nx1')
    expect(result.deliveryDate).toBeNull()
    expect(result.payableAmountVnd).toBeNull()
    expect(result.ambiguous).toEqual({ deliveryDate: true, payableAmountVnd: true, items: false })
  })

  it('uses the exact Thành tiền label and ignores voucher, shipping and merchandise totals', () => {
    const result = mapShopeeOrderOcrText('Tổng tiền hàng 700.000 đ\nVoucher -100.000 đ\nPhí vận chuyển 20.000 đ\nThành tiền\n620.000 đ')
    expect(result.payableAmountVnd).toBe(620000)
    expect(result.ambiguous.payableAmountVnd).toBe(false)
  })

  it('leaves unsafe, non-positive, missing and unlabeled amounts unmapped', () => {
    for (const text of ['Thành tiền 0 đ', 'Thành tiền 9,007,199,254,740,992 đ', 'Voucher 125.000 đ']) {
      expect(mapShopeeOrderOcrText(text).payableAmountVnd).toBeNull()
    }
  })

  it('does not create item snapshots when quantity or an identifiable product title is missing', () => {
    expect(mapShopeeOrderOcrText('Áo thun cotton\nPhân loại hàng: Đỏ\n189.000 đ').items).toBeNull()
    expect(mapShopeeOrderOcrText('Cửa hàng: Shop Hoa Nắng\n189.000 đ\nx1').items).toBeNull()
  })
})

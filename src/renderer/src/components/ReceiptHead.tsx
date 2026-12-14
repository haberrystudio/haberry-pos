import type { JSX } from 'react'
import { receiptOptions } from '../lib/receipt'

export interface ShopInfo {
  name: string
  address?: string | null
  phone1?: string | null
  receipt_footer?: string | null
}

/**
 * The shop block at the top of every printed slip.
 *
 * Which lines appear is the shopkeeper's choice, not ours. Some print their
 * own pre-headed rolls and want the name left off; some would rather not put a
 * phone number on a receipt that goes out with a debt.
 */
export function ReceiptHead({ shop }: { shop: ShopInfo }): JSX.Element | null {
  const o = receiptOptions()
  const name = o.showName && shop.name ? shop.name : null
  const address = o.showAddress && shop.address ? shop.address : null
  const phone = o.showPhone && shop.phone1 ? shop.phone1 : null

  if (!name && !address && !phone) return null

  return (
    <>
      {name ? <div className="rc-shop">{name}</div> : null}
      {address ? <div className="rc-center rc-sm">{address}</div> : null}
      {phone ? <div className="rc-center rc-sm">Ph: {phone}</div> : null}
    </>
  )
}

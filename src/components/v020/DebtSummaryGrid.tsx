import type { ReactNode } from 'react'
import './DebtSummaryGrid.css'

export type DebtSummaryGridProps = {
  children: ReactNode
}

/** Layout-only wrapper for caller-provided summary cards. */
export function DebtSummaryGrid({ children }: DebtSummaryGridProps) {
  return <div className="v020-debt-summary-grid">{children}</div>
}

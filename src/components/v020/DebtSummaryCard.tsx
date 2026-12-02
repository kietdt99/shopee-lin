import { useId } from 'react'
import './v020-presentation.css'

export type DebtSummaryCardProps = {
  title: string
  amountLabel: string
  supportingText?: string
  actionLabel?: string
  actionDisabled?: boolean
  actionDisabledReason?: string
  variant?: 'featured' | 'standard'
  onAction?: () => void
}

/**
 * Presentation-only summary card. The caller owns balance selection, formatting,
 * role checks, availability rules, and the action's business behavior.
 */
export function DebtSummaryCard({
  title,
  amountLabel,
  supportingText,
  actionLabel,
  actionDisabled = false,
  actionDisabledReason,
  variant = 'standard',
  onAction,
}: DebtSummaryCardProps) {
  const supportingTextId = useId()
  const disabledReasonId = useId()
  const actionIsDisabled = actionDisabled || !onAction

  return (
    <article className={`v020-debt-card v020-debt-card--${variant}`} aria-describedby={supportingText ? supportingTextId : undefined}>
      <div className="v020-debt-card__content">
        <h2 className="v020-debt-card__title">{title}</h2>
        <p className="v020-debt-card__amount">{amountLabel}</p>
        {supportingText && <p className="v020-debt-card__support" id={supportingTextId}>{supportingText}</p>}
        {actionLabel && actionIsDisabled && actionDisabledReason && (
          <p className="v020-debt-card__disabled-reason" id={disabledReasonId}>{actionDisabledReason}</p>
        )}
      </div>
      {actionLabel && (
        <button
          className="v020-debt-card__action"
          type="button"
          disabled={actionIsDisabled}
          aria-describedby={actionIsDisabled && actionDisabledReason ? disabledReasonId : undefined}
          onClick={onAction}
        >
          {actionLabel}
        </button>
      )}
    </article>
  )
}

import { useId, type ReactNode } from 'react'
import './v020-presentation.css'

export type DebtSummaryCardProps = {
  title: string
  amountLabel: string
  supportingText?: string
  icon?: ReactNode
  progress?: { value: number; label: string; detail: string }
  actionLabel?: string
  actionDisabled?: boolean
  actionDisabledReason?: string
  variant?: 'featured' | 'standard' | 'installment'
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
  icon,
  progress,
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
        <div className="v020-debt-card__heading">
          {icon && <span className="v020-debt-card__icon" aria-hidden="true">{icon}</span>}
          <h2 className="v020-debt-card__title">{title}</h2>
        </div>
        <p className="v020-debt-card__amount">{amountLabel}</p>
        {supportingText && <p className="v020-debt-card__support" id={supportingTextId}>{supportingText}</p>}
        {progress && <div className="v020-debt-card__progress">
          <div className="v020-debt-card__progress-copy"><span>{progress.label}</span><strong>{progress.detail}</strong></div>
          <div className="v020-debt-card__progress-track" role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.max(0, progress.value))} aria-valuetext={progress.detail}>
            <span style={{ width: `${Math.min(100, Math.max(0, progress.value))}%` }} />
          </div>
        </div>}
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

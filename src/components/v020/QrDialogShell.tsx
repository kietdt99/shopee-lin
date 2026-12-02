import { useId } from 'react'
import { X } from 'lucide-react'
import './v020-presentation.css'

export type QrDialogImageState = 'loading' | 'ready' | 'error' | 'unavailable'

export type QrDialogAction = {
  label: string
  disabled?: boolean
  hint?: string
  onClick: () => void
}

export type QrDialogShellProps = {
  title: string
  imageState: QrDialogImageState
  imageUrl?: string | null
  imageAlt: string
  imageMessage?: string
  onImageError?: () => void
  note?: string
  /** Caller-provided read-only label/value. The shell does not infer payment semantics. */
  detail?: { label: string; value: string }
  /** Multiple caller-provided values for cases such as balance vs fixed QR amount. */
  details?: Array<{ label: string; value: string }>
  downloadAction?: QrDialogAction
  shareAction?: QrDialogAction
  retryAction?: QrDialogAction
  openImageAction?: QrDialogAction
  onClose: () => void
}

/**
 * Shared visual dialog shell. The caller owns image retrieval, capability checks,
 * action behavior, payment meaning, and focus lifecycle in its dialog manager.
 */
export function QrDialogShell({
  title,
  imageState,
  imageUrl,
  imageAlt,
  imageMessage,
  onImageError,
  note,
  detail,
  details,
  downloadAction,
  shareAction,
  retryAction,
  openImageAction,
  onClose,
}: QrDialogShellProps) {
  const titleId = useId()
  const hasImage = imageState === 'ready' && Boolean(imageUrl)
  const detailRows = details ?? (detail ? [detail] : [])

  return (
    <div className="v020-qr-backdrop">
      <section className="v020-qr-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="v020-qr-dialog__header">
          <h2 id={titleId}>{title}</h2>
          <button className="v020-qr-dialog__close" type="button" aria-label="Đóng" title="Đóng" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="v020-qr-dialog__body">
          {hasImage ? (
            <img className="v020-qr-dialog__image" src={imageUrl ?? undefined} alt={imageAlt} onError={onImageError} />
          ) : (
            <p className="v020-qr-dialog__image-state" role={imageState === 'error' ? 'alert' : 'status'} aria-live="polite">
              {imageMessage ?? ''}
            </p>
          )}

          {detailRows.map((item) => <dl className="v020-qr-dialog__detail" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </dl>)}
          {note && <p className="v020-qr-dialog__note">{note}</p>}

          {(downloadAction || shareAction || retryAction || openImageAction) && (
            <div className="v020-qr-dialog__actions">
              {downloadAction && <ActionButton action={downloadAction} />}
              {shareAction && <ActionButton action={shareAction} />}
              {retryAction && <ActionButton action={retryAction} />}
              {openImageAction && <ActionButton action={openImageAction} />}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function ActionButton({ action }: { action: QrDialogAction }) {
  return (
    <div className="v020-qr-dialog__action-wrap">
      <button className="v020-qr-dialog__action" type="button" disabled={action.disabled} onClick={action.onClick}>
        {action.label}
      </button>
      {action.hint && <span className="v020-qr-dialog__action-hint">{action.hint}</span>}
    </div>
  )
}

import { useEffect, useId, useRef } from 'react'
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
  warning?: string
  deviceHint?: string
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
 * Shared dialog shell. The caller owns image retrieval, capability checks,
 * action behavior, and payment meaning; this shell owns keyboard and focus lifecycle.
 */
export function QrDialogShell({
  title,
  imageState,
  imageUrl,
  imageAlt,
  imageMessage,
  onImageError,
  note,
  warning,
  deviceHint,
  detail,
  details,
  downloadAction,
  shareAction,
  retryAction,
  openImageAction,
  onClose,
}: QrDialogShellProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const hasImage = imageState === 'ready' && Boolean(imageUrl)
  const detailRows = details ?? (detail ? [detail] : [])

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const dialog = dialogRef.current
      if (!dialog) return
      const focusableElements = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getAttribute('aria-hidden') !== 'true')
      if (focusableElements.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }

      const firstElement = focusableElements[0]
      const lastElement = focusableElements[focusableElements.length - 1]
      const activeElement = document.activeElement
      if (!dialog.contains(activeElement)) {
        event.preventDefault()
        const nextElement = event.shiftKey ? lastElement : firstElement
        nextElement.focus()
      } else if (event.shiftKey && activeElement === firstElement) {
        event.preventDefault()
        lastElement.focus()
      } else if (!event.shiftKey && activeElement === lastElement) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      const previousFocus = previousFocusRef.current
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [])

  return (
    <div className="v020-qr-backdrop" role="presentation">
      <section ref={dialogRef} className="v020-qr-dialog" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby={titleId}>
        <header className="v020-qr-dialog__header">
          <h2 id={titleId}>{title}</h2>
          <button ref={closeButtonRef} className="v020-qr-dialog__close" type="button" aria-label="Đóng" title="Đóng" onClick={onClose}>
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

          {deviceHint && <p className="v020-qr-dialog__device-hint" role="note">{deviceHint}</p>}
          {detailRows.map((item) => <dl className="v020-qr-dialog__detail" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </dl>)}
          {warning && <p className="v020-qr-dialog__warning" role="status">{warning}</p>}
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

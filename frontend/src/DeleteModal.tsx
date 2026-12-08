// Figma "06 - Delete Model · Confirm".
import { useEffect, useState } from 'react'
import { deleteModel, formatSize, type Model } from './lib/api'
import { Icon, btn } from './ui'

export default function DeleteModal({ model, onClose }: { model: Model; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await deleteModel(model.id)
      location.hash = '#/'
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-desc"
        className="flex w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex flex-col gap-4 px-6 pt-7 pb-6">
          <span className="flex size-12 items-center justify-center rounded-full bg-danger/14 text-danger">
            <Icon name="alert-triangle" className="size-6" />
          </span>
          <div className="flex flex-col gap-2">
            <h2 id="delete-title" className="text-lg leading-6 font-semibold">
              Delete this model?
            </h2>
            <p id="delete-desc" className="text-sm text-muted">
              “{model.name}” will be permanently removed from your library, including the 3D file and its thumbnail.
              This can’t be undone.
            </p>
          </div>
          <div className="flex items-center gap-2.5 rounded-lg border border-line bg-bg px-3 py-2.5">
            <Icon name="file" className="size-[18px] text-muted" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{model.original_filename}</span>
            <span className="font-mono text-xs text-muted">{formatSize(model.size_bytes)}</span>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          <button className={`${btn.base} ${btn.secondary}`} onClick={onClose} disabled={busy} autoFocus>
            Cancel
          </button>
          <button className={`${btn.base} ${btn.danger}`} onClick={confirm} disabled={busy}>
            <Icon name="trash" />
            {busy ? 'Deleting…' : 'Delete Model'}
          </button>
        </div>
      </div>
    </div>
  )
}

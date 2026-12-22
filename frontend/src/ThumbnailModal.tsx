// Change the thumbnail of a model. No Figma frame; follows the look of "02B - Preview & Confirmar".
import { useEffect, useRef, useState } from 'react'
import { replaceThumbnail, type Model } from './lib/api'
import { photoThumbnail } from './lib/three'
import { Icon, btn } from './ui'

export default function ThumbnailModal({
  model,
  renderView,
  onClose,
  onSaved,
}: {
  model: Model
  renderView: () => Promise<Blob>
  onClose: () => void
  onSaved: (model: Model) => void
}) {
  const [image, setImage] = useState<{ blob: Blob; url: string; photo: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function show(make: Promise<Blob>, photo: boolean) {
    setError('')
    try {
      const blob = await make
      setImage({ blob, url: URL.createObjectURL(blob), photo })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  useEffect(() => void show(renderView(), false), [])
  useEffect(() => () => void (image && URL.revokeObjectURL(image.url)), [image])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function save() {
    if (!image) return
    setBusy(true)
    setError('')
    try {
      onSaved(await replaceThumbnail(model.id, image.blob))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="thumbnail-title"
        className="flex max-h-full w-full max-w-[480px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex items-start justify-between border-b border-line py-5 pr-4 pl-6">
          <div>
            <h2 id="thumbnail-title" className="text-lg leading-6 font-semibold">
              Change thumbnail
            </h2>
            <p className="mt-1 text-xs text-muted">Use the angle you left the model at, or a photo of the printed part.</p>
          </div>
          <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onClose} disabled={busy} aria-label="Close">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto p-6">
          <div className="aspect-[16/10] shrink-0 overflow-hidden rounded-xl border border-line bg-thumb">
            {image && <img src={image.url} alt="New thumbnail" className="size-full object-contain" />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              className={`${btn.base} ${image && !image.photo ? btn.soft : btn.secondary} px-2`}
              aria-pressed={!!image && !image.photo}
              onClick={() => show(renderView(), false)}
              disabled={busy}
            >
              <Icon name="wireframe" className="size-[18px]" />
              Current View
            </button>
            <button
              className={`${btn.base} ${image?.photo ? btn.soft : btn.secondary} px-2`}
              aria-pressed={!!image?.photo}
              onClick={() => input.current?.click()}
              disabled={busy}
            >
              <Icon name="image" className="size-[18px]" />
              Choose Photo
            </button>
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) show(photoThumbnail(file), true)
              e.target.value = '' // lets the same photo be picked again
            }}
          />
          {image?.photo && <p className="text-xs text-muted">The center of the photo is used.</p>}
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-line bg-surface px-6 py-4">
          <button className={`${btn.base} ${btn.secondary}`} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={`${btn.base} ${btn.primary}`} onClick={save} disabled={!image || busy}>
            <Icon name="check" />
            {busy ? 'Saving…' : 'Save Thumbnail'}
          </button>
        </div>
      </div>
    </div>
  )
}

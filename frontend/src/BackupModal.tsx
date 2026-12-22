// Backup & restore of the whole library. No Figma frame; follows the look of "06 - Delete Model · Confirm".
import { useEffect, useRef, useState } from 'react'
import { backupUrl, formatSize, restoreBackup, type Restored } from './lib/api'
import { Icon, btn } from './ui'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export default function BackupModal({ onClose, onRestored }: { onClose: () => void; onRestored: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<Restored | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function restore() {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      setDone(await restoreBackup(file))
      onRestored()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-scrim p-4 backdrop-blur-[6px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-title"
        className="flex max-h-full w-full max-w-[480px] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_color-mix(in_srgb,var(--color-shadow)_55%,transparent)]"
      >
        <div className="flex items-start justify-between border-b border-line py-5 pr-4 pl-6">
          <h2 id="backup-title" className="text-lg leading-6 font-semibold">
            Backup &amp; restore
          </h2>
          <button className={`${btn.base} ${btn.ghost} size-8 px-0`} onClick={onClose} disabled={busy} aria-label="Close" autoFocus>
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="flex flex-col gap-6 overflow-y-auto p-6">
          <section className="flex flex-col items-start gap-3">
            <div>
              <h3 className="text-sm font-medium">Download a backup</h3>
              <p className="mt-1 text-sm text-muted">
                One .zip with everything: models, thumbnails, G-code files, folders, print settings and costs. Keep it on
                another device.
              </p>
            </div>
            <a href={backupUrl} download className={`${btn.base} ${btn.primary}`}>
              <Icon name="download" />
              Download Backup
            </a>
          </section>

          <section className="flex flex-col items-start gap-3 border-t border-line pt-6">
            <div>
              <h3 className="text-sm font-medium">Restore from a backup</h3>
              <p className="mt-1 text-sm text-muted">
                Replaces the whole library with the one in the .zip. The current library is not deleted: it is moved to a
                separate folder on the server.
              </p>
            </div>
            <input
              ref={input}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null)
                setError('')
                setDone(null)
                e.target.value = '' // lets the same file be picked again
              }}
            />
            {!file || done ? (
              <button className={`${btn.base} ${btn.secondary}`} onClick={() => input.current?.click()}>
                <Icon name="upload" />
                Choose Backup File
              </button>
            ) : (
              <>
                <div className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-bg px-3 py-2.5">
                  <Icon name="file" className="size-[18px] text-muted" />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{file.name}</span>
                  <span className="font-mono text-xs text-muted">{formatSize(file.size)}</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button className={`${btn.base} ${btn.secondary}`} onClick={() => setFile(null)} disabled={busy}>
                    Cancel
                  </button>
                  <button className={`${btn.base} ${btn.danger}`} onClick={restore} disabled={busy}>
                    {busy ? 'Restoring…' : 'Replace Library'}
                  </button>
                </div>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}
            {done && (
              <div role="status" className="flex flex-col gap-1 text-sm">
                <p>
                  Restored {plural(done.models, 'model')} and {plural(done.gcodes, 'G-code file')}.
                </p>
                {done.missing > 0 && (
                  <p className="text-red-400">{plural(done.missing, 'file')} listed in the catalog were not in the backup.</p>
                )}
                <p className="text-muted">
                  Previous library: <span className="font-mono text-xs break-all">{done.previous}</span>
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

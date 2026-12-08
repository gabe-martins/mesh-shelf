// Figma "01 - Galeria Principal" (lg+) and "04 - Responsivo Mobile" (below lg).
import { useEffect, useRef, useState } from 'react'
import { formatDate, formatSize, listModels, thumbUrl, type Format, type Model } from './lib/api'
import { Badge, Icon, Logo, ThemeToggle, btn } from './ui'
import UploadModal from './UploadModal'

const FILTERS: [label: string, value: Format | null][] = [
  ['All', null],
  ['.STL', 'stl'],
  ['.3MF', '3mf'],
]

export default function Gallery() {
  const [models, setModels] = useState<Model[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<Format | null>(null)
  const [uploading, setUploading] = useState(false)
  const search = useRef<HTMLInputElement>(null)

  const refresh = () =>
    listModels()
      .then(setModels)
      .catch((e: Error) => setError(e.message))
  useEffect(() => {
    refresh()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        search.current?.focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  // shortcut: filtering happens client-side; fine for a personal catalog, move to the API past a few thousand models
  const q = query.trim().toLowerCase()
  const visible = (models ?? []).filter((m) => (!format || m.format === format) && m.name.toLowerCase().includes(q))
  const total = models?.length ?? 0

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line bg-bg">
        <div className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 pt-2 pb-3 lg:h-16 lg:grid-cols-[280px_1fr_280px] lg:px-8 lg:py-0">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="hidden rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-xs text-muted lg:inline">
              local
            </span>
          </div>
          <label className="order-last col-span-2 flex h-11 w-full items-center gap-2.5 justify-self-center rounded-lg border border-line bg-surface pr-2 pl-3 focus-within:border-accent lg:order-none lg:col-span-1 lg:h-10 lg:max-w-[480px]">
            <Icon name="search" className="size-5 text-muted" />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models by name..."
              aria-label="Search models by name"
              className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted"
            />
            <kbd className="hidden rounded border border-line bg-elevated px-1.5 py-0.5 font-mono text-xs text-muted lg:inline">
              /
            </kbd>
          </label>
          <div className="flex justify-end gap-2">
            <ThemeToggle className="size-11 rounded-[10px] lg:size-10 lg:rounded-lg" />
            <button className={`${btn.base} ${btn.primary} hidden lg:inline-flex`} onClick={() => setUploading(true)}>
              <Icon name="plus" />
              Add Model
            </button>
            <button
              className={`${btn.base} ${btn.primary} size-11 rounded-[10px] px-0 lg:hidden`}
              onClick={() => setUploading(true)}
              aria-label="Add Model"
            >
              <Icon name="plus" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex items-center justify-between px-4 pt-3.5 pb-3 lg:px-10 lg:pt-7 lg:pb-6">
        <div className="flex gap-1.5 lg:gap-2" role="group" aria-label="Filter by format">
          {FILTERS.map(([label, value]) => (
            <button
              key={label}
              aria-pressed={format === value}
              onClick={() => setFormat(value)}
              className={`h-8 rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                format === value
                  ? 'border-accent/70 bg-accent/14 text-accent'
                  : 'border-line bg-surface text-muted hover:text-fg'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted lg:text-sm">
          <span className="font-mono text-fg">{total}</span> {total === 1 ? 'model' : 'models'}
          <span className="hidden lg:inline"> {'saved'}</span>
        </p>
      </div>

      <main className="px-4 pb-6 lg:px-10 lg:pb-10">
        {error && <p className="py-16 text-center text-sm text-muted">{error}</p>}
        {models && !visible.length && (
          <p className="py-16 text-center text-sm text-muted">
            {total ? 'No models found.' : 'No models saved yet. Click “Add Model”.'}
          </p>
        )}
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-6">
          {visible.map((m) => (
            <li key={m.id}>
              <ModelCard model={m} />
            </li>
          ))}
        </ul>
      </main>

      {uploading && (
        <UploadModal
          onClose={() => setUploading(false)}
          onSaved={() => {
            setUploading(false)
            refresh()
          }}
        />
      )}
    </div>
  )
}

function ModelCard({ model }: { model: Model }) {
  return (
    <a
      href={`#/modelo/${model.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface transition hover:border-accent/80 hover:bg-elevated hover:shadow-[0_12px_24px_-6px_color-mix(in_srgb,var(--color-shadow)_45%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="relative aspect-[16/10] bg-thumb">
        <img src={thumbUrl(model.id)} alt="" loading="lazy" className="size-full object-contain" />
        <span className="absolute top-2 right-2 lg:top-3 lg:right-3">
          <Badge format={model.format} />
        </span>
      </div>
      <div className="flex flex-1 flex-col justify-between gap-1 px-3 pt-2.5 pb-3 lg:gap-1.5 lg:px-4 lg:pt-3.5 lg:pb-4">
        <h2 className="line-clamp-2 text-sm font-medium lg:line-clamp-1">{model.name}</h2>
        <p className="flex justify-between gap-2 font-mono text-xs text-muted">
          <span>{formatSize(model.size_bytes)}</span>
          <span>{formatDate(model.created_at)}</span>
        </p>
      </div>
    </a>
  )
}

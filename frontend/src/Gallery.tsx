// Figma "01 - Galeria Principal" (lg+) and "04 - Responsivo Mobile" (below lg).
import { useEffect, useRef, useState } from 'react'
import { formatDate, formatSize, listFolders, listModels, moveModel, thumbUrl, type Folders, type Format, type Model } from './lib/api'
import FolderBar, { DRAG_TYPE, type Active } from './FolderBar'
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
  const [folders, setFolders] = useState<Folders>({ folders: [], total_models: 0, uncategorized_models: 0 })
  const [active, setActive] = useState<Active>('all')
  const [dragId, setDragId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const search = useRef<HTMLInputElement>(null)

  const refresh = () =>
    Promise.all([listModels(), listFolders()])
      .then(([m, f]) => {
        setModels(m)
        setFolders(f)
      })
      .catch((e: Error) => setError(e.message))

  async function move(id: string, folderId: string | null) {
    setDragId(null)
    if (models?.find((m) => m.id === id)?.folder_id === folderId) return
    try {
      await moveModel(id, folderId)
      const target = folders.folders.find((f) => f.id === folderId)?.name
      setToast(`Moved to “${target ?? 'No folder'}”`)
      setTimeout(() => setToast(''), 2500)
      refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }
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
  const inFolder = (m: Model) => active === 'all' || (active === 'none' ? !m.folder_id : m.folder_id === active)
  const visible = (models ?? []).filter((m) => inFolder(m) && (!format || m.format === format) && m.name.toLowerCase().includes(q))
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
            <ThemeToggle className="size-10 lg:size-9" />
            <a href="#/calculator" className={`${btn.base} ${btn.ghost} ${btn.sm} size-10 px-0 lg:size-auto lg:px-3`} aria-label="Calculator">
              <Icon name="calculator" className="size-[18px]" />
              <span className="hidden lg:inline">Calculator</span>
            </a>
            <button className={`${btn.base} ${btn.primary} ${btn.sm} hidden gap-1.5 px-4 leading-none lg:inline-flex`} onClick={() => setUploading(true)}>
              <Icon name="plus" className="size-[18px]" />
              Add Model
            </button>
            <button
              className={`${btn.base} ${btn.primary} size-10 px-0 lg:hidden`}
              onClick={() => setUploading(true)}
              aria-label="Add Model"
            >
              <Icon name="plus" />
            </button>
          </div>
        </div>
      </header>

      <FolderBar data={folders} active={active} onSelect={setActive} onMove={move} onChange={refresh} />

      <div className="flex items-center justify-between px-4 pt-3.5 pb-3 lg:px-10 lg:pt-5 lg:pb-6">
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
            <li
              key={m.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, m.id)
                e.dataTransfer.effectAllowed = 'move'
                setDragId(m.id)
              }}
              onDragEnd={() => setDragId(null)}
              className={`group relative ${dragId === m.id ? 'opacity-50' : ''}`}
            >
              <ModelCard model={m} />
              <select
                value={m.folder_id ?? ''}
                onChange={(e) => move(m.id, e.target.value || null)}
                aria-label={`Move ${m.name} to folder`}
                className="absolute top-2 left-2 h-7 max-w-[55%] truncate rounded-md border border-line bg-bg/85 px-1.5 text-xs text-muted focus:opacity-100 focus-visible:outline-2 focus-visible:outline-accent lg:top-3 lg:left-3 lg:opacity-0 lg:group-hover:opacity-100 pointer-coarse:opacity-100"
              >
                <option value="">No folder</option>
                {folders.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </main>

      {toast && (
        <p role="status" className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-line bg-elevated px-4 py-2 text-sm shadow-[0_8px_24px_color-mix(in_srgb,var(--color-shadow)_40%,transparent)]">
          {toast}
        </p>
      )}

      {uploading && (
        <UploadModal
          folders={folders.folders}
          defaultFolder={folders.folders.some((f) => f.id === active) ? active : ''}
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
      draggable={false}
      className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface transition group-hover:border-accent/80 group-hover:bg-elevated group-hover:shadow-[0_12px_24px_-6px_color-mix(in_srgb,var(--color-shadow)_45%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="relative aspect-[16/10] bg-thumb">
        <img src={thumbUrl(model.id)} alt="" loading="lazy" draggable={false} className="size-full object-contain" />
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

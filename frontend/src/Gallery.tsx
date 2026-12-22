// Figma "01 - Galeria Principal" (lg+) and "04 - Responsivo Mobile" (below lg).
import { useEffect, useRef, useState } from 'react'
import { formatDate, formatSize, listFolders, listModels, moveModel, thumbUrl, type Folders, type Format, type Model } from './lib/api'
import FolderBar, { DRAG_TYPE, type Active } from './FolderBar'
import { Badge, Icon, IconSelect, Logo, ThemeToggle, btn } from './ui'
import BackupModal from './BackupModal'
import UploadModal from './UploadModal'

const FILTERS: [label: string, value: Format | null][] = [
  ['All', null],
  ['.STL', 'stl'],
  ['.3MF', '3mf'],
]

// The API already lists newest first, so that option needs no comparator.
const SORTS: Record<string, { label: string; compare?: (a: Model, b: Model) => number }> = {
  newest: { label: 'Newest' },
  name: { label: 'Name (A–Z)', compare: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) },
  size: { label: 'Largest', compare: (a, b) => b.size_bytes - a.size_bytes },
}

// Opening a model unmounts the gallery; this brings the same view back. A page reload starts clean.
let lastView: { query: string; format: Format | null; active: Active } = { query: '', format: null, active: 'all' }

export default function Gallery() {
  const [models, setModels] = useState<Model[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState(lastView.query)
  const [format, setFormat] = useState<Format | null>(lastView.format)
  // Stored because opening a model unmounts the gallery.
  const [sort, setSort] = useState(() => {
    const saved = localStorage.getItem('sort') ?? ''
    return Object.hasOwn(SORTS, saved) ? saved : 'newest'
  })
  const [uploading, setUploading] = useState(false)
  const [backup, setBackup] = useState(false)
  const [folders, setFolders] = useState<Folders>({ folders: [], total_models: 0, uncategorized_models: 0 })
  const [active, setActive] = useState<Active>(lastView.active)
  const [dragId, setDragId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const search = useRef<HTMLInputElement>(null)

  const refresh = () =>
    Promise.all([listModels(), listFolders()])
      .then(([m, f]) => {
        setModels(m)
        setFolders(f)
        // The open folder may have been deleted on another device.
        setActive((a) => (a === 'all' || a === 'none' || f.folders.some((x) => x.id === a) ? a : 'all'))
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
    lastView = { query, format, active }
  }, [query, format, active])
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
  const { compare } = SORTS[sort]
  if (compare) visible.sort(compare)
  const total = models?.length ?? 0
  const filtered = active !== 'all' || !!format || !!q

  return (
    <div className="min-h-dvh">
      {/* Below lg the header and the folder strip stick together; from lg up only the header does. */}
      <div className="sticky top-0 z-10 border-b border-line bg-bg pb-3 lg:contents">
        <header className="border-line bg-bg lg:sticky lg:top-0 lg:z-10 lg:border-b">
          <div className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 pt-2 pb-3 lg:h-16 lg:grid-cols-[300px_1fr_300px] lg:px-8 lg:py-0">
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
              <a href="#/calculator" className={`${btn.base} ${btn.ghost} size-10 px-0 lg:h-9 lg:w-auto lg:px-3 lg:text-[13px]`} aria-label="Calculator">
                <Icon name="calculator" className="size-[18px]" />
                <span className="hidden lg:inline">Calculator</span>
              </a>
              <button className={`${btn.base} ${btn.primary} ${btn.sm} hidden gap-1.5 px-4 leading-none whitespace-nowrap lg:inline-flex`} onClick={() => setUploading(true)}>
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
      </div>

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
        <div className="flex items-center lg:gap-3">
          <p className="text-xs text-muted lg:text-sm">
            {filtered && (
              <>
                <span className="font-mono text-fg">{visible.length}</span> of{' '}
              </>
            )}
            <span className="font-mono text-fg">{total}</span> {total === 1 ? 'model' : 'models'}
            {!filtered && <span className="hidden lg:inline"> {'saved'}</span>}
          </p>
          <IconSelect
            icon="arrow-up-down"
            label="Sort models"
            value={sort}
            onChange={(value) => {
              localStorage.setItem('sort', value)
              setSort(value)
            }}
            className="relative -my-1.5 -mr-2 lg:m-0"
          >
            {Object.entries(SORTS).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </IconSelect>
        </div>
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
              <IconSelect
                icon="folder"
                label={`Move ${m.name} to folder`}
                value={m.folder_id ?? ''}
                onChange={(folderId) => move(m.id, folderId || null)}
                tone={m.folder_id ? 'text-accent' : 'text-muted'}
                className="absolute top-0 left-0 lg:top-3 lg:left-3 lg:max-w-[55%] lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 lg:pointer-coarse:opacity-100"
              >
                <option value="">No folder</option>
                {folders.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </IconSelect>
            </li>
          ))}
        </ul>
        {models && (
          <div className="mt-6 flex justify-center lg:mt-10">
            <button className={`${btn.base} ${btn.ghost} text-[13px]`} onClick={() => setBackup(true)}>
              <Icon name="download" className="size-[18px]" />
              Backup &amp; restore
            </button>
          </div>
        )}
      </main>

      {toast && (
        <p role="status" className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-line bg-elevated px-4 py-2 text-sm shadow-[0_8px_24px_color-mix(in_srgb,var(--color-shadow)_40%,transparent)]">
          {toast}
        </p>
      )}

      {backup && <BackupModal onClose={() => setBackup(false)} onRestored={refresh} />}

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
        <h2 className="line-clamp-2 text-sm font-medium wrap-anywhere lg:line-clamp-1">{model.name}</h2>
        <p className="flex flex-wrap justify-between gap-x-1 font-mono text-[11px] text-muted lg:gap-x-2 lg:text-xs">
          <span className="whitespace-nowrap">{formatSize(model.size_bytes)}</span>
          <span className="whitespace-nowrap">{formatDate(model.created_at)}</span>
        </p>
      </div>
    </a>
  )
}

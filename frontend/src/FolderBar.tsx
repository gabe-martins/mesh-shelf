// Flat folder strip for the gallery: filter, create, rename, delete and drop targets.
import { useEffect, useRef, useState } from 'react'
import { createFolder, deleteFolder, renameFolder, type Folders } from './lib/api'
import { Icon } from './ui'

export const DRAG_TYPE = 'application/x-meshshelf-model'
export type Active = 'all' | 'none' | string // "all", "none" (no folder) or a folder id

const pill =
  'flex h-8 items-center rounded-full border text-xs font-medium transition-colors focus-within:outline-2 focus-within:outline-accent'
const tone = (active: boolean, over: boolean) =>
  over
    ? 'border-accent bg-accent/20 text-accent'
    : active
      ? 'border-accent/70 bg-accent/14 text-accent'
      : 'border-line bg-surface text-muted hover:text-fg'

function NameInput({ initial, onSave, onCancel }: { initial: string; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  async function commit() {
    if (done.current) return
    const name = value.trim()
    if (!name || name === initial) return onCancel()
    done.current = true
    try {
      await onSave(name)
    } catch {
      done.current = false // stay open so the name can be fixed
    }
  }
  return (
    <input
      autoFocus
      value={value}
      maxLength={100}
      aria-label="Folder name"
      placeholder="Folder name"
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') {
          done.current = true
          onCancel()
        }
      }}
      className="h-full w-36 rounded-full bg-transparent px-3.5 text-xs text-fg outline-none placeholder:text-muted"
    />
  )
}

export default function FolderBar({
  data,
  active,
  onSelect,
  onMove,
  onChange,
}: {
  data: Folders
  active: Active
  onSelect: (a: Active) => void
  onMove: (modelId: string, folderId: string | null) => void
  onChange: () => void
}) {
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const strip = useRef<HTMLDivElement>(null)

  // On a phone the open folder's rename/delete buttons would otherwise sit past the right edge.
  const loaded = data.folders.length > 0
  useEffect(() => {
    strip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [active, loaded])

  // Only drags started from a model card count; dragging a file in from the OS is ignored.
  const drop = (key: string, folderId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      e.preventDefault()
      setOver(key)
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      setOver(null)
      const id = e.dataTransfer.getData(DRAG_TYPE)
      if (id) onMove(id, folderId)
    },
  })

  async function run(fn: () => Promise<unknown>) {
    setError('')
    try {
      await fn()
      onChange()
    } catch (e) {
      setError((e as Error).message)
      throw e
    }
  }

  return (
    <div className="px-4 lg:px-10 lg:pt-6">
    <div ref={strip} className="flex items-center gap-1.5 overflow-x-auto lg:gap-2" role="group" aria-label="Folders">
      <button className={`${pill} shrink-0 px-3.5 ${tone(active === 'all', false)}`} aria-pressed={active === 'all'} onClick={() => onSelect('all')}>
        All ({data.total_models})
      </button>
      <button
        className={`${pill} shrink-0 px-3.5 ${tone(active === 'none', over === 'none')}`}
        aria-pressed={active === 'none'}
        onClick={() => onSelect('none')}
        {...drop('none', null)}
      >
        No folder ({data.uncategorized_models})
      </button>

      {data.folders.map((f) => (
        <div key={f.id} className={`group ${pill} shrink-0 ${tone(active === f.id, over === f.id)}`} {...drop(f.id, f.id)}>
          {renaming === f.id ? (
            <NameInput
              initial={f.name}
              onCancel={() => setRenaming(null)}
              onSave={(name) => run(() => renameFolder(f.id, name)).then(() => setRenaming(null))}
            />
          ) : (
            <>
              <button
                className="flex h-full max-w-[220px] items-center gap-1.5 rounded-full px-3 text-left focus-visible:outline-2 focus-visible:outline-accent"
                aria-pressed={active === f.id}
                onClick={() => onSelect(f.id)}
                onDoubleClick={() => setRenaming(f.id)}
              >
                <Icon name="folder" className="size-3.5" />
                <span className="truncate">
                  {f.name} ({f.model_count})
                </span>
              </button>
              {/* Shown for the open folder (touch has no hover) and on hover/focus. */}
              <span className={`${active === f.id ? 'flex' : 'hidden group-focus-within:flex group-hover:flex'} -ml-2 items-center pr-1`}>
                <button className="flex size-6 items-center justify-center rounded-full hover:bg-fg/10 pointer-coarse:size-8" aria-label={`Rename ${f.name}`} onClick={() => setRenaming(f.id)}>
                  <Icon name="pencil" className="size-3" />
                </button>
                <button
                  className="flex size-6 items-center justify-center rounded-full hover:bg-fg/10 hover:text-danger pointer-coarse:size-8"
                  aria-label={`Delete ${f.name}`}
                  onClick={() => {
                    if (!confirm(`Delete folder “${f.name}”? Its models stay saved in “No folder”.`)) return
                    run(() => deleteFolder(f.id))
                      .then(() => active === f.id && onSelect('all'))
                      .catch(() => {})
                  }}
                >
                  <Icon name="trash" className="size-3" />
                </button>
              </span>
            </>
          )}
        </div>
      ))}

      {adding ? (
        <div className={`${pill} shrink-0 border-accent/70 bg-surface`}>
          <NameInput
            initial=""
            onCancel={() => setAdding(false)}
            onSave={(name) => run(() => createFolder(name)).then(() => setAdding(false))}
          />
        </div>
      ) : (
        <button className={`${pill} shrink-0 gap-1.5 border-dashed border-line px-3.5 text-muted hover:border-accent/70 hover:text-fg`} onClick={() => setAdding(true)}>
          <Icon name="plus" className="size-3.5" />
          New folder
        </button>
      )}
    </div>
    {error && (
      <p role="alert" className="pt-2 text-xs text-red-400">
        {error}
      </p>
    )}
    </div>
  )
}

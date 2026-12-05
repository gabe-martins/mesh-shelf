export type Format = 'stl' | '3mf'

export type Model = {
  id: string
  name: string
  original_filename: string
  format: Format
  size_bytes: number
  created_at: string
}

async function req(url: string, init?: RequestInit) {
  const r = await fetch(url, init)
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail
    throw new Error(typeof detail === 'string' ? detail : `Error ${r.status} while contacting the server.`)
  }
  return r
}

export const listModels = (): Promise<Model[]> => req('/api/models').then((r) => r.json())
export const getModel = (id: string): Promise<Model> => req(`/api/models/${id}`).then((r) => r.json())
export const fileUrl = (id: string) => `/api/models/${id}/file`
export const thumbUrl = (id: string) => `/api/models/${id}/thumbnail`

export function createModel(file: File, thumbnail: Blob, name: string): Promise<Model> {
  const body = new FormData()
  body.append('file', file)
  body.append('thumbnail', thumbnail, 'thumbnail.webp')
  body.append('name', name)
  return req('/api/models', { method: 'POST', body }).then((r) => r.json())
}

export const deleteModel = (id: string) => req(`/api/models/${id}`, { method: 'DELETE' })

export function renameModel(id: string, name: string): Promise<Model> {
  return req(`/api/models/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).then((r) => r.json())
}

// "Dec 04, 2026"
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

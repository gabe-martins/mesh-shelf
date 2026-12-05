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
    throw new Error(typeof detail === 'string' ? detail : `Erro ${r.status} ao falar com o servidor.`)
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

export function renameModel(id: string, name: string): Promise<Model> {
  return req(`/api/models/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).then((r) => r.json())
}

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
export const formatDate = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

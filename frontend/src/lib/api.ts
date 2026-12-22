export type Format = 'stl' | '3mf'

export type Model = {
  id: string
  name: string
  original_filename: string
  format: Format
  size_bytes: number
  created_at: string
  folder_id: string | null
  thumb_version: number
}

async function req(url: string, init?: RequestInit) {
  const r = await fetch(url, init)
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail
    // FastAPI validation errors (422) come as a list; show the first message.
    const msg = typeof detail === 'string' ? detail : detail?.[0]?.msg?.replace(/^Value error, /, '')
    throw new Error(msg || `Error ${r.status} while contacting the server.`)
  }
  return r
}

export const listModels = (): Promise<Model[]> => req('/api/models').then((r) => r.json())
export const getModel = (id: string): Promise<Model> => req(`/api/models/${id}`).then((r) => r.json())
export const fileUrl = (id: string) => `/api/models/${id}/file`
// The version changes when the thumbnail is replaced, so the browser does not show the cached one.
export const thumbUrl = (m: Model) => `/api/models/${m.id}/thumbnail?v=${m.thumb_version}`

export function createModel(file: File, thumbnail: Blob, name: string, folderId = ''): Promise<Model> {
  const body = new FormData()
  body.append('file', file)
  body.append('thumbnail', thumbnail, 'thumbnail')
  body.append('name', name)
  if (folderId) body.append('folder_id', folderId)
  return req('/api/models', { method: 'POST', body }).then((r) => r.json())
}

export function replaceThumbnail(id: string, thumbnail: Blob): Promise<Model> {
  const body = new FormData()
  body.append('thumbnail', thumbnail, 'thumbnail')
  return req(`/api/models/${id}/thumbnail`, { method: 'PUT', body }).then((r) => r.json())
}

export const deleteModel = (id: string) => req(`/api/models/${id}`, { method: 'DELETE' })

export function renameModel(id: string, name: string): Promise<Model> {
  return req(`/api/models/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).then((r) => r.json())
}

export type PrintSettingsInput = {
  printer: string
  material: string
  nozzle_mm: number
  layer_mm: number
  infill_pct: number
  supports: string
  nozzle_temp: number
  bed_temp: number
  notes: string
  link: string
}
export type PrintSettings = PrintSettingsInput & { id: string; model_id: string; created_at: string }

export type Printer = {
  id: number
  brand: string
  model: string
  technology: string
  default_nozzle: number | null
  build_volume_x: number | null
  build_volume_y: number | null
  build_volume_z: number | null
}
export const listPrinters = (): Promise<Printer[]> => req('/api/printers').then((r) => r.json())

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const settingsUrl = (modelId: string) => `/api/models/${modelId}/print-settings`
export const listPrintSettings = (modelId: string): Promise<PrintSettings[]> =>
  req(settingsUrl(modelId)).then((r) => r.json())
export const savePrintSettings = (modelId: string, body: PrintSettingsInput, id?: string): Promise<PrintSettings> =>
  req(id ? `${settingsUrl(modelId)}/${id}` : settingsUrl(modelId), json(id ? 'PUT' : 'POST', body)).then((r) => r.json())
export const deletePrintSettings = (modelId: string, id: string) =>
  req(`${settingsUrl(modelId)}/${id}`, { method: 'DELETE' })

export type Folder = { id: string; name: string; created_at: string; model_count: number }
export type Folders = { folders: Folder[]; total_models: number; uncategorized_models: number }
export const listFolders = (): Promise<Folders> => req('/api/folders').then((r) => r.json())
export const createFolder = (name: string): Promise<Folder> =>
  req('/api/folders', json('POST', { name })).then((r) => r.json())
export const renameFolder = (id: string, name: string): Promise<Folder> =>
  req(`/api/folders/${id}`, json('PATCH', { name })).then((r) => r.json())
export const deleteFolder = (id: string) => req(`/api/folders/${id}`, { method: 'DELETE' })
export const moveModel = (id: string, folderId: string | null): Promise<Model> =>
  req(`/api/models/${id}`, json('PATCH', { folder_id: folderId })).then((r) => r.json())

export type Gcode = {
  id: string
  model_id: string
  printer_id: number | null
  printer: string | null
  label: string
  original_filename: string
  size_bytes: number
  material: string | null
  layer_height: number | null
  estimated_time: string | null
  filament_grams: number | null
  slicer_name: string | null
  notes: string | null
  printed_at: string
  created_at: string
}
export type GcodeInput = { label: string; printer_id: string; printed_at: string; notes: string }
export const listGcodes = (modelId: string): Promise<Gcode[]> => req(`/api/models/${modelId}/gcodes`).then((r) => r.json())
export function uploadGcode(modelId: string, file: File, fields: GcodeInput): Promise<Gcode> {
  const body = new FormData()
  body.append('file', file)
  for (const [k, v] of Object.entries(fields)) if (v) body.append(k, v)
  return req(`/api/models/${modelId}/gcodes`, { method: 'POST', body }).then((r) => r.json())
}
export const gcodeFileUrl = (id: string) => `/api/gcodes/${id}/file`
export const deleteGcode = (id: string) => req(`/api/gcodes/${id}`, { method: 'DELETE' })

export type CostInputs = {
  weight_g: number
  filament_price_kg: number
  hours: number
  power_w: number
  energy_kwh_price: number
  failure_pct: number
  margin_pct: number
  wear_per_hour: number
}
export type Cost = CostInputs & { id: string; model_id: string; gcode_id: string | null; label: string; created_at: string }
export type GcodeSummary = { id: string; model_id: string; label: string; model_name: string; filament_grams: number | null; estimated_time: string | null }
export const listAllGcodes = (): Promise<GcodeSummary[]> => req('/api/gcodes').then((r) => r.json())
export const listCosts = (modelId: string): Promise<Cost[]> => req(`/api/models/${modelId}/costs`).then((r) => r.json())
export const saveCost = (modelId: string, body: CostInputs & { label: string; gcode_id: string | null }): Promise<Cost> =>
  req(`/api/models/${modelId}/costs`, json('POST', body)).then((r) => r.json())
export const deleteCost = (id: string) => req(`/api/costs/${id}`, { method: 'DELETE' })

export type Restored = { models: number; gcodes: number; missing: number; previous: string }
export const backupUrl = '/api/backup'
export function restoreBackup(file: File): Promise<Restored> {
  const body = new FormData()
  body.append('file', file)
  return req(backupUrl, { method: 'PUT', body }).then((r) => r.json())
}

// "Dec 04, 2026"
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

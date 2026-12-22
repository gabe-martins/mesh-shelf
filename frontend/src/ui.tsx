// Small shared UI bits matching the Figma components (Button, Badge, Icon, Logo).
import { useState, type ReactNode } from 'react'
import type { Format } from './lib/api'

// Lucide paths, same set as the Figma "Ícones" group.
const ICONS = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  upload: '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.24"/><path d="M12 12v9"/><path d="m16 16-4-4-4 4"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M12 15V3"/><path d="m7 10 5 5 5-5"/>',
  'center-camera':
    '<circle cx="12" cy="12" r="3"/><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>',
  wireframe:
    '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  grid: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  'auto-rotate': '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  pencil:
    '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  folder:
    '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  sliders:
    '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  'external-link': '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  layers:
    '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  calculator:
    '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01"/>',
  'arrow-up-down': '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  'alert-triangle':
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
}
export type IconName = keyof typeof ICONS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  )
}

// iOS greys out extensions it does not know, so on touch every file can be picked; the type is checked afterwards.
export const acceptExt = (exts: string) => (matchMedia('(pointer: coarse)').matches ? undefined : exts)

export const btn = {
  base: 'btn',
  primary: 'bg-accent text-on-accent hover:bg-orange-400',
  secondary: 'border border-line bg-elevated text-fg hover:bg-line',
  ghost: 'text-muted hover:bg-elevated hover:text-fg light:hover:bg-bg',
  danger: 'bg-danger text-white hover:bg-red-400',
  // Header actions: compact, borderless; `soft` is the one accent action per header.
  sm: 'h-9 px-3 text-[13px]',
  soft: 'bg-accent/12 text-accent hover:bg-accent/20',
}

export function Badge({ format }: { format: Format }) {
  const color = format === 'stl' ? 'text-accent border-accent/55' : 'text-accent2 border-accent2/55'
  return (
    <span className={`rounded-md border bg-bg/85 px-2 py-[3px] font-mono text-[11px] leading-[14px] font-bold ${color}`}>
      {format.toUpperCase()}
    </span>
  )
}

// Native select shown as an icon with a 44px touch area below lg, and as a regular select from lg up.
export function IconSelect({
  icon,
  label,
  value,
  onChange,
  tone = 'text-muted',
  className = '',
  children,
}: {
  icon: IconName
  label: string
  value: string
  onChange: (value: string) => void
  tone?: string
  className?: string
  children: ReactNode
}) {
  return (
    <span className={`flex size-11 items-center justify-center lg:size-auto ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="peer absolute size-11 cursor-pointer opacity-0 lg:static lg:h-7 lg:w-auto lg:max-w-full lg:truncate lg:rounded-md lg:border lg:border-line lg:bg-bg/85 lg:px-1.5 lg:text-xs lg:text-muted lg:opacity-100 lg:focus-visible:outline-2 lg:focus-visible:outline-accent"
      >
        {children}
      </select>
      <span
        className={`pointer-events-none flex size-7 items-center justify-center rounded-md border border-line bg-bg/85 peer-focus-visible:outline-2 peer-focus-visible:outline-accent lg:hidden ${tone}`}
      >
        <Icon name={icon} className="size-4" />
      </span>
    </span>
  )
}

// index.html applies the stored theme before first paint.
export function ThemeToggle({ onToggle, className = '' }: { onToggle?: () => void; className?: string }) {
  const [light, setLight] = useState(document.documentElement.dataset.theme === 'light')
  const label = `Switch to ${light ? 'dark' : 'light'} theme`
  function toggle() {
    const theme = light ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#0F1115' : '#F4F5F7')
    localStorage.setItem('theme', theme)
    setLight(!light)
    onToggle?.()
  }
  return (
    <button className={`${btn.base} ${btn.ghost} px-0 ${className}`} onClick={toggle} aria-label={label} title={label}>
      <Icon name={light ? 'moon' : 'sun'} className="size-[18px]" />
    </button>
  )
}

export function Logo() {
  return (
    <a href="#/" className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-accent">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
        <path d="M12 2 21 7 12 12 3 7Z" fill="#FDBA74" />
        <path d="M3 7 12 12V22L3 17Z" fill="#F97316" />
        <path d="M21 7 12 12V22L21 17Z" fill="#C2410C" />
      </svg>
      <span className="text-lg leading-6 font-bold">MeshShelf</span>
    </a>
  )
}

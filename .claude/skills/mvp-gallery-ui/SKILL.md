---
name: mvp-gallery-ui
description: Scope and copy rules for the MeshShelf UI. Use before adding or changing any screen, component or visible text.
---

# MVP gallery UI

- Source of truth: Figma file `LclWoTaZDgRVidTTzX5Zr8` ("MeshShelf — MVP UI"): `00 - Design System`, `01 - Galeria Principal`, `02A/02B - Modal de Upload`, `03 - Visualizador 3D Interativo`, `04 - Responsivo Mobile`, `05 - Print Settings · Form`, `06 - Delete Model · Confirm`, `07 - Print Settings · Saved Notes`, `08 - G-code Gallery`.
- Tokens live once in `frontend/src/index.css` (`@theme`): bg `#0F1115`, surface `#181B21`, elevated `#20242C`, thumb `#13161B`, canvas `#0B0D10`, border `#2A2F3A`, accent `#F97316`, accent-2 `#06B6D4` (3MF), text `#F3F4F6`, muted `#9CA3AF`, on-accent `#0F1115`. Inter for UI, JetBrains Mono for formats/sizes/dimensions.
- Radii: cards 12, buttons/inputs 8, badges 6, pills full, modal 16. Desktop grid: 4 columns, 40px side padding, 24px gap. Below Tailwind `lg` (1024px) the mobile layout (Figma 04) applies: 2 columns, 16px padding, 12px gap.
- Only these screens exist. **No** auth, login, users, avatars, sharing links, ratings, comments, tags, settings pages. (Exceptions: per-model *print* settings and G-code files, Figma 05/07/08; the **cost calculator** and per-model saved quotes, Figma 09–12 (`#/calculator`, `Calculator.tsx`, `AttachModal.tsx`, `CostsPanel.tsx`); and **flat folders**, one level only, no subfolders, no Figma frame: the folder strip in the gallery, `FolderBar.tsx`; and, also without a Figma frame, the gallery **sort** control, **Backup & restore** (`BackupModal.tsx`) and the viewer's **printer fit** pill (`FitCheck` in `Viewer.tsx`), the list for several files in `UploadModal.tsx` and **Change Thumbnail** (`ThumbnailModal.tsx`).)
- Card and sort menus use `IconSelect` (`ui.tsx`): an icon with a 44px touch area below `lg`, a regular select from `lg` up. Never cover the thumbnail with a text select on mobile. Fields are 16px on touch (`index.css`) so iOS does not zoom.
- All visible text is **US English (en-US)**, including errors, `aria-label`s and `title`s. Dates as `Dec 04, 2026`. Existing PT-BR identifiers, routes (`#/modelo/<id>`) and code comments stay as they are.

## Figma → code rules

**Stack.** React 19 + TypeScript, Vite (`frontend/vite.config.ts`), Tailwind v4, Three.js. No component library, Storybook, CSS modules or CDN.

**Layout.** `frontend/src/`: one file per feature (`Gallery`, `UploadModal`, `Viewer`, `PrintSettings`, `GcodeGallery`, `DeleteModal`), shared bits in `ui.tsx`, API + formatters in `lib/api.ts`, 3D in `lib/three.ts`.

**Tokens.** Only in `index.css` `@theme`, no transform step. Figma variable → utility:

| Figma | Tailwind | Dark | Light |
|---|---|---|---|
| bg/primary | `bg` | #0F1115 | #F4F5F7 |
| bg/surface | `surface` | #181B21 | #FFFFFF |
| bg/elevated | `elevated` | #20242C | #FFFFFF |
| bg/thumbnail | `thumb` | #13161B | #EEF0F3 |
| bg/canvas | `canvas` | #0B0D10 | #E9ECF0 |
| border/subtle | `line` | #2A2F3A | #D8DCE3 |
| accent/primary | `accent` | #F97316 | #C2410C |
| accent/secondary | `accent2` | #06B6D4 | #0E7490 |
| text/primary | `fg` | #F3F4F6 | #111827 |
| text/secondary | `muted` | #9CA3AF | #545D6B |
| text/on-accent | `on-accent` | #0F1115 | #FFFFFF |
| status/danger | `danger` | #EF4444 | #DC2626 |

Light theme: the `:root[data-theme="light"]` block in `index.css` (Figma screens `… · Light`). Never hardcode a color in a component: add a token to `@theme` and its light value. Use the `light:` variant only where light needs a different surface (`elevated` and `surface` are both white). The choice is stored in `localStorage.theme` (default dark), applied by the script in `index.html`, and toggled by `ThemeToggle` (gallery header; viewer header from `sm` up).

**Components.** Plain function components. Reuse `btn` (`base` + one of `primary|secondary|ghost|danger`), `Icon`, `IconSelect`, `Badge` from `ui.tsx`; `Field`, `box`, `PrinterOptions` from `PrintSettings.tsx`. Pick conflicting classes with a ternary, not by appending (Tailwind v4 orders by CSS, not class string).

```tsx
<button className={`${btn.base} ${btn.primary}`}><Icon name="upload" />Upload</button>
```

**Icons.** Lucide path strings in the `ICONS` map in `ui.tsx`, kebab-case, same names as Figma `Icon/<name>`. Add a path there; no icon package.

**Assets.** Fonts via `@fontsource-variable` (self-hosted). Model thumbnails are WebP generated in the browser and served by the API. `midia/` is README only.

**Styling and responsive.** Utility classes inline; global CSS only in `index.css`. Mobile-first, `lg` switches to desktop.

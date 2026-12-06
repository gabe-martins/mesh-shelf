---
name: mvp-gallery-ui
description: Scope and copy rules for the MeshShelf UI. Use before adding or changing any screen, component or visible text.
---

# MVP gallery UI

- Source of truth: Figma file `LclWoTaZDgRVidTTzX5Zr8` ("MeshShelf — MVP UI"): `00 - Design System`, `01 - Galeria Principal`, `02A/02B - Modal de Upload`, `03 - Visualizador 3D Interativo`, `04 - Responsivo Mobile`, `05 - Print Settings · Form`, `06 - Delete Model · Confirm`, `07 - Print Settings · Saved Notes`. `08 - G-code Gallery` is design-only (not built).
- Tokens live once in `frontend/src/index.css` (`@theme`): bg `#0F1115`, surface `#181B21`, elevated `#20242C`, thumb `#13161B`, canvas `#0B0D10`, border `#2A2F3A`, accent `#F97316`, accent-2 `#06B6D4` (3MF), text `#F3F4F6`, muted `#9CA3AF`, on-accent `#0F1115`. Inter for UI, JetBrains Mono for formats/sizes/dimensions.
- Radii: cards 12, buttons/inputs 8, badges 6, pills full, modal 16. Desktop grid: 4 columns, 40px side padding, 24px gap. Below Tailwind `lg` (1024px) the mobile layout (Figma 04) applies: 2 columns, 16px padding, 12px gap.
- Only these screens exist. **No** auth, login, users, avatars, sharing links, ratings, comments, tags, folders, settings pages. (Per-model *print* settings are the exception: Figma 05/07.)
- All visible text is **US English (en-US)**, including errors, `aria-label`s and `title`s. Dates as `Dec 04, 2026`. Existing PT-BR identifiers, routes (`#/modelo/<id>`) and code comments stay as they are.

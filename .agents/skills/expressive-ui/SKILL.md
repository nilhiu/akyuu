---
name: expressive-ui
description: >-
  Guides Akyuu's Material 3 Expressive visual system, Light/Dark Akyuu color
  tokens, progressive-disclosure UX restraint, CSS morph/portal gotchas, and
  visual screenshot self-checks. Use whenever designing, styling, or modifying
  visual components, layouts, popovers, animations, or theme tokens in Akyuu.
---

# Expressive UI

Keep Akyuu playful, legible, and calm across both **Akyuu Light** and **Akyuu Dark** without adding visual bloat or brittle CSS tricks.

## 1. Akyuu × Material 3 Expressive Tokens

- Never hardcode light-only Tailwind colors (`bg-white`, `bg-amber-50`, `text-emerald-800`). Always use the OKLCH semantic roles in `src/index.css`:
  - `primary` / `primary-container` (wisteria purple), `secondary` / `secondary-container` (matcha green), `tertiary` / `tertiary-container` (sakura pink), `sleeve` / `sleeve-container` (buttercup yellow), `destructive` / `destructive-container` (crimson obi), `surface-lowest`..`surface-highest`, and `--code-surface` / `--code-border`.
- Keep theme state (`localStorage['akyuu:theme']` in `src/lib/theme.ts`) strictly outside the OpenAPI draft store and undo history, and preserve the pre-paint `<script>` in `index.html` so Dark mode never flashes white on reload.

## 2. Playful Shapes with Editorial Restraint

- Use `<ShapeBadge>` and `<ShapeBackdrop>` (`src/components/ExpressiveShape.tsx`) for header medallions, alert seals, drag tokens, and toggle icons.
- Avoid gimmicky chrome (decorative wave dividers) and never invent custom brand logos unless requested—the Architect owns branding.
- **Reading-glasses rule**: Keep text inputs, path strings, and YAML/JSON editors crisp, rectangular-rounded, unclipped, and high-contrast on `--code-surface`.

## 3. Progressive Disclosure & Low Cognitive Load

- Collapse empty optional containers instead of rendering empty boxes: empty Request/Response bodies collapse to a single drop-or-click control (`Custom YAML / JSON body` + templates), and empty parameter/header groups stay tucked behind compact `+ Add` buttons until populated.
- Move shortcut hints and helper paragraphs into compact hover/focus/click `?` `<HelpTooltip>` icons, and tuck secondary inspection views (like inferred OpenAPI JSON) behind subtle header icon toggles (`{}`).
- Never hide long read-only code/YAML previews behind silent fixed-height `overflow-auto` scrollboxes that slice lines in half—use `<ExpandableYamlPreview>` (line-counted cap + bottom fade + explicit `"Show N more lines"` toggle).

## 4. Hard-Won CSS & Layout Guardrails

- **No `9999px` spring radius morphs**: Never animate `border-radius` from `rounded-full` (`9999px`) with an overshooting spring—numeric interpolation drives the overshoot negative (clamped to `0px`, flashing as a hard square). Use concrete stadium radii (`20px`) with `--ease-expressive-radius`, and keep outer `20px` caps intact on Connected Button Group `:hover`.
- **Portal floating menus**: Never trap popovers or menus inside `overflow-hidden` or `overflow-y-auto` columns—render them via `createPortal(..., document.body)` (`position: fixed; z-50`) with viewport-aware upward/downward flip, scroll/resize syncing, and `Escape` + outside-`pointerdown` dismissal.
- **Separate scroll from corner watermarks**: Never put `overflow-y-auto` on the same element as negative-offset decorative SVGs (`-right-10`), because CSS promotes `overflow-x: hidden` to `auto` and introduces subtle horizontal clipping. Keep `overflow-hidden` on the outer rounded shell and `overflow-y-auto overflow-x-hidden` on an inner scroll container.

## 5. Visual Verification Loop

- DOM assertions miss clipping, horizontal scroll traps, contrast flaws, and cramped menus. After running `npm run build` and `npm test`, serve `dist/` in headless Chromium (`@playwright/test`), capture screenshots across **Light**, **Dark**, and active **popover / drag** states, and inspect the rendered PNGs before declaring visual work done.

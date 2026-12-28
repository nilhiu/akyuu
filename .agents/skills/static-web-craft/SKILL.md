---
name: static-web-craft
description: >-
  Guidelines for building Akyuu's static, anywhere-hostable drag-and-drop web
  interface. Use when writing browser UI, drag-and-drop interactions, client
  persistence, file import/export, or static deployment assets.
---

# Static Web Craft

Akyuu must stay a simple static web app that anyone can open or host anywhere, resilient to messy browser behavior.

## 1. Static & Portable by Construction

- **No mandatory backend**: Core editing, validation feedback, and spec export must run 100% client-side in standard browsers.
- **Host-agnostic paths**: Use relative asset paths so the app works equally at a domain root (`/`) or a subpath (`/akyuu/`).
- **Minimal dependencies**: Default to native browser APIs (`Blob`, `File`, `structuredClone`, `localStorage`, CSS Grid/Flexbox, custom properties) unless the Architect specifies otherwise.
- **Lean static assets**: When bundling variable fonts (`@fontsource-variable/*`), check CSS sub-exports (e.g., `rond.css` vs `full.css`) and import the leanest file carrying the axes actually used so `dist/` stays small.

## 2. Anarchy-Safe Drag-and-Drop

Users cancel drags, leave the window, press `Escape`, scroll mid-drag, use touchpads, and drop blocks onto unintended targets.

- **Guaranteed cleanup**: Always clear active drag state and ghost indicators on cancel paths (`dragend`, `pointercancel`, `blur`, `Escape`), not only on successful drops.
- **Forgiving targets**: Invalid drops must safely no-op and return the UI to a clean resting state without losing the dragged item.
- **Direct manipulation**: Keep visual feedback immediate and readable; avoid multi-modal wizards when a simple card edit or drag works.
- **Equal sibling drop priority**: Give adjacent sibling `@dnd-kit/react` drop zones equal `collisionPriority` (reserve higher priority strictly for nested child targets) so taller cards hovering one zone are never hijacked by a neighbor below.

## 3. Anarchy-Safe Local State & Files

Treat `localStorage`, URL state, clipboard data, and imported files as chaotic external inputs:

- Never let corrupt or older saved state white-screen the app on load. Catch parse/shape failures, preserve the raw payload so the user can inspect or copy it, and offer a clean reset.
- Keep file download and upload direct: plain user-triggered file pickers/dropzones and client-side downloads without hidden network hops.

## 4. Plain Code & Plain Words

- Keep files small enough to read top-to-bottom without hunting through barrel exports.
- Name identifiers and UI labels after what the user sees (`pathCard`, `exportSpec`, `dropZone`), not abstract patterns (`AbstractNodeFactoryManager`).
- Comment only *why* something non-obvious exists, never *what* obvious syntax does.

## 5. Verification

- Serve the static files locally and exercise the changed flow in a real browser environment (including cancelled drags and page reload) before declaring work done.

---
name: openapi-domain
description: >-
  Rules for representing, editing, importing, checking, and exporting OpenAPI
  specifications in a visual drag-and-drop builder. Use whenever working on
  OpenAPI data structures, schema/path blocks, $ref links, validation feedback,
  or JSON/YAML serialization.
---

# OpenAPI Domain

Visual drag-and-drop editing and strict OpenAPI schemas pull in opposite directions: a user building a spec is *always* temporarily invalid. Embrace that chaos instead of fighting it.

## 1. Separate Draft Reality from Spec Validity (Axiom 3)

While a user drags blocks together:

- A path card may have no operations yet.
- An operation may have no responses yet.
- A `$ref` may point to a schema card that was just renamed or deleted.
- Duplicate path strings or empty parameter names may exist mid-edit.

**Never block drag-and-drop edits or crash the app because the draft is not yet a valid OpenAPI document.** Hold incomplete state gracefully, surface calm inline hints or an observational status list, and let the user export or inspect their work even when warnings remain.

## 2. Plain Data Over Heavy Wrappers (Axiom 2)

- Keep internal spec state as plain, JSON-serializable data structures as close to OpenAPI's natural shape as practical (within the Architect's chosen data model).
- Avoid deep OOP class trees or lossy round-trip transformations where every OpenAPI field requires custom getter/setter boilerplate.

## 3. Preserve What Akyuu Doesn't Model

Users may import or paste specs containing vendor extensions (`x-*`) or OpenAPI fields outside Akyuu's visual block palette.

- Do not silently delete unknown sibling keys on round-trip edits unless the user explicitly removes the enclosing object.
- When rendering preserved local component `$ref`s (`#/components/responses/...`, `#/components/requestBodies/...`), resolve targets read-only with JSON Pointer unescaping (`~1`/`~0`) and a cycle guard (`Set`) so users see the component name, description, and linked schema preview instead of a truncated raw pointer, while still exporting the original `$ref` verbatim.

## 4. Resist Spec Completionism (Axiom 1)

OpenAPI is huge. Do **not** preemptively implement obscure corners (`callbacks`, complex `discriminator` matrices, every OAuth flow, esoteric JSON Schema keywords) unless the Architect puts them in scope. Build the agreed blocks simply and well.

## 5. Verification

- Feed partial, reordered, and dangling-`$ref` drafts through serialization/import paths and observe the resulting JSON/YAML output directly rather than assuming structural validity.

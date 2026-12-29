# AGENTS.md — Akyuu

**Akyuu** is a drag-and-drop OpenAPI specification creator built as a simple static web application, open to anyone, anywhere.

## Roles & Boundaries

- **The Human is the Architect.** The human owns system boundaries, stack and dependency choices, data structures, UX flows, and trade-offs.
- **The Agent is the Coder.** The agent writes every line of code, markup, styles, scripts, and tests.
- **Never invent architecture silently.** If a task hits an undecided stack choice, new dependency, data contract change, or structural fork, pause and ask the Architect.
- **Provenance lives in `README.md`.** We do not hide that Akyuu is vibe-coded, and we do not need to repeat or advertise it across commits, comments, or every file.

## The Three Axioms (Inviolable)

These axioms govern every word, design, file, and test in Akyuu. They **MUST** be followed and **NEVER** overridden:

1. **Chasing perfection is a disease.** We cannot guarantee what we assume to be perfection to be perfect. This cannot be achieved by neither a human nor an artificial intelligence.
   - Ship clear, working software over speculative "future-proofing" or endless polish loops.
   - Do not build for hypothetical scale, obscure edge specs, or imaginary plugins.
2. **Occam's razor.** The choice of words, code, and implementation are all vulnerable to complexity. Complexity, even with a sound argument, MUST never be valued over simplicity.
   - Use plain words in prose, UI copy, comments, and identifiers.
   - Prefer fewer files, flat folders, plain data, and native browser features over wrappers, deep hierarchies, and extra dependencies.
   - If a complex design has a persuasive argument and a simpler design works, choose the simpler design.
3. **Assume anarchy.** Software is inherently chaotic. Do not fight it, embrace it. Tests shouldn't control it, they should observe.
   - Users drag out of order, drop halfway, refresh mid-edit, and import messy files. Let the app survive partial and weird states without crashing or trapping the user.
   - Write tests that run real behavior and observe what happens—never brittle, mock-heavy tests that lock internal implementation details in place.

## Git Workflow

Follow a minified Git Flow with regular categorical commits, Pull Requests, and a strictly linear history:

- **Trunk & topic branches**: `main` is the single trunk branch (there is **no** `develop` branch). Do all work on short-lived topic branches cut from `main` named `<type>/<short-slug>`: `feat/*`, `fix/*`, `chore/*`, `docs/*`, `refactor/*`, `test/*`.
- **Categorical commits**: On your working branch, commit regularly as logical units complete. Never dump unrelated edits into one catch-all commit.
- **Commit & PR title format**: `type(scope): message`
  - Examples: `feat(canvas): add path card drop zone`, `fix(export): keep vendor extensions on round-trip`, `chore(skills): update openapi domain rules`.
  - Keep `type` and `scope` lowercase, and write `message` in plain, imperative words with no trailing period.
- **Pull Requests & linear history**: Always land topic branches into `main` through a Pull Request using **squash and merge** so `main` keeps a clean, linear history (no merge commits). Rebase topic branches onto `main` when updating. Push completed topic branches to `origin` and open PRs via `gh pr create` rather than merging locally into `main`.

## Current Architecture

*Owned by the Architect. Update only when the Architect ratifies a decision.*

- **Delivery target**: Pure static web application (`base: './'`; client-side only; zero required backend; hostable on any static file host).
- **Workspace & interaction**: Left sidebar for Paths (auto-grouped into nested collapsible URL-prefix groups derived purely from `doc.paths` with relative suffix labels, exact canonical paths merged into clickable group headers, single-line rows with inline verb color dots that float out as full method badges on hover alongside hover-revealed row actions, add-in-group, and single-undo bulk prefix rename/delete) and draggable Schema Templates (`components.schemas`); main workspace renders one active path as a 3-column canvas (`Method` | `Request` | `Responses`) driven by the selected HTTP method in Column 1, or a full-width Template Editor when editing a template. Inline request/response bodies and templates are authored in a plain monospace `<textarea>` backed by a lightweight zero-dependency syntax-highlight overlay (no heavy code editor dependency).
- **Templates & `$ref`**: Draggable `components.schemas` templates link as live `{ "$ref": "#/components/schemas/<Name>" }` onto Request/Response bodies (root drop) or inside inline/template schemas (via `$ref` in YAML or dragging onto the YAML editor); inline request/response bodies and templates are authored as YAML/JSON sample payloads inferred into OpenAPI `3.1` schemas (object fields default to `required`; optional fields use YAML tags, emitting `!opt` canonically on values while accepting `!opt` and `!optional` on key or value, and saving clean `example` / `examples`), while parameters and headers stay in simple forms.
- **Path parameters**: Template segments written as `{name}` in the path input automatically sync onto `paths[path].parameters` (shared across all methods, `required: true`, read-only name driven by the path input, editable in the Request column even before a method is added); query, header, and cookie parameters live on each operation.
- **App & build**: React + TypeScript + Vite, managed with `npm`.
- **Styling & UI**: Tailwind CSS v4 + `shadcn/ui` styled with Google's Material 3 Expressive visual language (Akyuu-inspired Light & Dark tonal palettes persisted under `localStorage['akyuu:theme']`, curated zero-dependency inline SVG expressive shapes, CSS spring shape morphing, and self-hosted `@fontsource-variable/google-sans-flex` typography); keep OpenAPI domain logic decoupled so styling can change later.
- **Drag-and-drop**: `@dnd-kit/react` (pin exact version in `package.json`; guarantee cancel, blur, and `Escape` cleanup).
- **State & undo**: Plain OpenAPI `3.1` JS object stored directly in Zustand + `immer` + `zundo` (`temporal(immer(...))`) as the single source of truth so unknown sibling keys (`x-*`, etc.) survive automatically; UI selection and storage recovery stay outside undo history, with batching across typing bursts and pause/resume across drags.
- **Persistence & I/O**: `localStorage` (`akyuu:draft`, corruption-tolerant on load with raw payload inspection and explicit reset) + client-side OpenAPI YAML/JSON export modal (live preview, copy, and download; omits empty `components.schemas` / empty `components`) and import modal (file picker, file drag-and-drop, and paste; OpenAPI `3.x` pass-through via `yaml` rejecting Swagger `2.0`, preserving unknown keys and `x-*` extensions verbatim, replacing the active draft as a single undo step); non-blocking `@scalar/openapi-parser` warnings remain an upcoming slice.
- **OpenAPI tooling**: `yaml` for serialization/parsing; `@scalar/openapi-parser` strictly as an async, debounced background observer for non-blocking warnings.
- **Testing**: `@playwright/test` as the single test runner—behavior-first black-box checks on pure OpenAPI `3.1` data/store transforms, and observe-after browser + chaos probes on visual UI slices.
- **CI & deployment**: GitHub Actions (`.github/workflows/pr-check.yml`) runs deterministic checks (`npm ci`, `typecheck`, `lint`, `build`, `test`) on Pull Requests targeting `main` only; Cloudflare Workers Builds deploys static assets from `dist/` via `wrangler.jsonc` (Node `24` via `.node-version`), including PR previews (`previews: {}`).

## Workspace Commands & Layout

- **Commands**:
  - `npm run dev` — start local Vite dev server.
  - `npm run typecheck` — run `tsc -b` across `src/`, configs, and `tests/`.
  - `npm run lint` — run ESLint across TypeScript/React files.
  - `npm run build` — typecheck and emit portable static assets to `dist/` (`base: './'`).
  - `npm test` — build `dist/`, serve on a per-directory port (safe for parallel worktrees/agents), and run `@playwright/test`.
- **Flat layout**:
  - `src/components/ui/` — replaceable `shadcn/ui` primitives (`npx shadcn@latest add <component> -y`); keep OpenAPI domain logic out of this folder.
  - `src/lib/` — plain utilities and pure OpenAPI `3.1` helpers.
  - `tests/` — Playwright pure-TS data checks and browser observational/chaos probes.

## Foundational Skills

Portable playbooks live in `.agents/skills/` following the open `SKILL.md` standard. Read the matching skill before acting on its domain:

| Skill | When to Load | Path |
| :--- | :--- | :--- |
| `architect-sync` | Hitting an undecided design fork, proposing options, adding dependencies, or recording ratified architecture | `.agents/skills/architect-sync/SKILL.md` |
| `static-web-craft` | Implementing static web UI, drag-and-drop lifecycles, client-side storage, or asset packaging | `.agents/skills/static-web-craft/SKILL.md` |
| `expressive-ui` | Designing, styling, or modifying visual components, M3 Expressive shapes/tokens, popovers, or animations | `.agents/skills/expressive-ui/SKILL.md` |
| `openapi-domain` | Modeling, importing, mutating, validating, or exporting OpenAPI specs (JSON/YAML) | `.agents/skills/openapi-domain/SKILL.md` |
| `observational-testing` | Writing, running, or reviewing tests, smoke probes, and chaos checks | `.agents/skills/observational-testing/SKILL.md` |

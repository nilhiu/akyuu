<div align="center">

# Akyuu

**A drag-and-drop OpenAPI 3.1 spec creator that runs entirely in your browser.**  
Zero backend. Zero accounts. Open to anyone, anywhere.

**[Try it live → akyuu.nilhiu.live](https://akyuu.nilhiu.live)**

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/workspace-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/workspace-light.png" />
  <img alt="Akyuu 3-column OpenAPI 3.1 workspace editing the Gensokyo Chronicle API with grouped paths, YAML sample editing using !opt, and reusable schema templates" src="docs/screenshots/workspace-light.png" />
</picture>

<p align="center">
  <sub>Adapts to your GitHub theme automatically — toggle the sun/clover button in the app to switch between <strong>Akyuu Light</strong> and <strong>Midnight Chronicle</strong>.</sub>
</p>

## What It Does

- **3-column Path Canvas (`Method` | `Request` | `Responses`)** — work on one endpoint at a time instead of scrolling a 1,000-line YAML wall.
- **Auto-grouped Paths & live `{param}` syncing** — paths automatically nest by URL prefix (with single-undo bulk prefix rename and delete), and typing `{slug}` in the path bar syncs the path parameter across every method.
- **Write YAML/JSON examples, get OpenAPI 3.1 schemas** — object fields default to `required`; tag optional fields with `!opt`, toggle `{}` to peek at the inferred schema, and keep clean `example` payloads automatically.
- **Drag-and-drop `$ref` templates** — build reusable `components.schemas` templates in the sidebar and drag them onto Request/Response bodies or straight into a YAML editor.
- **Lossless Import & Export** — import OpenAPI 3.x YAML or JSON (file picker, drag-and-drop, or paste) and export clean OpenAPI 3.1 YAML or JSON. Unknown keys and `x-*` vendor extensions survive round-trips intact.
- **Built for real-world messiness** — batched Undo/Redo, automatic `localStorage` drafts, and a built-in recovery inspector if local storage ever gets scrambled.

## Write Examples, Not Boilerplate

Type plain YAML (or JSON) with `!opt` for optional fields and `$ref` for reusable templates:

```yaml
title: Yukari Yakumo
threatLevel: 5
humanFriendly: false
nickname: !opt Gap Sage
sightings: !opt
  - Hakurei Shrine
  - Human Village
profile:
  $ref: YoukaiProfile
```

<details>
<summary>See the OpenAPI 3.1 schema Akyuu writes for you</summary>

```yaml
schema:
  type: object
  properties:
    title:
      type: string
    threatLevel:
      type: integer
    humanFriendly:
      type: boolean
    nickname:
      type: string
    sightings:
      type: array
      items:
        type: string
    profile:
      $ref: "#/components/schemas/YoukaiProfile"
  required:
    - title
    - threatLevel
    - humanFriendly
    - profile
example:
  title: Yukari Yakumo
  threatLevel: 5
  humanFriendly: false
  nickname: Gap Sage
  sightings:
    - Hakurei Shrine
    - Human Village
```

</details>

## Why "Akyuu"?

Named after **Hieda no Akyuu**, the chronicler of Gensokyo—because someone has to write down the API before everyone forgets whether `threatLevel` was an integer or a string. Its Material 3 Expressive Light and Dark palettes (wisteria, matcha, sakura, buttercup, and crimson obi) are drawn directly from her outfit.

## How This Project Is Built

Akyuu is openly vibe-coded: a human does the architecting, and an AI writes the code.

That split does not mean there are no rules. Every decision and line of code follows three axioms for stability and longevity:

1. **Chasing perfection is a disease.** Neither human nor AI can guarantee perfection; working clarity beats endless polish and speculative design.
2. **Occam's razor.** Words, code, and implementation all drift toward complexity. Simplicity always wins, even over a clever argument for complexity.
3. **Assume anarchy.** Software is inherently chaotic. Embrace messy reality instead of fighting it, and write tests that observe behavior rather than control internals.

> **Assume anarchy, in practice:** Press `Escape` mid-drag, refresh halfway through typing, import a vendor-heavy OpenAPI 3.0 spec full of `x-*` extensions, or corrupt `localStorage['akyuu:draft']`—Akyuu shrugs and keeps going.

## Run Locally & Host Anywhere

```bash
npm install
npm run dev        # Start local Vite dev server
npm run build      # Typecheck and emit portable static files into dist/
npm run typecheck  # Run TypeScript checks across src/ and tests/
npm run lint       # Run ESLint
npm test           # Build dist/ and run Playwright checks + chaos probes
```

Akyuu builds with relative asset paths (`base: './'`) and needs **no server**. Drop `dist/` onto Cloudflare Workers/Pages, GitHub Pages, Netlify, S3, or any static file host.

## Tech Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 + shadcn/ui · `@dnd-kit/react` · Zustand + Immer + Zundo · `yaml` · `@playwright/test`

## License

MIT — see [LICENSE](./LICENSE).

---
name: observational-testing
description: >-
  Operationalizes Axiom 3 ("Tests shouldn't control it, they should observe")
  and Axiom 1. Use whenever designing, writing, running, or modifying tests,
  browser probes, chaos checks, or bug reproductions in Akyuu.
---

# Observational Testing

Standard test suites try to *control* software—mocking internals, freezing call counts, and failing whenever HTML structure or private helpers change. In Akyuu, **tests observe reality under chaos**.

## 1. Observe From the Outside

- Use `@playwright/test` as the single test runner for both pure TypeScript data checks and real browser probes (no second unit-test framework).
- Run against the real static bundle in a real browser (or against real, unmocked data functions for pure spec transforms).
- **Avoid mocks, spies, and stubs.** Do not assert how many times an internal helper ran, what private state looks like, or which internal CSS classes were toggled.
- Interact the way a chaotic human does: drag, drop, cancel mid-drag, type strange strings, delete referenced items, reload, and export.

## 2. Spec-First Data, Observe-After UI

- **OpenAPI `3.1` data & store logic (Behavior-First)**: Before implementing pure spec transforms, `$ref` handling, `x-*` preservation, undo boundaries, or YAML/JSON round-trips, write a black-box check defining plain draft input -> expected OpenAPI `3.1` output or non-crashing recovery.
- **Visual drag-and-drop UI (Observe-After)**: Never write failing UI tests before the UI exists or lock temporary `shadcn/ui` markup into selectors. Build the minimal working UI slice first, then attach Playwright browser probes to observe real interactions and chaos behavior.

## 3. Embrace Anarchy Inputs

Good probes explore messy sequences rather than happy-path scripts alone:

- Out-of-order assembly (dropping a response before a path exists, linking then deleting a schema).
- Weird payloads (empty strings, special characters in paths like `/users/{id}`, malformed imported specs, corrupted `localStorage`).
- Rapid or interrupted UI gestures (`Escape` mid-drag, double-drops, reload right after edit).

## 4. Record What Happened Clearly

An observational test should tell a human or agent **what the system actually did**:

- Capture uncaught page errors, unhandled promise rejections, and console errors.
- Inspect whether the UI stayed alive and interactive after chaos.
- Capture and compare or log the actual exported OpenAPI output and user-visible warnings.
- When behavior shifts, make the diff or observation legible so the Architect and Coder can judge whether the new behavior is healthy or broken—rather than fighting brittle assertion walls.

## 5. Reject Coverage Theater (Axiom 1)

- Never chase 100% coverage metrics or write tautological unit tests to inflate test counts.
- Fewer probes exercising real chaotic flows beat hundreds of brittle unit assertions.

## 6. Verification

- Run the observational probes directly and read their actual output/logs—never trust a silent exit code without checking what was observed.

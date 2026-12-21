---
name: architect-sync
description: >-
  Enforces the Human-Architect / AI-Coder workflow and Occam's razor before
  structural changes. Use whenever starting a new feature area, encountering an
  undecided architectural choice, considering a dependency, changing data
  shapes, or recording an approved architectural decision.
---

# Architect Sync

Keep the boundary between **Human Architect** and **AI Coder** sharp so Akyuu stays coherent over time.

## 1. Detect Architectural Forks

Stop and ask the Architect before writing code if a task requires any choice not already settled in `AGENTS.md` under `Current Architecture`:

- Adding, replacing, or upgrading any third-party dependency or build tool.
- Defining or changing core state shapes, storage formats, or module boundaries.
- Choosing OpenAPI version scope or import/export formats.
- Altering primary drag-and-drop interaction flows.

Routine coding inside settled boundaries (fixing bugs, writing functions, styling agreed components, adding observational probes) belongs to the Coder—do it directly without nagging the Architect.

## 2. Apply the Occam Gate Before Asking or Coding

Before proposing options or writing implementation code, filter every idea through Axioms 1 and 2:

- Can native HTML, CSS, and JavaScript do this cleanly without a package?
- Can plain objects and functions replace classes, registries, or indirection layers?
- Can this live in an existing file instead of splitting across new folders?
- Strip any option whose only advantage is "extensibility later" or theoretical purity.

When asking the Architect to choose, present **2–3 short options in plain English**, put the simplest option first, and state concrete costs honestly. Never lobby for complexity, even with a clever argument.

## 3. Record Ratified Decisions Immediately

Whenever the Architect approves a structural decision:

1. Update `## Current Architecture` in `AGENTS.md` using one short bullet per fact, replacing outdated bullets rather than piling up history.
2. Commit the `AGENTS.md` update categorically (e.g., `docs(agents): record chosen stack`) on the active working branch ahead of or alongside the implementation commits.

## 4. Verification

- Confirm no unapproved dependency or hidden architectural assumption entered the diff.
- Confirm `AGENTS.md` reflects any newly ratified decision so the next agent session inherits it cleanly.

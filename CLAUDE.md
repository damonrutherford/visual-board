# Visual Board | Claude Code project instructions

Read PRODUCT_BRIEF.md first. This is a working project name. Use UK English. Keep the application browser-based and desktop-first. Preserve existing repository conventions and instructions. Record decisions and test evidence in the repository as development proceeds.

## First session

Inspect the repository and report what exists. Return a short plan with a proposed stack, component boundaries, data ownership, screens, high-risk experiments, ongoing costs and licensing assumptions. Sketch the main editing flow and the image review flow. Explain how concurrent typing, permissions and structural edits will work. Ask only about decisions that would materially change implementation. Wait for approval before writing application code. Approval is a message or choice from Damon naming the phase or plan.

## Implementation sessions

- Code in `experiments/` is throwaway. Do not import it into the product or copy it without rewriting it. `experiments/phase-0/README.md` has the commands.
- Work through one approved phase at a time. Read its acceptance tests first. Keep the product usable between phases. Use real persistence and multi-browser tests wherever claimed. Label prototype substitutes and remove them before claiming completion.
- Maintain one source of truth per property. Use durable IDs for every content item. Move existing records on split and merge. Keep personal display state separate. Never persist automatic layout changes triggered by a personal filter, zoom level or font preference.
- Keep permission checks on the server across HTTP, live sync, files, history, search and exports. Never log document text, image contents, secrets or invitation tokens. Keep external processing disabled until configured and authorised.
- Use reversible migrations and document setup, environment variables, test commands, backup and recovery. Keep sample data fictional. Do not add paid dependencies or publish a deployment without explicit authorisation.
- After each phase, run applicable lint, type checks, unit, integration and browser tests. Report actual results, failures, untested cases, changed files, setup commands and a short manual test script with expected outcomes. Update the decision log. Stop for review before starting the next phase.
- When instructions conflict, follow the latest explicit product decision. Surface any unresolved trade-off before implementing it. Keep deferred features out of the current phase.

## Completion standard

A control must work, survive reload where relevant, respect permissions and have an accessible keyboard path. Include loading, empty, error and recovery states. Do not claim that synchronisation, OCR accuracy or performance has been validated without recorded tests.

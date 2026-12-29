# Decision log

## 27 December 2026: revised plan approved by Damon

| Decision | Choice |
| --- | --- |
| Release shape | Two betas. Image import, exports and advanced layout move to Beta 2 |
| External image recognition | Allowed, only after the person agrees on each import. No provider chosen, no account opened |
| Board ownership | One person owns each board. No team workspace in the first release |
| Shared links | Everyone signs in |
| Hosting | EU |
| Repository | New private repository |

PRODUCT_BRIEF.md edition 2 contains these and the smaller rules approved with them. Edition 1 is in the first commit.

## 27 December 2026: findings from Phase 0 (recommendations, awaiting review)

- Store text per item, with a permanent ID. A move changes the item's place, never its text.
- Keep each line's page element in one place for life and position it. Re-parenting it loses letters or the caret.
- Set focus immediately, not on the next frame, when a new line or bubble opens.
- The canvas must do its own panning to follow the caret, because Chrome scrolls the page.
- Use PaddleOCR rather than Tesseract as the starting point for free recognition.

## 27 December 2026: look of the board

- **Decided by Damon:** the clean whiteboard style is the default. People can change the styles and formats of bubbles and text, including more fun ones.
- **Proposed, awaiting review:** bubble styles are shared, themes stay personal, and outline and fill colour always mean category. The basic style picker is in Phase 1 and the extras are in Phase 4. PRODUCT_BRIEF.md edition 3 has the detail.
- `docs/style-options.png` shows six examples. It is a drawing, not working software.

## 27 December 2026: Phase 1 approved by Damon

- **Decided by Damon:** a bubble's colour comes from its category only. Phase 1 (capture) can be built.

## 27 December 2026: choices made while building Phase 1

- Database changes are plain SQL files with a matching file to reverse each one. Drizzle was dropped because it does not write the reverse step.
- `npm run try` uses PGlite, which is PostgreSQL packaged for Node.js, so the app can be tried without installing a database.
- "Saved" appears only after PostgreSQL confirms the write, not when the server receives the edit.
- Access is checked in one place, `src/server/access.ts`. Open connections are checked again as edits arrive, so signing out stops them.
- **Prototype substitute:** without `SMTP_URL`, account emails are saved as files and addresses are not verified. The server refuses to start that way unless it is on localhost.
- Each pasted item has at most one level of nesting below a line or section, as in the brief. Deeper levels are brought up to it.
- A list straight under a plain line belongs to that line when pasting several bubbles.
- Bubbles that grow, for example by changing shape, can overlap a neighbour. The board does not move other bubbles by itself.

## 29 December 2026: a web version that needs no server

- **Asked for by Damon:** open the app from a web address with nothing to download, and keep everything in GitHub, as Impromptu Studio does.
- **My reading:** GitHub Pages serves files only, so this version has no accounts and saves boards in the browser. It uses the same canvas, model and tests. The server version stays, because Phase 2 sharing needs it.
- `src/client/mode.ts` chooses the version when the app is built. `BoardLink` is the boundary: one link saves to the server, the other to the browser.
- Each change is stored as its own record and never overwrites another, so two tabs cannot undo each other's work.
- A backup file is included now, ahead of the exports planned for Beta 2, because clearing browser data would otherwise lose every board.
- Opening a backup combines it with a board that is already there. It never replaces newer work.
- **Open, for Damon:** whether the repository becomes public or moves to a paid plan. GitHub's free plan offers Pages only for public repositories.

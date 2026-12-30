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

## 30 December 2026: colours, marker pen, copying, dates, spacing and arrows

**Decided by Damon**

- A bubble can have its own colour. Its category stays as a label. This replaces the decision of 27 December that colour comes only from the category.
- Choosing a palette changes the colours on offer. "Recolour whole board" is a separate button. The palettes are Pastel, Fluoro, Bold, Earthy, Ocean and Greyscale.
- The marker pen goes round the whole bubble, in three widths, and its ends cross.
- "Copy to…" copies a line and what is under it to one or several bubbles or sections. Copied tasks start unticked.
- Dates in any line become "Tue 5 Jan 2027", day first. Amber within the board's days of warning (3 at first), orange on the day, red after. Ticking a task clears it.
- A dropped bubble slides to free space. A growing one moves its neighbours. Old overlaps are sorted out on opening, with Undo. A board setting keeps bubbles of one colour together.
- Arrows were planned for Phase 4 and date warnings for Phase 3. Both are partly built now at Damon's request.

**Choices made while building**

- A date is kept as the words in the line and nowhere else. There is one record of it, it copies and exports with the text, and older copies of the app still show it. Owners, reminders and My Tasks in Phase 3 can read it from there.
- A date with no year means the next one, unless it was within the last 30 days. "24/7" is left alone. Undo brings back what was typed, and it is not changed again while the board stays open there.
- "Today" follows the reader's device. The brief's time zone for each board is still to do.
- Warnings are given in words ("in 2 days", "3 days over") as well as colour. An answered question clears its warning, like a ticked task.
- With colours kept together, bubbles with no colour or category stay where they are. A bubble dragged away from its colour returns, with a message saying why.
- Only a person's own change makes bubbles move. Undo, redo, trying out a style and changes from another tab do not.
- Moving a bubble by keyboard steps over whatever is in the way.
- Arrows are drawn behind bubbles so they never cover words. Deleting a bubble hides its arrows, and restoring it brings them back.
- New information is stored beside the old in the same document format, so existing boards and backups open unchanged.

## 30 December 2026: outline and background coloured separately

- **Asked for by Damon:** choose the colour of the bubble and of its background independently. Read as the outline and the fill inside it, not the board behind the bubbles.
- The Style panel offers Both, Outline only and Background only. Colouring one part leaves the other exactly as it looked. White is offered for the background.
- A background is stored only when it differs from the outline, so bubbles coloured earlier look the same.
- "Keep bubbles of the same colour together" goes by the background, because that is the colour people see most. A white bubble goes by its outline.

## 30 December 2026: circles, duplicating lines and removing arrows

- **Asked for by Damon:** a circular shape, no copying to the bubble a line comes from, duplicating within a bubble, and a way to find how to remove an arrow.
- Circle is always a true circle that holds all the text, so a long list makes a very large one. It does not turn into an oval.
- "Copy to…" lists other bubbles only. **Duplicate** (Ctrl or ⌘ + D) repeats a line, with what is under it, straight below, in one undo. Copies of tasks start unticked, as with "Copy to…".
- Arrows can be removed from the bar beside a selected bubble as well as from the arrow. With one bubble selected this covers every arrow touching it, and with several only the arrows between them.

## 30 December 2026: fading finished bubbles

- **Asked for by Damon:** fade out a bubble that has no active actions. Read as every task in it being ticked. Bubbles that never had a task do not fade. Whether plain notes should fade too is **open, for Damon**. The rule is one line, `isFinished` in `src/shared/model.ts`.
- It is a board setting, off to begin with, and only changes how a bubble looks. Open questions and undecided decisions do not count as tasks.
- A selected bubble returns to full strength. Faded text is below the usual contrast standard on purpose, so select the bubble to read it comfortably.

## 30 December 2026: more shapes, and a straight left edge

- **Asked for by Damon:** an oval, any other useful shapes, and text that starts on one vertical line instead of following the shape. Read as alignment, not a visible line down the side.
- Added oval, rectangle, diamond (a choice or decision), hexagon and signpost (a step that leads somewhere). A diamond needs about twice the width and height of its text, so it suits short text.
- In a bubble with tasks, questions or lists, the tick boxes, signs and bullets hang to the left and the words line up, heading included. Sub-items and lines in a section are still indented.
- "Centre" used to centre every line, which made the text follow the shape. It now centres only the heading. Bubbles already set to Centre change in the same way.

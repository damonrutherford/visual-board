# Phase 1 evidence: capture

27 December 2026. All results are from one Linux computer with 4 processor cores and no graphics card, running the built app with PostgreSQL 16.

![The board, with sample content](phase-1-board.png)

## Acceptance tests

| Test in the brief | Result |
| --- | --- |
| Six lines become six bubbles and survive rearranging and a reload, using only the keyboard | Passed in Chrome 159, Firefox 162 and WebKitGTK 2.52 |
| Every shape holds 40 lines without clipping | Passed in all three. 6 shapes at 3 text sizes, 18 combinations each. Every line's edges were checked against the drawn outline |

## Automated tests

| Suite | Result |
| --- | --- |
| Lint and type checks | Clean |
| Unit and integration | 56 of 56 passed |
| Browser cases | 21 of 21 passed in each of the three browsers, counting the speed case, which runs alone |
| Known vulnerabilities in dependencies (npm audit) | 0 |

The browser cases act through the keyboard, pointer and visible controls. Paste uses the real clipboard in one case and simulated paste events in the others. They cover typing and list keys, all four item types, paste, styles, formatting, line selection, dragging, undo, deletion and recovery, zoom at 50% and 200%, shortcuts, boards, quick capture, password reset, and a second person being refused a private board.

Recovery: the server was killed without warning after the page said Saved. More was typed while it was down. After a restart, both the saved and the offline words were there. This passed in all three browsers, with the tab kept open. Typing offline and then closing the tab loses that text. The offline queue is in Phase 2.

Accessibility: axe-core found no WCAG 2.2 A or AA faults on eight screens in each browser. Automated checks find only some faults.

## Typing speed

Time from a key press to the next drawn frame, on a board with 61 bubbles and 300 lines, 49 key presses per run.

| Browser | Middle value | 95th percentile |
| --- | --- | --- |
| Chrome | 13 ms | 27 ms |
| Firefox | 12 ms | 21 ms |
| WebKitGTK, two runs | 22 and 21 ms | 97 and 86 ms |

WebKitGTK is close to the 100 ms limit used in this test, and went over it when several browsers ran at once. This computer draws without a graphics card, so check it in Safari on a Mac before relying on either reading.

## Faults found by these tests and fixed

- Starting a new bubble straight after a paste could be interrupted, so the next paste went to the canvas instead of the line.
- Sign-in limits treated every visitor as one address. They now use the real address, and a made-up one does not get around them.
- The Serif heading font showed the computer's own serif font.
- A plain line followed by an unindented list was pasted as separate bubbles.

## Repairs after the first run on Windows

- The build failed on Windows because `Canvas.tsx` and `canvas.ts` differed only in capitals. The first is now `CanvasView.tsx`, and a test refuses such pairs.
- On localhost the app answered other devices on the same network. It now answers only its own computer. A request to the test computer's network address was refused.
- A web address such as `localhost.example.com` was accepted as localhost, which would have allowed running without email. It is now refused.

Unit, integration and browser suites were run again on Linux afterwards, and passed. The speed case was not repeated. The app has been started on one Windows computer, with the same rename made by hand. The integration and browser tests have not run there.

## Not tested

- Safari and Edge themselves. WebKitGTK shares Safari's engine but is not Safari
- macOS, the full script on Windows, trackpads, touch and high-density screens
- Screen readers, and people using the app
- Pasting directly from Word, Google Docs and Outlook. Only sample HTML was used
- Real email delivery, and running on a hosting service
- Boards larger than about 60 bubbles
- Two people editing together, which is Phase 2

## Known limits

- A bubble that grows can overlap its neighbour. Nothing moves by itself.
- Without an email service, addresses are not verified and reset emails are saved as files. This mode works only on localhost.
- Pictures and files cannot be pasted yet. The app says so.
- One copy of the server only.

## What changed

Everything in `src`, `migrations`, `public`, `tests` and the project's root settings files is new in this phase. The commands are in README.md.

## Try it yourself (about ten minutes)

Follow "Try it on your computer" in README.md, create an account and a board, then:

| Do this | You should see |
| --- | --- |
| Press N, type a heading, press Enter and type three lines | One bubble that grows with the text |
| Press Tab on a line, then Shift + Tab | The line moves in, then back out |
| Press Ctrl or ⌘ + full stop on a line and choose Task | A checkbox. Ctrl or ⌘ + Enter completes it |
| Make a line a Question and select Add answer | Your answer appears below it, with your name and the date |
| Press Escape, then S, and choose a shape, font and sticker | The bubble changes as you point at each option |
| Choose a category in the same panel | The colour and label change together |
| Copy six lines from a document, press Escape and paste | A preview offering several bubbles, one bubble or one note |
| Drag across several lines, then press Tab or Delete | Whole lines are selected and change together |
| Drag a bubble by its edge or handle, then press Ctrl or ⌘ + Z | It moves, then returns |
| Delete a bubble, then open Deleted | It can be restored |
| Wait for Saved, then reload | Everything is as you left it |
| Sign out and open the board's address | The sign-in page, with nothing from the board |

# Phase 0 evidence

27 December 2026. **Recommendation: continue to Phase 1, with two checks still open:** real handwriting, and Safari and Edge themselves.

| Question | Result |
| --- | --- |
| Can two people type in a line while a third moves it? | Yes, with the third design tried. 84 of 84 final rounds kept every letter once |
| Does editing work on a zoomed canvas? | Yes, within a line, at 50%, 100% and 200%. An ordinary drag cannot select across lines |
| Can the ring grow without clipping or moving text? | Yes, to 40 lines. Very tall bubbles look poor |
| Is correcting a recognised image faster than typing? | Likely for print. Not established for handwriting |

Tested with Chrome 159, Firefox 162 and WebKitGTK 2.52.6 on one 4-core Linux machine without a graphics card. WebKitGTK shares Safari's engine but is not Safari. Edge uses Chrome's engine but was not run.

## Typing while a line moves

- **Storage:** giving each item its own text lost and duplicated nothing in 4,000 simulated runs. Keeping one text per bubble lost text in all 4,000, because a move becomes cut and paste. The simulation overlaps typing and moving on purpose, so this shows the flaw exists, not how often people would meet it.
- **Browsers:** each round had two typists, six moves by a third browser, a reload and a server restart. In 36 of the 84 rounds, one typist disconnected and kept typing offline.
- **Two designs failed first.** Moving the line's page element and restoring focus lost letters. Moving it with the newer `moveBefore` method scrambled the caret. Positioning elements without ever moving them in the page worked.
- **Two failures were in the test itself.** One typed before the caret was in place. The other compared the order of page elements, which carries no meaning. Both are fixed, and the 84 rounds were run after that.

Restart was a normal shutdown, not a crash. Losing power mid-save is untested.

## Zoomed editing

All nine combinations passed: clicking ten positions, double-click, drag selection within a line, accents, splitting a line with Enter and moving up a line. Chrome also kept an unfinished Japanese input-method character while a colleague moved the line. That was not testable in the other two.

**Known cost:** dragging from one line to another selects nothing useful. Phase 1 needs its own whole-line selection for copy, delete and move.

## Growing ring

Across six runs in three styles, none of 24,960 text corner checks fell outside the ring. Existing text did not shift within the canvas, although Chrome scrolled the whole page to follow the caret.

| Browser | Median key to screen | 95th percentile | Keys over 50 ms |
| --- | --- | --- | --- |
| Chrome, three styles | 7 to 8 ms | 20 to 21 ms | 0 of 636 |
| Firefox | 6 ms | 8 ms | 0 of 212 |
| WebKitGTK | 18 ms | 31 ms | 2 of 212 |

This was the last ten lines of a 40-line bubble on a 100-bubble board, at about 25 keys a second, with one person connected. An earlier Chrome run that sent keys with no gaps reached 181 ms at the 95th percentile, as they queued up. Ten simultaneous editors have not been tested.

At 40 lines the ring is a tall strip with a slight kink in its lower curve. The product should widen long bubbles or offer to split them.

## Image recognition

24 generated images with known text. **The handwriting samples use handwriting-style fonts, which are neater than real writing.** The scores are a best case.

| Sample | Tesseract, wrong characters | PaddleOCR, wrong characters |
| --- | --- | --- |
| Clear print | 2% | 0% |
| Handwriting-style font | 16% | 18% |
| Skewed photo | 3% | 1% |
| Glare | 55% | 1% |
| Crossed-out line | 1% | 0% |
| Two columns | 41% | 4% |

Both are free under the Apache 2.0 licence and can run on our own server, so photos need not leave it. PaddleOCR (version 3 models) is the better starting point. Both kept the crossed-out line as if it were wanted, and columns must be separated by our own code.

Correcting PaddleOCR's print results would take 1 keystroke where typing takes 398. For the handwriting-style font it is 72. No person was timed.

## Still open

- Real whiteboard photos, containing nothing confidential
- Google and Microsoft recognition, which need an account
- Safari on a Mac, and Edge
- Undo across lines, ten people at once, and a server crash

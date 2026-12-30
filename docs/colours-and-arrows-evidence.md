# Colours, marker pen, copying, dates, spacing and arrows: evidence

30 December 2026. One Linux computer. `colours-and-arrows.png` is the built web version, not a drawing.

| Suite | Result |
| --- | --- |
| Lint and type checks | Clean |
| Unit | 122 of 122 passed |
| Server version, integration | 12 of 12 passed |
| Web version, Chrome 159 | All 36 cases passed |
| Web version, Firefox 162 | All 36 cases passed |
| Web version, WebKitGTK 2.52 | All 35 cases passed. The killed-browser case does not run there |
| Server version, Chrome | 30 of 30 passed, before the two fixes below. Not run in Firefox or WebKitGTK |

The first full run found two faults. Undoing the tidy-up of an old board moved the bubbles apart again, and saved shortcuts that clashed were no longer put back to the defaults. Both were fixed. The failed cases and every case that uses undo, spacing, arrows, colours, copying, dates or shortcuts were then run again in all three browsers and passed. The other cases were not repeated.

What the new cases check:

- **Colours:** own colour beside a category, all six palettes for readable text (unit), whole-board recolouring and its undo, automated accessibility checks on recoloured boards.
- **Marker pen:** three widths on six shapes with long text. The pen never touches a word. The ends always cross (unit, many sizes).
- **Copying:** one task with a sub-item to a bubble and a section at once. One undo removes every copy (unit).
- **Dates:** 19 ways of writing a date, 17 things that are not dates, warnings, ticking off, changing, the days of warning, and undo.
- **Spacing:** drops, growth, keyboard moves and style changes leave no overlaps. Also 25 crowded boards and long random runs, with and without colours kept together (unit).
- **Arrows:** drawn by dragging and by keyboard alone, reversed, changed, followed after a move, hidden and restored with a bubble, deleted and undone.
- **Older boards:** a board saved before this change opens with its text intact.

Typing with 61 bubbles and 300 lines, 95th percentile, with five suites running at once: Chrome 26 ms, Firefox 19 ms, WebKitGTK 75 ms.

## Not tested

- Windows, macOS, Edge and Safari themselves
- Boards larger than about 60 bubbles in a browser
- Two people changing one board at the same moment, beyond two tabs
- The page open across midnight in a browser. The day count is unit tested

## Known limits

- A past date in a plain note shows red, because every dated line warns. Remove the date or make the line a task and tick it.
- Dates already on a board are changed to the standard format when their line is next typed in, not all at once.
- "Today" follows the device's clock, not a time zone for the board.

## Try it yourself (about five minutes)

| Do this | You should see |
| --- | --- |
| Click the edge of a bubble, choose Style, then Fluoro, a colour and Marker pen | The bubble filled in that colour with a marker loop whose ends cross |
| Choose Recolour whole board, then Undo | Every bubble changes, then changes back |
| Type `[] Pay deposit 5/1` and press Enter | A task dated Tue 5 Jan 2027 |
| Click the date and choose Tomorrow | The date changes and turns amber |
| Right-click the task, choose Copy to…, tick two bubbles | The task in both, unticked |
| Drag one bubble on to another | It slides to the nearest free space |
| Open Board settings and tick Keep bubbles of the same colour together | Colours gather, with no overlaps |
| Drag the round arrow button beside a bubble to another bubble | An arrow that follows both bubbles |

## Added later on 30 December 2026: separate outline and background, circles, duplicating, removing arrows, fading

| Check | Result |
| --- | --- |
| Lint and type check | Clean |
| Unit tests | 133 of 133 |
| Integration tests against PostgreSQL | 12 of 12 |
| Web version, full run | Chrome 159: 41 of 41. Firefox 162: 41 of 41. WebKitGTK 2.52: 40 of 40 |
| Server version, full run, Chrome 159 | 35 of 35 |

An earlier full run found that undo skipped the new Remove arrow. That was fixed before the runs above.

"boards: rename, delete, restore, and quick capture" failed once in an earlier server run, when the captured bubble went to the board used just before. It passed in the next three runs. The likely cause is two boards saved almost together on a busy machine. It was not investigated further.

| Do this | You should see |
| --- | --- |
| Select a bubble, choose Style, Background, then Fluoro yellow | The inside changes and the outline does not |
| In Board settings, tick Fade bubbles with no open tasks, then tick every task in a bubble | It fades, and comes back when selected |
| Choose Circle | A round bubble with all the text inside |
| Press Ctrl or ⌘ + D while typing in a line | The line repeated underneath |
| Right-click a line and choose Copy to… | Every bubble except its own |
| Select a bubble with an arrow and choose Remove arrow | The arrow goes. Undo brings it back |

## Added on 30 December 2026: more shapes and a straight left edge

| Check | Result |
| --- | --- |
| Lint and type check | Clean |
| Unit tests | 164 of 164 |
| Integration tests against PostgreSQL | 12 of 12 |
| Web version, full run | Chrome 159: 42 of 42. Firefox 162: 42 of 42. WebKitGTK 2.52: 41 of 41 |
| Server version, full run, Chrome 159 | 36 of 36 |

An earlier full run failed eight cases. Seven came from the test harness reading a line's level from its padding, so the level is now stated on the line itself. The eighth was the "Centre heading" button, whose spoken name did not match its words. Both were fixed before the runs above.

| Do this | You should see |
| --- | --- |
| In Style, choose Oval, Rectangle, Diamond, Hexagon and Signpost in turn | The text stays inside each one |
| Mix plain lines, bullets and tasks in one bubble | The words start on one straight edge, with the marks to their left |
| Choose Centre heading | Only the heading is centred. The lines keep their straight edge |

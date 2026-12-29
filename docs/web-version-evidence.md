# Web version evidence

29 December 2026. One Linux computer, running the built web version from a plain file server that, like GitHub Pages, serves files only and under `/visual-board/`.

| Suite | Result |
| --- | --- |
| Lint and type checks | Clean |
| Unit | 46 of 46 passed |
| Web version, Chrome 159 | All 26 cases passed |
| Web version, Firefox 162 | All 26 cases passed |
| Web version, WebKitGTK 2.52 | All 25 cases passed. The killed-browser case does not run there |
| Server version, integration | 12 of 12 passed |
| Server version, Chrome | 21 of 21 passed, and Save a backup produced a readable file in a separate check. Not run again in Firefox or WebKitGTK |

In Firefox and WebKitGTK the boards case first failed in the full run, because an earlier test had left a deleted board behind. The test now puts it back. Those two cases were then run again in all three browsers and passed.

The web cases are the Phase 1 cases that need no account, plus: opening with no sign-in, opening a board's address directly, two tabs on one board, a board deleted in another tab, a long session, the browser refusing to save, moving boards by backup file, damaged and unrelated files, and the browser being killed just after Saved. Every request the page made was for its own files.

Typing on a board with 61 bubbles and 300 lines, 95th percentile: Chrome 24 ms, Firefox 19 ms, WebKitGTK 66 and 72 ms.

## Not tested

- The live address, until it is published
- Windows, macOS, Edge and Safari themselves
- Safari's habit of clearing a site's storage after about a week without a visit
- Boards larger than about 60 bubbles

## Known limits

- Boards stay in one browser on one device, unless moved with a backup file.
- Anyone who uses the same browser profile can open the boards. There is no password.
- Other pages published at damonrutherford.github.io share the browser's storage area with this one, so they could technically read it.

## Try it yourself (about five minutes)

| Do this | You should see |
| --- | --- |
| Open the address | Your boards, with no sign-in |
| Create a board, press N and type a few lines | A bubble that grows, then Saved |
| Reload, then close the browser and open the address again | Everything as you left it |
| Open the same board in a second tab and add a bubble | It appears in the first tab too |
| On the boards page choose Save a backup | A file in your downloads |
| Open the address in a different browser and choose Open a backup | Your boards appear there |

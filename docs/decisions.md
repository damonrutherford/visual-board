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

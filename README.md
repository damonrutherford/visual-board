# Visual Board

A browser-based brainstorming board. PRODUCT_BRIEF.md says what it should become. Phase 1 (capture) is built: accounts, private boards, bubbles, the four item types, paste, categories, styles and undo. So are own colours and palettes, marker pen outlines, copying lines between bubbles, dates with warnings, automatic spacing and arrows.

There are two versions, built from the same code:

- **Web version:** opens from a web address with nothing to install and no sign-in. Boards are saved in the browser. It has no server, so it cannot share boards.
- **Server version:** has accounts and a database. Sharing in Phase 2 builds on this one.

## Web version

`npm run build:web` makes it in `dist-web`. When `main` changes, `.github/workflows/web.yml` checks it and publishes it to GitHub Pages at https://damonrutherford.github.io/visual-board/.

This needs two repository settings: GitHub Pages must be available (a public repository, or a plan that includes Pages for private ones), and Settings > Pages > Source must be **GitHub Actions**.

Boards stay in the browser's own storage (IndexedDB) and are never sent anywhere. The page's security policy blocks it from contacting any server. Clearing site data deletes the boards. **Save a backup** on the boards page downloads all of them as one file, and **Open a backup** brings them into any browser. A board that is already there is combined with the backup, never replaced. The server version can save the same file, which is how boards move from it to the web version.

To undo a release, revert the commit on `main`. Boards are not affected.

## Try the server version on your computer

You need [Node.js](https://nodejs.org) 22 or later. Nothing else has to be installed.

```
npm install
npm run try
```

Open http://localhost:3000 and create an account with any email address. Everything stays on your computer, in `.data/try`. Press Ctrl+C to stop. To start afresh, stop it and delete `.data/try`.

No email is sent in this mode. If you ask for a password reset, the message is saved as a file in `.data/try/outbox`.

## Run it with PostgreSQL

1. Create an empty PostgreSQL 16 database.
2. Copy `.env.example` to `.env` and fill it in.
3. Run `npm run migrate`, then `npm run dev` for development, or `npm run build` and `npm start` otherwise.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Required. The PostgreSQL connection |
| `AUTH_SECRET` | Required. At least 32 random characters. Changing it signs everyone out |
| `BASE_URL`, `PORT` | The address people open, and the port to listen on. Requests from any other address are refused |
| `HOST` | The network address to listen on. By default, only this computer when `BASE_URL` is on localhost, otherwise every address |
| `SMTP_URL`, `MAIL_FROM` | Account email. Required unless `BASE_URL` is on localhost |
| `OUTBOX_DIR` | Where emails are saved when there is no `SMTP_URL`. Default `.data/outbox` |
| `TRUST_PROXY` | Set to `yes` only behind a reverse proxy that adds the visitor's address to `X-Forwarded-For` |
| `DB_POOL_SIZE` | Database connections. Default 10 |
| `RATE_LIMIT` | `off` disables sign-in limits. For testing only |

Run one copy of the server. Two copies would not yet share live edits with each other.

## Tests

```
npm run lint
npm run typecheck
npm run test:unit
TEST_DATABASE_URL=postgres://… npm run test:integration
npm run build && TEST_DATABASE_URL=postgres://… npm run test:browser
npm run build:web && npm run test:web
```

`TEST_DATABASE_URL` is a PostgreSQL server where the tests may create and delete databases named `vb_test_…`. Never point it at real data.

Browser tests need Chrome with ChromeDriver, Firefox with GeckoDriver, and WebKitGTK with WebKitWebDriver. Set `CHROME_BIN`, `CHROMEDRIVER`, `FIREFOX_BIN`, `GECKODRIVER` and `WEBKIT_BIN` if they are not found. Run WebKit under `xvfb-run -a` when there is no display. `npm run test:browser -- firefox undo` runs one browser and the cases matching "undo". Run the `speed` case by itself.

## Backup and recovery

All content, including accounts, is in PostgreSQL. Keep `AUTH_SECRET` somewhere safe as well.

```
pg_dump -Fc "$DATABASE_URL" -f board-backup.dump
createdb visual_board_restored
pg_restore --no-owner -d postgres://…/visual_board_restored board-backup.dump
```

Restore into a new database, check it, then change `DATABASE_URL` and restart. Backups are not automatic yet.

In `npm run try`, stop the app and copy the whole `.data/try` folder.

`npm run migrate -- down` reverses the latest migration. Reversing the first one deletes every board, so take a backup first.

Deleted bubbles and boards can be restored in the app for 30 days.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/shared` | The board model, paste, dates, spacing, shapes and styles, used by the browser and the tests |
| `src/server` | Accounts, permissions, saving and live connections |
| `src/client` | The interface |
| `src/client/web` | Saving in the browser, for the web version |
| `migrations` | Database changes, each with a way back |
| `docs` | Decisions and test evidence |
| `experiments` | Throwaway Phase 0 tests |

The fonts in `public/fonts` are under the SIL Open Font License. The licence texts are beside them.

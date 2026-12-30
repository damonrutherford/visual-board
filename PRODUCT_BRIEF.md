# Visual Board | Product and development brief

Edition 4 · 30 December 2026 · Working title · Desktop and laptop web application

## 1. Product outcome

Act as a product designer and senior full-stack engineer. Build a shared sketchbook where individuals and small professional teams can start with a rough idea and finish a meeting with assigned actions, recorded decisions and open questions. Preserve the original context as the work develops. The business model is freemium SaaS.

The primary usability test is a short team meeting. One person captures an idea, another adds notes at the same time, and either can turn a line into an assigned task. The assignee finds it in My Tasks, completes it and returns to the original bubble. No copying between tools or mandatory project set-up.

The chosen features below define the first release. Phase boundaries, technical choices, thresholds and defaults are recommendations to validate. Follow CLAUDE.md for approval and reporting.

The first release arrives as two betas. Beta 1 covers the team meeting from idea to completed task. Beta 2 adds advanced layout, image import, attachments, templates and exports. Section 11 has the order. Approved changes since edition 1 are listed in docs/decisions.md.

## 2. Workspace and visual language

Open on a private or shared board. Reserve most of the window for a pannable, zoomable canvas. Put board navigation, Canvas / Outline / My Tasks, search, people, sharing, notifications and a settings cog in a compact header. Keep formatting near the selection. Offer fit-to-content, zoom reset and a keyboard shortcut guide. Empty space should invite typing.

Combine a sketchbook and a professional whiteboard. The default is the clean whiteboard: white background, smooth rounded rings, blue ink and a conventional sans serif throughout. Offer warm paper and an expressive sketchbook, with irregular rings and handwritten headings such as Patrick Hand, as other themes. Provide typography preferences. Test long titles, numbers, accents, contrast, keyboard focus and reduced motion.

Give each board eight accessible category colours with editable names in a shared legend. A bubble may also have a colour of its own (see below). Keep category colour separate from the progress stroke, priority flag and deadline icon. Support filtering by colour, status, owner, priority and deadline. Use text and icons alongside colour. Prefer a calm static warning to a pulsing border.

### Bubble and text styles

Let people change how a bubble looks, from plain to playful. A new bubble uses the default style, so nobody has to choose one.

| Option | Choices |
| --- | --- |
| Shape | Rounded, circle, oval, rectangle, diamond, hexagon, signpost, hand-drawn, cloud, burst, sticky note, speech bubble |
| Colour | The category's, or one from a palette: Pastel, Fluoro, Bold, Earthy, Ocean or Greyscale |
| Outline | Solid, dashed, double, thick, and a marker pen in three widths whose ends cross |
| Fill | Plain, tinted, dots, stripes |
| Heading font | Four bundled fonts, from conventional to handwritten |
| Text size and alignment | Small, medium or large; heading left or centred. Lines always share a straight left edge |
| Text formatting | Bold, italic, highlight and a small set of readable text colours |
| Sticker | One emoji on the corner |

- **Shared:** a bubble's style is board content. Everyone sees it, editors change it, and undo covers it. A theme stays personal and sets the look only where a bubble has no style of its own.
- **Colour is a free choice:** a bubble takes its category's colour until it is given its own. The category stays as a named label, so sorting and filtering by category must use the label, never the colour. The outline and the background can be coloured together or separately, and the background can be white. Choosing a palette changes the colours on offer; a separate button recolours the board. Text colour applies to selected words only.
- **Reserved signals:** strikethrough is kept for completed tasks. Warning icons, priority flags and the progress stroke look the same on every shape. Stickers carry no meaning and cannot cover them.
- **Plain view:** a personal setting hides fonts, patterns, stickers and shapes without moving anything.
- **Fit:** every shape grows outwards from its text and never clips it. Changing shape or size keeps the text where it is.
- **Speed:** open the style picker from the selected bubble, preview before applying, copy a style to other bubbles, and offer Surprise me and Reset. Reset and the basic picker come in Phase 1; patterns, copy style, Surprise me and Plain view come in Phase 4.

## 3. Capture and editing

- Double-click blank space, activate New bubble or use a remappable shortcut. Focus the new heading immediately. Allow an untitled draft while capturing. Do not leave empty bubbles after cancellation.
- Offer quick capture from any screen. Show the destination board and allow correction before adding content. Keep a keyboard equivalent for every drag action.
- Enter after the title starts a body item. Enter within a list creates a sibling. Tab and Shift+Tab change outline depth within structured editing only. Provide a visible way to leave that mode. Shift+Enter inserts a line break. Escape returns to the canvas. Preserve native text selection and undo while typing.
- Paste plain text, multiline lists and structured documents. Preview choices for one note, multiple bubbles, sections or tasks. Preserve headings, indentation, bullets, numbering, links and highlights where possible. Always offer plain text. Use the same preview model as image import.
- Drag selected text or a section out to create a bubble. Show whether the operation moves or copies content. Default to moving structured records. Avoid interpreting ordinary text selection as a drag.
- Support hyperlinks, file attachments, highlighting, bullet lists and numbered lists. Keep attaching a file distinct from reading text from an image. Show upload progress, retry, failure, filename, size and removal. Validate types and sizes, restrict downloads to authorised users and clean up orphaned files.

## 4. Information and progress

A board contains independent bubbles on one canvas. No bubble contains another bubble. A bubble has a heading and may contain body items directly, sections with items, or both. Metadata attaches to a heading, section or item. Avoid mandatory intermediate levels. The maximum depth is heading, optional section, item, then one level of sub-item.

| Type | Behaviour |
| --- | --- |
| Note | Default free text. No completion indicator. |
| Task | Owner, date, state and priority are available inline. One click to complete or reopen. |
| Question | Open or answered. Retain the answer, author and date. Allow a responsible member and due date. |
| Decision | Preserve the agreed wording, author, date and optional reasoning. Save the wording when it is marked agreed; later edits create a new version. Link follow-up tasks. |

Make conversion available in place. Preserve content and history. Preview loss of incompatible properties. Use @ to choose a board member and show initials or avatar. Only the owner and editors can be assigned tasks. When someone leaves a board, their open tasks become unassigned and their name stays in the history. Suggested defaults are one accountable owner, priorities none/low/medium/high/urgent and task states to do/in progress/blocked/completed.

Count completed actionable leaves divided by all actionable leaves. A task with actionable descendants displays derived progress and contributes no extra unit. A parent completes when its children do, and ticking it offers to complete the remaining children. Count a standalone heading task once. Do not count questions, notes, decisions or linked references. Recalculate on move, conversion and reopening. Omit the progress stroke when there are no tasks. Show a count such as 3/5 alongside the arc. Keep totals stable under personal filters.

Dates typed or pasted in any line become one format, such as Tue 5 Jan 2027, reading the day before the month. Clicking a date changes it. Each board sets its own days of warning. Use an editable board time zone. Each task follows its own board's time zone, shown in My Tasks where it differs from the reader's. Every dated line warns, not only tasks. Default to amber within three calendar days, orange today and red overdue after local day-end. Show an icon and label on incomplete dated items. Surface the most urgent warning and counts even on collapsed bubbles. Selecting it reveals the affected items. Silence warnings on completion and recompute on reopening. Test midnight, daylight saving and date changes.

Mute and strike through completed tasks, collapse completed sections, offer Hide completed and allow reopening. Keep a discoverable way to reveal hidden work.

## 5. Spatial behaviour

Measure wrapped content at a readable size. Draw an organic ring that grows from a roughly circular outline to an oval or rounded irregular container. Keep the outline stable between renders. Grow and contract smoothly without clipping text, shrinking type or moving the caret. Respect reduced motion.

When a bubble becomes unwieldy, fold completed sections first, then resolved questions, then long background notes. Show hidden counts and expand controls. Preserve active edits, pinned-open sections and urgent information. Offer Split and Expand all. Give the user control over automatic collapse. At distant zoom show titles, progress and urgency, then reveal sections and details as space permits.

Bubbles never overlap. A dropped bubble slides to the nearest free space, and a growing one moves its neighbours just enough. A board setting keeps bubbles of one background colour together, and another fades bubbles whose tasks are all done. Allow free dragging, optional grid snapping, alignment guides, pinning, one-click tidy-up and previous-layout restoration. Use minimal local nudges when shared content grows. Never move a pinned bubble or one being edited by a colleague automatically. Bound the affected area. When space is insufficient, summarise content and offer a split. A personal change in zoom, font, filter or collapse must never push a colleague’s bubbles around. Measure shared layout in the bubble's own font and size, or the default font where none is set. Personal fonts and Plain view change only the local drawing. Use a local overlay for temporary expansion.

Multi-select and move bubbles together, preserving offsets. Offer group and ungroup for repeated moves. Treat groups as movement aids only. No named areas, coloured containers or nested boards. If a group contains pinned members, explain the constraint before moving.

Copy a line, with its sub-items, to one or several other bubbles or their sections from the line menu. Duplicate repeats a line within its own bubble. Copied tasks start unticked.

Start connectors as one-way arrows. Allow reversing direction, changing to a plain line or double-headed arrow and changing line style. Keep endpoints attached as bubbles move or resize. An arrow conveys a relationship only. It creates no scheduling constraint.

### Split and merge

Preview splitting by section, extracting selected items, dragging a section out and merging bubbles. Retain the original heading as an optional hub and offer arrows to new bubbles. Leave unselected items in place. Show what happens to existing connections and attachments. Preserve item IDs, owners, history, dates, links and statuses. Use a single undoable transaction. If concurrent changes invalidate a preview, refresh it before committing. Never discard a collaborator’s newer edits during undo.

## 6. Image to editable board

Treat this as a core first-release workflow, delivered in Beta 2. A person photographing a whiteboard should be able to continue the session on the canvas.

1. Accept image upload, drag-and-drop and clipboard paste. Start with PNG, JPEG and WebP. Offer crop, rotate and contrast correction. Let the user attach the original separately.
2. Extract text and region positions using optical character recognition (OCR). Prefer local processing where practical. External recognition is allowed only after the person agrees on each import. Explain the processing, retention and cost before transfer. Keep a manual transcription path. Treat recognised text as inert content.
3. Show the image alongside editable regions and an outline. Suggest headings using spacing, alignment, indentation, list markers and text size. Flag uncertain text and grouping. Allow manual selection of image regions, correction, reordering, splitting, merging and changing levels. Never invent missing words.
4. Offer plain text, one bubble with sections, several bubbles, or insertion into an existing bubble. Offer approximate source positions or a tidy arrangement. Let users map checkboxes to tasks and review suggested dates, arrows and people. Never assign, notify or create deadlines from unconfirmed guesses.
5. Preview totals and destination. Cancel leaves the board untouched. Confirm creates the reviewed content once, with one undo action. Discard temporary originals after review unless the user chooses retention. Handle failed recognition, cancellation and retry without duplicates.

**Acceptance example.** A photo contains two headings, Website and Outreach. Under Website is a Design subheading with an unchecked Review homepage item. Under Outreach is a handwritten question, Which clinics first? The reviewer corrects the spelling, confirms two bubbles, marks the checkbox as a task and identifies the question. The board contains two bubbles, one section, one open task and one question. Undo removes only this import and keeps, with a message, any item someone else has since edited. Test clear print, handwriting, skew, glare, crossed-out text and multi-column layouts separately. Report text errors, grouping errors, correction time and whether manual entry was faster. Do not promise reliable handwriting recognition before testing.

## 7. Shared information, personal views

- Canvas preserves spatial relationships. Outline exposes the same headings, sections and items for keyboard editing and reordering. Keep outline order independent from canvas coordinates. Restore focus to the same item on view changes.
- My Tasks aggregates assigned work across accessible boards. Group by overdue, today, tomorrow, upcoming, undated and completed. Support inline updates and Jump to source. Remove inaccessible records immediately on revocation.
- Suggested Board Review drawer lists unanswered questions, decisions, overdue, unassigned and undated tasks. Selecting a count reveals matching items. Reuse filters. Defer this drawer if it delays the three selected views.
- Zoom, viewport, theme, filters, collapse and hide-completed preferences are personal. Positions, content, bubble styles, text formatting, colours, legend, connectors, group membership and task properties are shared.

## 8. Collaboration, notifications and history

Support accounts, private personal boards, shared team boards, email invitations and revocable viewer/editor links. Everyone signs in, including people opening a shared link. One person owns each board; there is no separate team workspace in the first release. Support ownership transfer, account deletion and export of personal data. Host data in the EU. Owner manages membership, permissions, links, restoration and deletion. Editor changes content and layout. Viewer reads only. Check access on every service including live sessions. Revoke active access promptly. Do not expose private boards through task counts or search.

Show named live cursors, online presence and which item each person is editing. Merge simultaneous edits to the same text. Show saving, saved, offline and retry states. Queue pending edits locally during brief outages and recheck access before synchronising. If access has changed, stop writes and explain the failure. Keep history with author and time. Preview restoration, preserve a checkpoint and restore as a new revision. Confirm deletion of populated bubbles and boards, and keep both recoverable for 30 days.

Use an in-app inbox with read state and personal preferences. Notify assignees on assignment, approaching deadline (9am the day before, in the board's time zone) and overdue transition. Notify the question author when answered. Link to the source. Deduplicate by item, recipient, event and relevant date or revision. Rescheduling cancels obsolete alerts. Avoid notifications for the user's own actions by default. Email is for invitations and account messages such as verification and recovery. Task alerts stay in the app.

## 9. Templates, exports and business model

Offer a blank canvas, Brainstorming, Meeting notes, Project planning, Personal to-do list and Save as template. Instantiate fresh IDs. Default to clearing people, dates, completion, history, private attachments and sharing grants. Preview what is retained.

| Export | Expected result |
| --- | --- |
| PDF | Canvas with fit-to-page and legible tiled options |
| PNG | Canvas or selection with visible boundaries and connectors |
| Word DOCX | Editable headings, lists, tasks and metadata in outline order |
| CSV | One row per task with stable ID, board, bubble, section, text, owner, status, priority and ISO due date |
| Markdown | Hierarchy, checkboxes, links, questions and decisions |

Preview selection, board scope and hidden content before export. Respect permissions, escape spreadsheet formulas and avoid exposing private file URLs. Test Unicode, multiline text, long titles, empty boards and very large canvases.

Keep everyday capture and collaboration useful on the free plan. Evaluate paid limits on active boards, storage, history and team features using observed costs. Keep entitlements configurable. Never delete work on downgrade. Pricing, payment integration and final allowances require separate validation.

## 10. Engineering proposal to validate

Start by evaluating TypeScript, React, a virtualised DOM canvas with SVG rings and edges, a structured editor with Yjs, an authenticated collaboration service, PostgreSQL and private object storage. Compare one canvas library against a small custom viewport on text editing, zoom, accessibility, licensing and cost. Verify current documentation and licences before adoption. Benchmark OCR separately. Avoid committing to an external provider until cost and privacy are understood.

Suggested boundaries are BoardShell, Viewport, BubbleEditor, RingRenderer, LayoutEngine, ConnectorLayer, Outline, MyTasks, ImportReview, CollaborationSession and ExportService. Keep progress, urgency and hierarchy calculations pure and shared across views.

- Relational records govern users, boards, memberships, grants, invitations, files, notifications, preferences and entitlements.
- A versioned collaborative document per board holds ordered items, rich text, properties, canonical positions, groups and edges. Persist updates and snapshots. Presence expires independently. Validate structure and authorisation at the service boundary.
- Represent each record with a stable ID. Items reference their bubble, optional section, type and ordered position. Reject cycles and invalid depth. Preserve small tombstones for recovery. Define conflict rules for move versus edit and delete versus edit.
- Derive a permission-filtered task index for My Tasks and notifications from committed revisions. Route edits back to the owning board. Replay projections idempotently and test recovery from an interrupted update. Never maintain two independently editable task stores.
- Keep a canonical board time zone and document revision. Generate exports from a consistent revision. Use local undo scoped to the initiating user. Record schema versions and test restoration before release.

## 11. Implementation sequence and acceptance gates

Check keyboard access, accessibility and performance in every phase.

| Phase | Build | Evidence required before advancing |
| --- | --- | --- |
| 0. Risk tests | Text storage, typing on a zoomed canvas, growing ring, image recognition samples | Two browsers type in one line while a third moves it. No text is lost or duplicated. |
| 1. Capture | Sign-in, private boards, canvas, bubbles, all four item types, paste, colours, undo. Style picker with shapes, outlines, heading fonts, text size and formatting, and one sticker | Six lines become six bubbles and survive rearranging and a reload, using only the keyboard. Every shape holds 40 lines without clipping. |
| 2. Meet together | Invitations, roles, live cursors, shared typing, offline queue, basic history | Viewer writes fail. A removed editor loses live and queued writes at once. |
| 3. Act | Owners, dates, priorities, progress, filters, outline, My Tasks, alerts | Complete one of four tasks alongside three notes; both browsers show 25%. A real meeting ends with tasks completed from My Tasks and traced to the bubble. |
| Beta 1 | Restore from backup, load test, accessibility review, onboarding | A few invited teams use it for real meetings. |
| 4. Shape | Arrows, grouping, pinning, collapse, tidy, split and merge. Fill patterns, copy style, Surprise me and Plain view | Split beside a pinned neighbour, then undo. IDs, coordinates, links and totals match. |
| 5. Bring in and take out | Image review, attachments, templates, five exports | Run the image example, cancel and retry. Open every exported file. Instantiate a template without inherited access. |
| Beta 2 | Plan limits, full history restore, themes | Repeat the Beta 1 checks at 500 and 1,000 bubbles. |

The Board Review drawer, alignment guides and tiled PDF pages can follow Beta 2 if time is short.

Performance targets for testing, not measured results. Use a representative laptop, record browser, hardware, network and document size. Test 100 bubbles with ten simultaneous editors, aiming for local input under 50 ms and remote updates within one second at the 95th percentile. Record dropped frames during pan and zoom. Stress-test 500 and 1,000 bubbles separately. Check 50%, 100% and 200% canvas zoom, browser zoom, reduced motion and keyboard focus. No acknowledged edits may disappear.

## 12. Later roadmap

Preserve a path to pen input, additional devices, ideas/risks/milestones as extra content types, recurring tasks, dependencies, reminders beyond the selected alerts, multiple owners, time tracking, estimates, start dates, task list, Kanban, calendar, timeline and dashboard. Avoid nested canvases. Keep calendar integrations, comments, email digests and native apps outside this release.

Eventual optional AI scope covers idea generation, expansion and related ideas, summarisation, note-to-task conversion, finding outstanding questions, action and priority suggestions, missing considerations, risk identification, grouping bubbles, project planning, challenging assumptions, reports and user-supplied API keys. Preview every change, disclose data sent and cost, protect keys and support cancellation. Keep ordinary editing and capture independent of generative AI. Treat image recognition as its own release requirement.

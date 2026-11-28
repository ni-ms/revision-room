# Revision Room application

A learner edits a team draft, submits a version, and receives instructor feedback on that version. Follow that workflow through the code in this order.

| Directory or file | Responsibility |
| --- | --- |
| `src/pages` and `src/shell` | Pages provide file-based routes. In the shell, `navigation/` handles links and the account menu, and `views/` opens a class or team room. |
| `src/app` and `src/styles` | Browser request and reload handling live in `app/`. Global styles and the theme catalog live in `styles/`. |
| `src/components/ui` | Shared controls are grouped into `forms/`, `interaction/` (buttons and tabs), `display/`, and `overlays/`. Import them through the UI index. |
| `src/learner` | Start at `workspace.tsx`. The `board/` folder handles planning cards and connections, `draft/` manages shared edits and submission, and `slides/` presents, previews, and exports the deck. |
| `worker.ts` and `src/server` | The worker registers handlers from `routes/`. `domain.ts` checks access, and `core-actions.ts` opens workspaces and dispatches commands. In `rooms/`, the record room applies enrollment and draft changes and saves each submitted version. |
| `src/review` | Use `classroom/` to join a class or ask a question. Instructors manage assignments and team progress in `desk/`. In `feedback/`, they review a version and approve a checklist, and learners see their takeaways. |
| `src/providers` | Follow the feature into `enrollment/` for invitations and paid seats, `mail/` for delivery and reminders, `files/` for materials and exports, `audio/` for spoken feedback, or `jobs/` for checklist generation and quota tracking. |
| `src/shared.ts`, `src/lib`, and `src/schemas` | Define shared types, reusable logic, and persisted records. |

Run `npm run validate` to type-check the app and enforce the 85% whole-app branch coverage threshold. The report includes application files that the tests never import. Use `npm run test:unit` during development or `npm run test:coverage` to see the per-file breakdown.

Unit tests live under `tests/unit/<feature>/`. The learner, review, and server folders follow the same boundaries as `src/`. Shared fixtures live in `tests/support/`. The three Playwright suites and their runner configuration live directly under `tests/`.

UI tests exercise React components in jsdom. Worker tests use in-memory records and stub external provider calls. The quota and lease tests in `tests/unit/providers/jobs` run the ledger’s SQL against SQLite. Run `npm test` for browser smoke and API checks, or `npx deepspace test run all` to include collaboration checks with two usable test accounts.

The Playwright submission-and-feedback test uses a local class named `Revision Room browser tests`. One of the first two usable SDK test accounts must own the class and the other must be enrolled. The test creates a fresh assignment in that class for each run and checks the saved version from both accounts.

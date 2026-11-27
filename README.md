# Revision Room application

A learner edits a team draft, submits a version, and receives instructor feedback on that version. Follow that workflow through the code in this order.

| Directory or file | Responsibility |
| --- | --- |
| `src/pages` and `src/shell` | Start the app, choose a class or assignment, and open the team's room. |
| `src/learner` | Start at `workspace.tsx`. The `board/` folder handles planning cards and connections, `draft/` manages shared edits and submission, and `slides/` presents, previews, and exports the deck. |
| `worker.ts` and `src/server` | Route requests, check membership, apply draft operations, and save submission snapshots. |
| `src/review` | Show the instructor desk, publish feedback, and display learner takeaways. |
| `src/providers` | Follow the feature into `enrollment/` for invitations and paid seats, `mail/` for delivery and reminders, `files/` for materials and exports, `audio/` for spoken feedback, or `jobs/` for checklist generation and quota tracking. |
| `src/shared.ts`, `src/lib`, and `src/schemas` | Define shared types, reusable logic, and persisted records. |

Run `npm run validate` to type-check the app and enforce the 85% whole-app branch coverage threshold. The report includes application files that the tests never import. Use `npm run test:unit` during development or `npm run test:coverage` to see the per-file breakdown.

Unit tests live under `tests/unit/<feature>/`. The learner, review, and server folders follow the same boundaries as `src/`. Shared fixtures live in `tests/support/`. The three Playwright suites and their runner configuration live directly under `tests/`.

UI tests exercise React components in jsdom. Worker tests use in-memory records and stub external provider calls. The quota and lease tests in `tests/unit/providers/jobs` run the ledger’s SQL against SQLite. Run `npm test` for browser smoke and API checks, or `npx deepspace test run all` to include collaboration checks with two usable test accounts.

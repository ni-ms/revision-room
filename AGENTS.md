# AGENTS.md

Read <https://docs.deep.space/llms.txt>, then fetch the relevant documentation
page as Markdown by appending `.md`. The installed package types and CLI
`--help` describe the exact version in this project. Use your existing HTTP,
shell, and browser tools; no skill, plugin, connector, or session restart is
required. Installing the optional skill is a separate explicit choice.

## About this project

This is a **DeepSpace** app — a real-time collaborative app built on the
[`deepspace`](https://www.npmjs.com/package/deepspace) SDK and deployed to
Cloudflare Workers via `npx deepspace deploy`.

## Version control

The app's **cloud repo** on the DeepSpace platform is the default version
control; no external account is needed. The first DeepSpace push/pull/deploy
command installs its Git remote as `space`. **Don't set up GitHub (or another
git host) unless the developer explicitly asks.** With the default DeepSpace
source, commit before you deploy: the release records that commit and refuses
a dirty worktree. When the app ships from GitHub (latched from the checkout's
remote at the app's first release, permanently), deploy instead ships the
current checkout, including dirty or unpushed bytes, and records no commit
lineage for that release; use ordinary Git to decide what should be committed
and pushed. For parallel DeepSpace-source work: `workspace new -t "<task>"` →
commit → `workspace sync` → `workspace land`. Use `status`, `activity`,
`releases`, and `rollback` to recover context and inspect what is live.

## Project commands

```sh
npx deepspace auth login   # authenticate with app.space
npx deepspace dev start    # local dev server (vite + miniflare)
npx deepspace deploy       # deploy to <app>.app.space
npx deepspace push         # sync code to the app's cloud repo
npx deepspace agent tools <app> --json # discover tools and their input schemas
npx deepspace agent invoke <app> <tool> --input-file tool-input.json --json
npx deepspace add --list   # list optional features (messaging, etc.)
npx deepspace add <feature>
```

## Code quality

With the [Qlty CLI](https://docs.qlty.sh/cli/quickstart) on `PATH`, run
`npm run quality` for Qlty's ESLint checks and TypeScript. Use
`qlty smells --all` to inspect duplication and complexity. The Qlty ESLint
plugin uses the project's `package.json` and lockfile.

## Revision Room

`worker.ts` assembles DeepSpace authentication, team-scoped sockets, server
operations, and provider jobs. `src/server/domain.ts` checks class ownership and
team membership. The browser uses the assignment-and-team RecordRoom. The app
RecordRoom stores class, enrollment, paid seat, and invitation records for
server operations. Keep private file routes and provider calls behind these
same access checks.

The app owner can create classes. Set the optional `INSTRUCTOR_EMAILS` secret
for additional verified instructor accounts. Class invitations enroll learners
in the class's default team. Instructors can also invite learners to a named
team. Each learner belongs to one team per class.

Before running a normal build, run `npx deepspace auth whoami` and
`npx deepspace app init --json` as the intended owner. Paid products are
published from `src/products.ts`. The owner completes Stripe Connect under
[DeepSpace Earnings](https://dashboard.deep.space/earnings). The first deploy
provisions the app identity for hosted R2. Restart local development after
that deploy to pick up the binding.

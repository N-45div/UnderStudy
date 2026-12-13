# UnderStudy

A team's knowledge base that AI agents and people query over MCP or the web. Each answer is graded by a second model; when an answer is wrong, stale or missing knowledge, a "heal" diagnoses the cause, drafts a fix, tests it on an in-memory copy, and waits for a human to approve it. Built for Netlify's Unwrapped hackathon (judged on creativity, use of Netlify AI Gateway + Netlify Database, and polish). ROADMAP.md has the day plan.

## Layout
- `src/`: the web app (Vite + React 19, plain CSS). Routes: `/` landing, `/w/:key` a workspace (netlify.toml rewrites `/w/*` to index.html).
- `netlify/functions/api.mts`: the REST API the web app uses; route table at the top. Response shapes come from `lib/service.ts` (asks, bill, what's new) and `lib/views.ts` (workspace summary, heals).
- `netlify/functions/mcp.mts` + `lib/mcp.ts`: the MCP server at `/mcp/:key`.
- `lib/answer.ts` (answer + grade), `lib/heal.ts` (heal pipeline and statuses), `lib/seed.ts` (demo company and its demo questions).
- `netlify/database/migrations/`: schema. Add a new numbered file for schema changes; never edit an applied one.

## Checks
`npm run typecheck` and `npm run build` are local and safe: run them as often as useful and fix what they report without asking.

## Limits that matter
- AI calls only work on the deployed site. Locally (`netlify dev`) the AI Gateway answers 403 on this plan, so asks come back with `verdict: "error"` and a friendly message; the UI must show that state cleanly.
- Don't deploy (`netlify deploy`), push, or commit: each production deploy costs a meaningful share of the team's monthly credits, and the human reviews and commits.
- No new npm dependencies: keep the bundle small.

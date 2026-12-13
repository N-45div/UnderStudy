# UnderStudy build log

Entry for [Netlify Unwrapped](https://www.netlify.com/unwrapped/), week 2, theme **Work tools**.
Deadline: **Mon Dec 14, 11:59pm PT**. No production deploys after that until winners are announced on Dec 18.

**UnderStudy** is a proactive helper for knowledge work. A team's knowledge lives in Netlify Database. People and AI agents ask it questions through MCP, the web, or an API, and it answers through Netlify AI Gateway. A second model grades every answer. When the knowledge is wrong, out of date, or missing, UnderStudy diagnoses why, drafts a fix, tests the fix, and waits for one human approval. Every model call is itemized on a bill.

## Day 1 · Fri Dec 11 — foundations ✅
- [x] Research: themes, rules, primitives, and what other entrants are building
- [x] Pick the idea: a self-healing knowledge helper exposed over MCP
- [x] Project scaffold (Vite + React, Netlify Functions, TypeScript)
- [x] Database schema: workspaces, notes (with full-text search), asks, heals, routes, llm_calls
- [x] Model layer through AI Gateway: Claude (main), with GPT and Gemini for comparison; every call written to the bill
- [x] Note retrieval with Postgres full-text search
- [x] Answer and grade pipeline: cited answers, heads-ups, self-reported knowledge issues

## Day 2 · Sat Dec 12 — self-healing + MCP
- [x] Healing pipeline: diagnose (missing / stale / conflict / model) → draft fix → test on an in-memory copy → approve or reject
- [x] Background function that runs healing (up to 15 minutes)
- [x] REST API function (workspaces, ask, feedback, notes, heals, bill)
- [x] MCP server function at `/mcp/<key>`: ask_understudy, search_knowledge, add_knowledge, report_problem, whats_new, open_questions, answer_open_question
- [x] Demo company seed data with deliberate conflicts, stale notes, and gaps
- [x] Netlify project created (`understudy-app-885`) and tested locally: database, API, and MCP (handshake, tool list, search, what's new)
- [x] Team switched to the credit-based Free plan; old projects deleted. Answers use Claude Haiku 5.5, healing uses Claude Sonnet 5.5
- [x] Site-wide AI spending cap ($0.25 a day, $1 a month by default) so the demo can't drain the team's 300 monthly credits
- [x] Deployed to production and tested end to end over REST and MCP: the refund conflict was answered correctly ($0.0006), healing merged the two notes, the retest passed, and after approval the merged note was cited
- [x] Cut false alarms: a "stale" self-report on a confidently grounded answer no longer opens a heal (diagnosis costs ~$0.01, about 20 answers)
- [ ] Connect from Claude Code: `claude mcp add --transport http understudy https://understudy-app-885.netlify.app/mcp/<key>`

## Day 3 · Sun Dec 13 — the web app
Built with Codex CLI (GPT-6.3 Astra), reviewed and deployed by hand.
- [x] Landing page and "try the demo" sandbox (each visitor gets a fresh copy, remembered in the browser)
- [x] Ask view: answers, citations, heads-ups, independent grade, conflict/stale flags, cost, feedback
- [x] Healing view: diagnosis, proposed note changes, before/after test with regression checks, approve / reject / retry / expert input
- [x] Knowledge (pending agent notes, what replaced what, what's new), Bill, and Connect (Claude Code, Codex, Cursor) views
- [x] "Watch it heal" guided walkthrough, plus the SAML expert-input path
- [x] Checked in Chrome at desktop and phone widths; deployed, and the refund conflict healed live on production

## Day 3 (evening) · Sun Dec 13 — trust + the hook
Positioning: **Deploy previews for AI knowledge.** Changes to what agents know get tested on a copy, then a human ships them.
- [x] Healing can't approve a wrong answer: the diagnosed issue must be gone, the draft cited, no score drop, dates checked against today
- [x] Recorded replay of a real production run, shown whenever the shared AI budget is spent
- [x] Healing case leads with the decision (before/after, checks, approve) and has a real regression check
- [x] Smaller fixes: Bill "flagged", per-step primitive and cost, atomic approve, no duplicate paid cases, badge overlap
- [x] "The AI gave itself 93%": landing challenge built on the real Dec 13 failure, with the Dec 17/18/Jan 5/Jan 6 handoff calendar; real production replay recorded (all four dated checks pass)

## Day 4 · Mon Dec 14 — the rest of the story, then ship
- [ ] Recall: after a fix is approved, find past answers (people and agents) that cited the retired note and recheck them ("UnderStudy remembers who it told")
- [ ] Teach it something: the judge supplies a fact as the expert, and a second agent in a fresh MCP session answers with it
- [ ] The bug that wasn't in the code: a real coding agent reads the policy over MCP before and after the heal (video + Connect)
- [ ] Capture the production recordings (replay, dated handoff) and deploy
- [ ] README with screenshots and architecture, 75-second demo video
- [ ] Final production deploy and submission before 11:59pm PT (no deploys after)

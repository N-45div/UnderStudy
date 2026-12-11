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
- [ ] **Blocked:** the team is on Netlify's legacy Free plan, where AI Gateway and Netlify Database aren't available. Switch the team to a credit-based plan, then deploy and test answering and healing end to end
- [ ] Connect from Claude Code and test end to end (after the plan switch)

## Day 3 · Sun Dec 13 — the web app
- [ ] Landing page and "try the demo" sandbox (each visitor gets a fresh copy)
- [ ] Ask tab: answers, citations, heads-ups, live grade
- [ ] Healing tab: timeline, before/after test results, approve / reject / expert input
- [ ] Knowledge, Bill, and Connect tabs
- [ ] "Watch it heal" guided demo

## Day 4 · Mon Dec 14 — polish + submit
- [ ] Audition: compare models on quality versus cost (stretch)
- [ ] Rate limits, error states, mobile layout
- [ ] README with screenshots, demo video
- [ ] Final production deploy and submission before 11:59pm PT

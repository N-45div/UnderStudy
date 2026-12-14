# UnderStudy

**Deploy previews for AI knowledge.**

**[Try it live](https://understudy-app-885.netlify.app)** · **[Play the 93% Challenge](https://understudy-app-885.netlify.app/?challenge)** · **[Watch the Recorded Run](https://understudy-app-885.netlify.app/?replay)**

Demo Video : 

https://github.com/user-attachments/assets/214247dc-c726-4232-9b1b-75fef3a0ff8f

Built for [Netlify Unwrapped](https://www.netlify.com/unwrapped/) (Week 2 · **Work tools**) using **Netlify AI Gateway**, **Netlify Database**, **Netlify Functions & Background Functions**, and **MCP over Streamable HTTP**.

![UnderStudy landing page — An AI tested its own fix. It scored 93%. Would you approve it?](docs/screenshots/landing.png)

---

## Why UnderStudy?

Teams would never push code to production without a deploy preview — yet we let AI agents guess over conflicting docs or silently rewrite wikis.

During our own December 13 production test, a model got our new 14-day refund rule right and its independent grader scored the answer **93% grounded** — while telling support that Priya was already out on holiday **five days before her leave started**.

![The 93% Challenge — real Dec 13 retest answer beside Priya's Dec 18 handoff note](docs/screenshots/challenge.png)

UnderStudy treats knowledge changes with the same discipline as code:

1. **Ask & independently grade** — answers come strictly from active notes in Netlify Database (Postgres full-text search) and are graded by a second model with deterministic calendar-range checks (`checkPeriods` in `lib/answer.ts`).
2. **Detect & diagnose** — conflicts, stale rules, missing knowledge, low grades, human corrections, or agent `report_problem` calls open a healing case in a Netlify Background Function (`heal-run`).
3. **Preview & test on an in-memory copy** — proposed merges, updates, retirements, or stronger-model routes are tested against an overlay without touching live notes, verifying grounding, draft citations, regressions on prior good answers, and four simulated approver handoff dates (`Dec 17`, `Dec 18`, `Jan 5`, `Jan 6`).
4. **One-click atomic approval** — a single `FOR UPDATE` Postgres transaction writes the replacement note, retires superseded notes with immutable `replaced_by` history, and queues Recall.
5. **Recall ("UnderStudy remembers who it told")** — a second Background Function (`recall-run`) finds earlier human and MCP answers that cited any retired note, rechecks them against the updated knowledge, flags materially changed answers, and exposes them in the UI and over MCP (`check_recalls` and `whats_new`).
6. **Teach it something** — when a fact isn't written down (like SAML SSO), UnderStudy asks a human expert, tests their note on a copy, and makes it immediately available to any fresh MCP agent session.

---

## Netlify Primitives Used

| Netlify Primitive | How UnderStudy Uses It |
| --- | --- |
| **Netlify AI Gateway** | Multi-model routing (`claude-haiku-5-5` for answering, grading, retesting & recalls; `claude-sonnet-5-5` for diagnosis & hard routed questions), structured JSON output, itemized per-call USD ledger, and site-wide daily/monthly spend caps with automatic fallback to a recorded production run. |
| **Netlify Database** | Serverless Postgres with `GENERATED ALWAYS AS` weighted `TSVECTOR` + GIN full-text search, 4 versioned SQL migrations (`0001`–`0004`), `FOR UPDATE` atomic approvals, immutable `replaced_by` note lineage, and `recalls` tracking. |
| **Netlify Functions + Background Functions** | Four serverless functions: `api.mts` (REST API), `mcp.mts` (stateless Streamable HTTP MCP at `/mcp/:key`), `heal-run.mts` (up to 15-minute diagnosis + in-memory test preview worker), and `recall-run.mts` (post-approval recall recheck worker). |

---

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    Web["Web App (React 19 + Vite)"]
    Agents["AI Agents (Claude Code · Codex · Cursor)"]
  end

  subgraph Netlify["Netlify Platform"]
    API["API Function (/api/w/*)"]
    MCP["MCP Function (/mcp/:key)\nStreamable HTTP · Stateless"]
    HealBG["Background Function\n(/api/heal-run · up to 15 min)"]
    RecallBG["Background Function\n(/api/recall-run · up to 15 min)"]
  end

  subgraph Primitives["Netlify Primitives"]
    GW["Netlify AI Gateway\nClaude Haiku 5.5 · Claude Sonnet 5.5"]
    DB["Netlify Database (Postgres)\nworkspaces · notes (FTS) · asks\nheals · recalls · routes · llm_calls"]
  end

  Web --> API
  Web -->|"Fresh MCP check"| MCP
  Agents -->|"MCP JSON-RPC"| MCP
  API --> DB
  API --> GW
  MCP --> DB
  MCP --> GW
  API -->|"Kick heal"| HealBG
  MCP -->|"Kick heal"| HealBG
  API -->|"Approve -> Kick recall"| RecallBG
  HealBG --> GW
  HealBG --> DB
  RecallBG --> GW
  RecallBG --> DB
```

---

## Try the Demo Flows (90 Seconds)

1. **Play the 93% Challenge** ([`/?challenge`](https://understudy-app-885.netlify.app/?challenge)) — Spot the real Dec 13 date bug, click through all four handoff dates (`Dec 17` → `Dec 18` → `Jan 5` → `Jan 6`), and launch a fresh live demo workspace directly from the finale.
2. **Watch it heal (live demo workspace)** — Ask the annual refund question → watch UnderStudy detect the 30-day vs. 14-day conflict, draft a single merged policy, pass regression + 4-date handoff checks, approve in one click, and trigger **Recall**.
3. **Teach it something (SAML SSO)** — Ask `"Does Acme Ledger support SAML single sign-on?"` → fill in the missing fact as the expert → approve → click **Ask in a fresh MCP session** to fire a real stateless JSON-RPC `ask_understudy` call to `/mcp/:key`.
4. **The bug that wasn't in the code (`#connect`)** — Connect Claude Code, Codex, or Cursor (or use the built-in **Try a live MCP call** console) to query UnderStudy over MCP before and after approving a heal.
5. **Recorded production replay** ([`/?replay`](https://understudy-app-885.netlify.app/?replay)) — Full read-only walkthrough of a captured production run (and automatic fallback whenever the shared daily AI budget is reached).

![Recorded production run replay showing conflicting policies and grade](docs/screenshots/replay.png)

---

## MCP Server (`/mcp/:key`)

Connect any Streamable HTTP MCP client using the private URL from your workspace's **Connect** tab:

```bash
# Claude Code
claude mcp add --transport http understudy https://understudy-app-885.netlify.app/mcp/<workspace-key>

# Codex
codex mcp add understudy --url https://understudy-app-885.netlify.app/mcp/<workspace-key>
```

| Tool | Purpose |
| --- | --- |
| `ask_understudy` | Ask a question; returns a cited answer, proactive heads-ups, independent grade, and `ask_id`. |
| `search_knowledge` | Full-text search across active and pending notes. |
| `add_knowledge` | Propose a new note (held in `pending` until human approval). |
| `report_problem` | Report a wrong or stale answer by `ask_id` to trigger a healing case. |
| `check_recalls` | Check whether earlier answers (to you or the team) changed after a cited note was retired. |
| `whats_new` | List recent note updates, approved fixes, and recalled answers. |
| `open_questions` | List knowledge gaps waiting for expert input. |
| `answer_open_question` | Supply facts for an open question; UnderStudy tests the draft before human approval. |

---

## Database Schema & Migrations

Migrations live in `netlify/database/migrations/` and run automatically on deploy:

- `0001_init.sql` — `workspaces`, `notes` (with weighted Postgres `TSVECTOR` + GIN index), `asks`, `heals`, `routes`, `llm_calls`.
- `0002_cheaper_models.sql` — defaults answering to `claude-haiku-5-5` and routes hard questions to `claude-sonnet-5-5`.
- `0003_answer_effort_medium.sql` — upgrades default answering effort to `medium` after the Dec 13 calendar catch.
- `0004_recalls.sql` — adds the `recalls` table and `recall` / `recall_grade` ledger purposes.

---

## Local Development

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

> **Note on local AI calls**: Netlify AI Gateway runs on deployed sites; locally (`netlify dev`), AI calls return a clean error state alongside the recorded replay while database queries, notes, and MCP tool discovery work locally.

### Environment Variables
- `DAILY_AI_BUDGET_USD` (default `0.25`): site-wide daily AI spend guard.
- `MONTHLY_AI_BUDGET_USD` (default `1.0`): site-wide monthly AI spend guard.

### Capturing a Production Replay
After approving the refund merge and clicking **Ask again** in a dedicated production demo workspace:

```bash
node scripts/capture-demo.mjs https://understudy-app-885.netlify.app <demo-workspace-key>
```

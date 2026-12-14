# UnderStudy

**Deploy previews for AI knowledge.**

UnderStudy is a proactive, self-healing knowledge base for teams and their AI agents — built for [Netlify Unwrapped](https://www.netlify.com/unwrapped/) (Week 2 · **Work tools**) on **Netlify AI Gateway**, **Netlify Database**, **Netlify Functions** (including Background Functions), and **MCP over Streamable HTTP**.

> People and AI agents ask UnderStudy questions over the web, REST, or MCP. Every answer is independently graded by a second model. When notes conflict, go stale, or leave a gap, UnderStudy diagnoses why, drafts a fix, tests it against an in-memory copy of the knowledge base (including regression and calendar handoff checks), and waits for one human approval. Once approved, **Recall** finds earlier answers that cited the retired notes and rechecks them — UnderStudy remembers who it told. Every model call is itemized on a bill.

---

## Why UnderStudy?

AI agents rarely fail because they can't write code — they fail because the team's knowledge is contradictory, outdated, or still in someone's head. Even worse, letting an AI silently overwrite a wiki is dangerous: during our own Dec 13 production run, a low-effort model graded its own retest **93% grounded** while sending an approver on holiday five days early.

UnderStudy treats knowledge changes like code changes:
1. **Ask & independently grade** — answers come strictly from active notes in Netlify Database (Postgres full-text search) and are graded by a separate AI Gateway call with deterministic calendar bounds checking.
2. **Detect & diagnose** — conflicts, stale rules, missing knowledge, low grades, human thumbs-down corrections, or agent `report_problem` calls open a healing case in a Netlify Background Function (`heal-run`).
3. **Preview & test on a copy** — proposed merges, updates, retirements, or model routes are tested against an in-memory overlay (never mutating live notes), checking grounding, calendar handoff dates, draft citation, and regressions against prior good answers.
4. **One-click human approval** — an atomic Postgres transaction applies the new note, retires superseded notes with immutable `replaced_by` history, and queues Recall.
5. **Recall ("UnderStudy remembers who it told")** — a second Background Function (`recall-run`) rechecks earlier live answers (to people and MCP agents) that cited any retired note, flags those whose guidance materially changed, and exposes them in the UI and over MCP (`check_recalls` and `whats_new`).
6. **Teach it something** — when a fact isn't written down (such as SAML SSO support), UnderStudy asks a human expert, tests their answer on a copy, and makes it immediately available to any agent in a fresh MCP session.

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

### Stack & Primitives
- **Frontend**: Vite + React 19 + plain CSS (`src/`), zero extra UI libraries.
- **Netlify Functions**:
  - `netlify/functions/api.mts`: REST API for workspaces, asks, feedback, notes, heals, recalls, what's new, and the itemized bill.
  - `netlify/functions/mcp.mts`: Stateless Streamable HTTP MCP server at `/mcp/:key` (`@modelcontextprotocol/sdk`).
  - `netlify/functions/heal-run.mts`: Background function that diagnoses, drafts, and tests fixes on an in-memory overlay.
  - `netlify/functions/recall-run.mts`: Background function that rechecks past answers citing retired notes and compares before vs. after.
- **Netlify AI Gateway** (`lib/llm/`):
  - Answers & grading: `claude-haiku-5-5` (medium effort) with deterministic calendar checking (`checkPeriods` in `lib/answer.ts`).
  - Diagnosis & routed hard questions: `claude-sonnet-5-5`.
  - Site-wide daily/monthly spend caps (`DAILY_AI_BUDGET_USD`, `MONTHLY_AI_BUDGET_USD`) with automatic fallback to a recorded production replay (`/?replay`).
- **Netlify Database** (`netlify/database/migrations/`):
  - `0001_init.sql`: `workspaces`, `notes` (with `GENERATED ALWAYS AS` weighted `TSVECTOR` + GIN index), `asks`, `heals`, `routes`, `llm_calls`.
  - `0002_cheaper_models.sql`: defaults to Haiku for answering and Sonnet for routed questions.
  - `0003_answer_effort_medium.sql`: upgrades default answering effort to `medium` after the Dec 13 date-logic catch.
  - `0004_recalls.sql`: `recalls` table + `recall` / `recall_grade` ledger purposes.

---

## Try the Demo Flows

1. **"The AI gave itself 93%" (`/?challenge`)** — Interactive walkthrough of a real Dec 13 production failure, followed by the four-date approver handoff test (`Dec 17`, `Dec 18`, `Jan 5`, `Jan 6`).
2. **Watch it heal (live demo workspace)** — Ask the annual refund question → see the 30-day vs. 14-day conflict detected → inspect the merged policy, regression check, and four handoff dates → approve → watch **Recall** recheck earlier answers that cited the retired notes.
3. **Teach it something (SAML SSO)** — Ask `"Does Acme Ledger support SAML single sign-on?"` → supply the fact as the expert → approve the tested note → click **Ask in a fresh MCP session** to watch a second agent answer with it over `/mcp/:key`.
4. **The bug that wasn't in the code (`#connect`)** — Connect Claude Code, Codex, or Cursor (or use the built-in live MCP console) to read the refund policy over MCP before and after approving a heal.
5. **Recorded replay (`/?replay`)** — Read-only walkthrough of a captured production run whenever the shared AI budget is spent.

---

## MCP Tools (`/mcp/:key`)

Connect any Streamable HTTP MCP client:

```bash
# Claude Code
claude mcp add --transport http understudy https://<your-site>.netlify.app/mcp/<workspace-key>

# Codex
codex mcp add understudy --url https://<your-site>.netlify.app/mcp/<workspace-key>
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

## Local Development

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

> **Note on local AI calls**: Netlify AI Gateway requires a deployed site on this plan; locally (`netlify dev`) AI calls return 403 and the UI surfaces a clean error state alongside the recorded replay. Database, notes, MCP tool discovery, and static UI work locally.

### Environment Variables
- `DAILY_AI_BUDGET_USD` (default `0.25`): site-wide daily AI spend guard.
- `MONTHLY_AI_BUDGET_USD` (default `1.0`): site-wide monthly AI spend guard.

### Capturing a Production Replay
After approving the refund merge and clicking **Ask again** in a dedicated production demo workspace:

```bash
node scripts/capture-demo.mjs https://<your-site>.netlify.app <demo-workspace-key>
```

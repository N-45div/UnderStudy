import { useEffect, useState } from "react"
import type { Client, Decision, Heal, Recall } from "./api"
import { limited } from "./api"
import { Badge, date, Icon, scrollToTop, inflight, Loading, money, Problem, readable, score, useAction } from "./ui"

type Props = {
  api: Client; cases: Heal[]; id?: number; selected?: Heal; refresh: () => void
  busy: boolean; guided: boolean; again: (q: string) => void
  update: (item: Heal) => void
}
const triggers = { self_report: "Flagged by UnderStudy", feedback: "Teammate feedback", low_grade: "Low grade", agent_report: "Agent report" }

// Older tests included the temporary id in free-text grader explanations.
function draftLabel(text: string) {
  return text.replace(/(?:\bnote\s*(?:id\s*)?)?#?[-−]1\b/gi, (match, i) =>
    match === "-1" && /\d/.test(text[i - 1]) ? match : "draft note")
}

export function Healing(props: Props) {
  const { cases, selected, id } = props
  if (id) return <>
    {!props.guided && <a href="#healing" className="link"><Icon name="back"/> All cases</a>}
    {selected ? <Case key={id} {...props} item={selected}/> : <p className="notice">This case is unavailable.</p>}
  </>
  return <>
    <div className="heading"><h1>Healing</h1><p>Review proposed fixes before they change answers for your team and agents.</p></div>
    {cases.length === 0 ? <div className="panel stack">
      <h3>No cases yet</h3><p>Cases open when an answer reveals a problem or someone reports a mistake.</p>
      <a className="link" href="#ask">Ask a question <Icon name="arrow"/></a>
    </div> : <div className="panel list">
      {cases.map(h => {
        const changedRecalls = h.recalls?.filter(r => r.status === "changed" && !r.acknowledged_at).length ?? 0
        const runningRecalls = h.recalls?.filter(r => inflight(r.status)).length ?? 0
        return <a key={h.id} href={"#healing/" + h.id}>
          <span><small>Case #{h.id} · {date(h.created_at)} · {triggers[h.trigger]}</small>
            <strong>{h.question || "Question unavailable"}</strong>
            {h.diagnosis && <small>{readable(h.diagnosis)} · {h.explanation}</small>}</span>
          <div className="row">
            {changedRecalls > 0 && <Badge status="changed"/>}
            {runningRecalls > 0 && !inflight(h.status) && <Badge status="running"/>}
            <Badge status={h.status}/>
          </div>
          <Icon name="arrow"/>
        </a>
      })}
    </div>}
  </>
}

function Progress({ item: h }: { item: Heal }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const elapsed = Math.max(0, Math.floor((now - Date.parse(h.updated_at)) / 1000))
  return <div className="notice stack">
    <Loading>{h.status === "queued" ? "Waiting for a background worker…" : h.fix ? "Testing the draft on a copy…" : "Diagnosing the problem…"}</Loading>
    <p>{elapsed}s in this step. {elapsed < 60 ? "Most cases take 10–60 seconds." : "This is taking longer than usual. We’ll keep checking."} You can leave and return to Healing.</p>
  </div>
}

function Case({ api, item: h, refresh, busy, again, guided, update }: Props & { item: Heal }) {
  const { status, fix, test } = h
  const isSaml = /saml|single sign-?on/i.test(h.question ?? "")
  const [noteTitle, setNoteTitle] = useState(() => fix?.note_title || (isSaml ? "SAML single sign-on support" : ""))
  useEffect(() => {
    if (fix?.note_title) setNoteTitle(prev => prev || fix.note_title!)
  }, [fix?.note_title])
  const [text, setText] = useState("")
  const [name, setName] = useState("")
  const action = useAction()
  const decide = (decision: Decision) => action.run(async () => {
    try {
      update(await api.decide(h.id, decision, text || undefined, name || undefined, decision === "input" ? noteTitle || undefined : undefined))
      scrollToTop()
    } finally { refresh() }
  })
  const waiting = action.busy
  const adds = fix && ["add_note", "merge_notes", "update_note"].includes(fix.type)
  const applied = status === "applied"
  const title = h.diagnosis === "conflict" ? (h.question?.match(/annual.*refund/i) ? "Refund policies disagree" : "Notes disagree")
    : h.diagnosis === "missing" ? "Missing knowledge" : h.diagnosis === "stale" ? "Outdated guidance"
    : h.diagnosis === "model" ? "Model misread the notes" : "Healing case"
  const proposed = h.expert_input || fix?.note_body
  return <article className="stack case">
    <div>
      <div className="row"><small>Case #{h.id} · {date(h.created_at)}</small><Badge status={status}/></div>
      <h1>{title}</h1>
      <p>{h.question}</p>
    </div>
    {inflight(status) && <Progress item={h}/>}
    {h.error && <div role="alert" className="notice danger">{h.error} {limited(h.error) && <a href="/?replay" className="link">Open replay</a>}</div>}
    {applied && <div className="notice success">Approved and applied. This change is live for the whole workspace.</div>}
    {(status === "dismissed" || status === "rejected") && <p className="notice">Closed without changes.</p>}
    {fix && fix.type !== "none" && <Changes targets={h.target_notes} applied={applied}
      title={adds ? fix.note_title ?? "Untitled" : readable(fix.type)}
      body={adds ? proposed || "Waiting for expert input" : fix.type === "route_model"
        ? "Use a stronger model for questions containing “" + fix.route_keyword + "”."
        : "Retire the outdated notes and keep the remaining sources."}
      empty={fix.type === "route_model" ? "Default answer model" : "No note covers this question."}/>}
    {status === "needs_input" && <form className="panel stack" onSubmit={e => { e.preventDefault(); decide("input") }}>
      <div className="between">
        <h2>Teach UnderStudy</h2>
        {isSaml && !text && <button type="button" className="link" onClick={() => {
          setNoteTitle(t => t || "SAML single sign-on support")
          setText("Acme Ledger supports SAML 2.0 single sign-on on the Business plan ($99/month) via Okta and Microsoft Entra ID. Contact Marco Silva to enable SSO for a workspace; setup takes one business day.")
          setName(n => n || "Security lead")
        }}><Icon name="spark" size={15}/> Fill example fact</button>}
      </div>
      <label>Note title
        <input value={noteTitle} onChange={e => setNoteTitle(e.target.value)} maxLength={200} placeholder="Short searchable title, e.g. SAML single sign-on support"/></label>
      <label>{fix?.expert_question || h.question}
        <textarea value={text} onChange={e => setText(e.target.value)} rows={4} required maxLength={4000} placeholder="Write the facts as they should appear in the note (include plan, owner, or dates if relevant)."/></label>
      <label>Your name or role (optional)<input value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="e.g. Marco Silva"/></label>
      <p>UnderStudy will test your note on a copy before asking for approval. Once approved, any agent in a fresh MCP session will answer with it.</p>
      <button className="primary" disabled={waiting || !text.trim()}>Submit and retest <Icon name="arrow"/></button>
    </form>}
    {applied && h.recalls?.length > 0 && <RecallsPanel api={api} recalls={h.recalls} refresh={refresh}/>}
    {applied && h.question && <FreshMcpPanel api={api} question={h.question} expertTaught={!!h.expert_input || fix?.type === "add_note"} refresh={refresh}/>}
    {(test || action.error || waiting || ["ready", "failed", "needs_input"].includes(status)) && <div className="panel stack decision" id="test-results" tabIndex={-1}>
      {test && <TestResult test={test}/>}
      <Problem error={action.error}/>
      <div className="row">
        {status === "ready" && (test?.checks && test.passed
          ? <button className="primary" disabled={waiting} onClick={() => decide("approve")}><Icon name="check"/> Approve fix</button>
          : <button disabled={waiting} onClick={() => decide("retry")}>Run updated checks</button>)}
        {status === "failed" && <button disabled={waiting} onClick={() => decide("retry")}><Icon name="reset"/> Retry</button>}
        {["ready", "failed", "needs_input"].includes(status) && <button disabled={waiting} onClick={() => decide("reject")}>Reject</button>}
        {applied && !guided && h.question && <button className="primary" disabled={busy} onClick={() => again(h.question!)}>Ask again <Icon name="arrow"/></button>}
        {waiting && <Loading>Updating case…</Loading>}
      </div>
    </div>}
    <div className="panel evidence">
      <details><summary>Diagnosis and original report</summary>
        <p>{h.explanation}</p><p>{triggers[h.trigger]} · {h.trigger_detail}</p>
        {h.ask_id && <a className="link" href={"#ask/" + h.ask_id}>View answer from {h.asker} <Icon name="diagonal" size={15}/></a>}
      </details>
      {test && <Evidence test={test}/>}
      {h.expert_name && <small>Supplied by {h.expert_name}</small>}
      <RunCosts stages={h.stages} retrieval={h.retrieval} applied={applied ? fix?.type : undefined}/>
    </div>
  </article>
}

type ChangeProps = {
  targets: { id?: number; title: string; body: string }[]
  title: string; body: string; empty?: string; applied?: boolean
}

export function Changes({ targets, title, body, empty, applied }: ChangeProps) {
  return <section className="compare policies">
    <div className="change minus">
      <h4>Before{targets.length > 0 && " · " + targets.length + (targets.length === 1 ? " note" : " notes")}</h4>
      {!targets.length && <p>{empty}</p>}
      {targets.map((n, i) => <details key={i}>
        <summary>{n.body.split(/(?<=[.!?])\s/)[0].replace(/^(.{180}).+$/, "$1…")}</summary>
        <p className="prose">{n.body}</p>
        {n.id ? <a className="link" href={"#knowledge/" + n.id}>{n.title} <Icon name="diagonal" size={14}/></a> : <small>{n.title}</small>}
      </details>)}
    </div>
    <div className="change plus">
      <h4>{applied ? "Applied" : "Proposed"} · {title}</h4>
      {body.length <= 360 ? <p className="prose">{body}</p> :
        <details className="longDraft"><summary><span>{body.slice(0, 220)}… </span>Read full draft</summary><p className="prose">{body}</p></details>}
    </div>
  </section>
}

type TestProps = { test: NonNullable<Heal["test"]> }

export function handoffDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
}

function Check({ passed, label }: { passed: boolean; label: string }) {
  return <span className={"check " + (passed ? "passed" : "failed")}>
    <Icon name={passed ? "check" : "close"} size={16}/><span className="srOnly">{passed ? "Passed" : "Failed"} · </span>{label}
  </span>
}

export function TestResult({ test }: TestProps) {
  return <>
    <div className="between">
      <h2>{!test.checks ? "Earlier test" : test.passed ? "Test passed" : "Test failed"}</h2>
      <small>On a copy · {score(test.before.grade)} → {score(test.after.grade)}</small>
    </div>
    {!test.checks && <p>Current checks were unavailable when this case ran.</p>}
    <div className="row checks">
      {test.checks?.map(c => <Check key={c.label} {...c}/>)}
      {test.regressions.map((r, i) => r.passed != null &&
        <Check key={i} passed={r.passed} label={r.demoHistory ? "Monthly refunds · 30 days" : "Regression · " + r.question}/>)}
      {test.dated?.map(d => <Check key={d.date} passed={d.passed}
        label={handoffDate(d.date) + " · " + (d.passed ? d.approver : "Expected " + d.expected)}/>)}
    </div>
    {test.regressions.some(r => r.demoHistory) && <small>Re-asked a question from Acme demo history against the draft.</small>}
  </>
}

export function JumpToTest() {
  return <button className="link" onClick={() => {
    const results = document.getElementById("test-results")
    results?.focus({ preventScroll: true })
    results?.scrollIntoView({ block: "center" })
  }}>Jump to test results <Icon name="down"/></button>
}

export function Evidence({ test }: TestProps) {
  return <>
    {!!test.dated?.length && <details>
      <summary>Handoff dates, answers and grades</summary>
      <p>Each answer must name the expected approver, keep 14 days for annual and 30 for monthly, and earn a grounded grade.</p>
      {test.dated.map(d => <div key={d.date}>
        <div className="row"><strong>{d.date} · Expected {d.expected}</strong><Badge status={d.passed ? "passed" : "failed"}/></div>
        <p>{draftLabel(d.answer)}</p>
        <p><Badge status={d.verdict}/> {score(d.grade)} · {draftLabel(d.reason)}</p>
      </div>)}
    </details>}
    <details>
      <summary>Full answers and grader reasoning</summary>
      <div className="compare">{(["before", "after"] as const).map(side => <div key={side}>
        <h4>{readable(side)} · {score(test[side].grade)} <Badge status={test[side].verdict ?? "ungraded"}/></h4>
        <p className="prose">{draftLabel(test[side].answer ?? "No answer")}</p>
        {side === "after" && test.after.cited_note_ids.length > 0 &&
          <small>Sources · {test.after.cited_note_ids.map(id => id < 0 ? "Draft note" : "#" + id).join(", ")}</small>}
      </div>)}</div>
      <p><strong>Grader</strong> · {draftLabel(test.after.reason)}</p>
    </details>
    {test.regressions.map((r, i) => <details key={i}>
      <summary>{r.demoHistory ? "Monthly refund check · Acme demo history" : "Regression check"} · {score(r.before)} → {score(r.after)}</summary>
      <p><strong>{r.question}</strong></p>
      {r.demoHistory && <p>Seeded baseline · Yes. Monthly plans have 30 days from payment. The starting grade is illustrative.</p>}
      <p><Badge status={r.verdict}/> {draftLabel(r.answer ?? "")}</p>
      {r.reason && <p><strong>Grader</strong> · {draftLabel(r.reason)}</p>}
    </details>)}
  </>
}

const stageNames: Record<string, string> = {
  answer: "Answer", grade: "Grade", diagnose: "Diagnose and draft",
  retest: "Retest on a copy", retest_grade: "Grade retests",
  recall: "Recall recheck", recall_grade: "Compare & grade recall",
}

function RecallsPanel({ api, recalls, refresh }: { api: Client; recalls: Recall[]; refresh: () => void }) {
  const action = useAction()
  const running = recalls.filter(r => inflight(r.status)).length
  const changed = recalls.filter(r => r.status === "changed").length
  const unchanged = recalls.filter(r => r.status === "unchanged").length
  return <section className="panel stack recallPanel">
    <div className="between">
      <div>
        <h2>Recall · UnderStudy remembers who it told</h2>
        <small>{recalls.length} earlier {recalls.length === 1 ? "answer" : "answers"} cited a retired note
          {running > 0 ? ` · rechecking ${running}…` : ` · ${changed} changed · ${unchanged} unchanged`}</small>
      </div>
      {running > 0 && <Loading>Rechecking…</Loading>}
    </div>
    <Problem error={action.error}/>
    <div className="stack">
      {recalls.map(r => <div key={r.id} className={"recallCard stack " + r.status}>
        <div className="between">
          <div>
            <strong>{r.asker}</strong> <span className="tag">{r.channel}</span>
            <small> · asked {date(r.ask_created_at)}</small>
          </div>
          <Badge status={r.status}/>
        </div>
        <a className="link" href={"#ask/" + r.ask_id}>{r.question} <Icon name="diagonal" size={14}/></a>
        {inflight(r.status) && <Loading>Re-running against the approved knowledge…</Loading>}
        {r.change_summary && <p className="prose">{r.change_summary}</p>}
        {r.error && <p role="alert" className="notice danger">{r.error}</p>}
        {r.status === "changed" && r.new_answer && <div className="compare">
          <div><h4>Told earlier · {score(r.previous_grade)}</h4><p className="prose">{r.previous_answer ?? "—"}</p></div>
          <div><h4>Updated answer · {score(r.new_grade)}</h4><p className="prose">{r.new_answer}</p></div>
        </div>}
        {r.status === "unchanged" && r.new_answer && <details>
          <summary>Compare earlier and rechecked answers ({score(r.previous_grade)} → {score(r.new_grade)})</summary>
          <div className="compare">
            <div><h4>Told earlier</h4><p className="prose">{r.previous_answer ?? "—"}</p></div>
            <div><h4>Rechecked now</h4><p className="prose">{r.new_answer}</p></div>
          </div>
        </details>}
        <div className="between">
          <small>{r.acknowledged_at ? "Notified · " + date(r.acknowledged_at) : "Visible to agents via check_recalls and whats_new"}</small>
          <div className="row">
            {r.status === "changed" && !r.acknowledged_at && <button disabled={action.busy} onClick={() => action.run(async () => {
              await api.ackRecall(r.id)
              refresh()
            })}><Icon name="check"/> Mark notified</button>}
            {r.status === "failed" && <button disabled={action.busy} onClick={() => action.run(async () => {
              await api.retryRecall(r.id)
              refresh()
            })}><Icon name="reset"/> Retry recheck</button>}
          </div>
        </div>
      </div>)}
    </div>
  </section>
}

function FreshMcpPanel({ api, question, expertTaught, refresh }: { api: Client; question: string; expertTaught: boolean; refresh: () => void }) {
  const [agentName, setAgentName] = useState("second-agent (fresh MCP)")
  const [prompt, setPrompt] = useState(question)
  const [reply, setReply] = useState<string | null>(null)
  const action = useAction()
  const url = location.origin + api.mcpPath
  const curl = `curl -sS -X POST ${url} \\\n  -H "Content-Type: application/json" \\\n  -H "Accept: application/json, text/event-stream" \\\n  -d '${JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "ask_understudy", arguments: { question: prompt, asked_by: agentName } },
  }).replace(/'/g, "'\\''")}'`
  return <section className="panel stack">
    <div className="between">
      <div>
        <h2>{expertTaught ? "Verify with a second agent (fresh MCP session)" : "Verify over MCP"}</h2>
        <small>Sends a real stateless JSON-RPC <code>ask_understudy</code> call to <code>/mcp/…</code> and logs it in History and Bill.</small>
      </div>
      <Icon name="connect"/>
    </div>
    <div className="mcpInputs">
      <label>Question for the second agent<input value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={2000}/></label>
      <label>Agent name<input value={agentName} onChange={e => setAgentName(e.target.value)} maxLength={60}/></label>
    </div>
    <div className="row">
      <button className={expertTaught ? "primary" : ""} disabled={action.busy || prompt.trim().length < 3} onClick={() => action.run(async () => {
        const res = await api.mcpCall("ask_understudy", { question: prompt.trim(), asked_by: agentName.trim() || "second-agent (fresh MCP)" })
        setReply(res.text)
        refresh()
      })}><Icon name="connect"/> {action.busy ? "Calling MCP…" : "Ask in a fresh MCP session"}</button>
      {action.busy && <Loading>Contacting /mcp…</Loading>}
    </div>
    <Problem error={action.error}/>
    {reply && <div className="mcpReply stack">
      <small>Live response from <code>POST {api.mcpPath}</code> · tool <code>ask_understudy</code></small>
      <pre><code>{reply}</code></pre>
    </div>}
    <details>
      <summary>Run the same fresh MCP request from your terminal</summary>
      <pre><code>{curl}</code></pre>
    </details>
  </section>
}

export function RunCosts({ stages, retrieval, applied }: Pick<Heal, "stages" | "retrieval"> & { applied?: string }) {
  if (!stages?.length && !retrieval && !applied) return null
  const total = stages.reduce((sum, s) => sum + (s.spend ?? 0), 0)
  const count = stages.reduce((sum, s) => sum + s.calls, 0)
  const saved = applied === "route_model" ? "Saved route" : applied === "add_note" ? "Added note" : "Retirement and replacement history"
  return <details className="costs">
    <summary>Netlify Database + AI Gateway · {count} calls · {money(total)} estimated</summary>
    {retrieval && <div className="between"><span>Netlify Database · {retrieval}</span><small>No AI charge</small></div>}
    {stages.map(s => <div className="between" key={s.purpose + s.model}>
      <span>{stageNames[s.purpose] ?? readable(s.purpose)}{s.calls > 1 && " × " + s.calls}
        <small>AI Gateway · {s.model}</small></span>
      <strong>{money(s.spend)}</strong>
    </div>)}
    {applied && <div className="between"><span>Netlify Database · {saved}</span><small>No AI charge</small></div>}
    {stages.some(s => s.spend == null) && <small>Unpriced calls are excluded from the estimate.</small>}
  </details>
}

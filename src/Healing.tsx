import { useEffect, useState } from "react"
import type { Client, Decision, Heal } from "./api"
import { Badge, date, Icon, inflight, Loading, money, Problem, readable, score, useAction } from "./ui"

type Props = {
  api: Client; cases: Heal[]; id?: number; selected?: Heal; refresh: () => void
  busy: boolean; guided: boolean; again: (q: string) => void
  update: (item: Heal) => void
}
const triggers = { self_report: "Flagged by UnderStudy", feedback: "Teammate feedback", low_grade: "Low grade", agent_report: "Agent report" }

export function Healing(props: Props) {
  const { cases, selected, id } = props
  if (id) return <>
    <a href="#healing" className="link"><Icon name="back"/> All cases</a>
    {selected ? <Case key={id} {...props} item={selected}/> : <p className="notice">This case is unavailable.</p>}
  </>
  return <>
    <div className="heading"><h1>Healing</h1><p>Review proposed fixes before they change answers for your team and agents.</p></div>
    {cases.length === 0 ? <div className="panel stack">
      <h3>No cases yet</h3><p>Cases open when an answer reveals a problem or someone reports a mistake.</p>
      <a className="link" href="#ask">Ask a question <Icon name="arrow"/></a>
    </div> : <div className="panel list">
      {cases.map(h => <a key={h.id} href={"#healing/" + h.id}>
        <span><small>Case #{h.id} · {date(h.created_at)} · {triggers[h.trigger]}</small>
          <strong>{h.question || "Question unavailable"}</strong>
          {h.diagnosis && <small>{readable(h.diagnosis)} · {h.explanation}</small>}</span>
        <Badge status={h.status}/><Icon name="arrow"/>
      </a>)}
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
  const [text, setText] = useState("")
  const [name, setName] = useState("")
  const action = useAction()
  const decide = (decision: Decision) => action.run(async () => {
    try {
      update(await api.decide(h.id, decision, text || undefined, name || undefined))
      window.scrollTo(0, 0)
    } finally { refresh() }
  })
  const waiting = action.busy
  const adds = fix && ["add_note", "merge_notes", "update_note"].includes(fix.type)
  const applied = status === "applied"
  return <article className="stack case">
    <div className="heading">
      <div className="row"><h1>Case #{h.id}</h1><Badge status={status}/></div>
      <p>{date(h.created_at)} · {h.asker} · {money(h.cost_usd)} healing spend</p>
    </div>
    <section className="panel stack">
      <h2 className="question">{h.question || "Question unavailable"}</h2>
      <div><h4>{triggers[h.trigger]}</h4><p>{h.trigger_detail}</p>
        {h.ask_id && <a className="link" href={"#ask/" + h.ask_id}>View original answer <Icon name="diagonal" size={15}/></a>}</div>
      {h.diagnosis && <div><h4>Diagnosis · {readable(h.diagnosis)}</h4><p>{h.explanation}</p></div>}
      {inflight(status) && <Progress item={h}/>}
      {h.error && <div role="alert" className="notice danger">{h.error}</div>}
      {applied && <div className="notice success">Approved and applied. This change is live for the whole workspace.</div>}
      {(status === "dismissed" || status === "rejected") && <p className="notice">Closed without changes.</p>}
    </section>
    {fix && fix.type !== "none" && <section className="panel stack">
      <div className="between"><h2>{applied ? "Applied fix" : "Proposed fix"}</h2><Badge status={fix.type}/></div>
      {fix.type === "route_model" ? <p>Use a stronger model for questions containing “{fix.route_keyword}”.</p> : <>
        {adds && <div className="change plus">
          <h4>+ {applied ? "Added" : "Add"} · {fix.note_title || "Untitled"}</h4>
          <p className="prose">{h.expert_input || fix.note_body || "Waiting for expert input"}</p>
          {h.expert_name && <small>Supplied by {h.expert_name}</small>}
        </div>}
        {h.target_notes.map(n => <details key={n.id} className="change minus">
          <summary>− {applied ? "Retired" : "Retire"} · #{n.id} {n.title}</summary>
          <p>{n.body}</p><small>{n.author} · {n.effective_date} · <a href={"#knowledge/" + n.id}>View note</a></small>
        </details>)}
      </>}
    </section>}
    {status === "needs_input" && <form className="panel stack" onSubmit={e => { e.preventDefault(); decide("input") }}>
      <h2>Ask an expert</h2>
      <label>{fix?.expert_question || h.question}
        <textarea value={text} onChange={e => setText(e.target.value)} rows={4} required maxLength={4000} placeholder="Write the facts as they should appear in the note."/></label>
      <label>Your name (optional)<input value={name} maxLength={80} onChange={e => setName(e.target.value)}/></label>
      <p>UnderStudy will test your note before asking for approval.</p>
      <button className="primary" disabled={waiting || !text.trim()}>Submit and retest <Icon name="arrow"/></button>
    </form>}
    {test && <section className="panel stack">
      <div className="between"><h2>Test results</h2><Badge status={test.passed ? "passed" : "failed"}/></div>
      <p>UnderStudy asked the same question on a temporary copy with the fix.</p>
      <div className="compare">{(["before", "after"] as const).map(side => <div key={side}>
        <h4>{readable(side)} · {score(test[side].grade)}</h4>
        <Badge status={test[side].verdict ?? "ungraded"}/><p className="prose">{test[side].answer ?? "No answer"}</p>
        {side === "after" && test.after.cited_note_ids.length > 0 &&
          <small>Sources · {test.after.cited_note_ids.map(id => id < 0 ? "Draft note" : "#" + id).join(", ")}</small>}
      </div>)}</div>
      <p><strong>Grader</strong> · {test.after.reason}</p>
      <hr/><h3>Regression checks</h3>
      {test.regressions.length ? test.regressions.map((r, i) => <div key={i} className="between">
        <span>{r.question}</span><div className="row">{score(r.before)} → {score(r.after)} <Badge status={r.verdict}/></div>
      </div>) : <p>No earlier high-scoring answers to recheck.</p>}
    </section>}
    <Problem error={action.error}/>
    <div className="row">
      {status === "ready" && <button className="primary" disabled={waiting} onClick={() => decide("approve")}><Icon name="check"/> Approve fix</button>}
      {status === "failed" && <button disabled={waiting} onClick={() => decide("retry")}><Icon name="reset"/> Retry</button>}
      {["ready", "failed", "needs_input"].includes(status) && <button disabled={waiting} onClick={() => decide("reject")}>Reject</button>}
      {applied && !guided && h.question && <button className="primary" disabled={busy} onClick={() => again(h.question!)}>Ask again <Icon name="arrow"/></button>}
      {waiting && <Loading>Updating case…</Loading>}
    </div>
  </article>
}

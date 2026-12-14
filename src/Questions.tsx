import { useState } from "react"
import { limited } from "./api"
import { ReplayLink } from "./Replay"
import type { Ask, Client, Heal, Suggestion, Summary } from "./api"
import { Badge, date, Icon, inflight, Loading, money, Problem, score, useAction, type useLoad } from "./ui"

interface Props {
  api: Client
  summary: Summary
  suggestions: Suggestion[]
  guided: boolean
  watch?: () => void
  pending: string
  ask: (question: string) => void
  suggest: (s: Suggestion) => void
  answer?: Ask
  id?: number
  history: ReturnType<typeof useLoad<Ask[]>>
  refresh: () => void
  cases: Heal[]
  feedback: (healId: number) => void
}
export function Questions(props: Props) {
  const { summary, suggestions, watch, pending, ask, answer, id, history, guided } = props
  const [text, setText] = useState("")
  function submit() {
    if (pending || text.trim().length < 3) return
    ask(text.trim())
    setText("")
  }
  const [expanded, setExpanded] = useState(false)
  const n = summary.counts.notes
  const saml = suggestions.find(s => s.question.includes("SAML"))
  const result = pending
    ? <section className="panel stack"><h3>{pending}</h3><Loading>Reading notes and grading the answer…</Loading></section>
    : answer ? <Answer key={id} {...props} answer={answer}/>
    : id && history.data && !history.loading ? <p className="notice">That question is unavailable. <a href="#ask" className="link">Back to Ask</a></p>
    : null
  return <>
    <div className={guided ? "srOnly" : "between heading"}>
      <div><h1>Ask UnderStudy</h1><p>{n} active {n === 1 ? "note" : "notes"} · {summary.answer_model}</p></div>
      {watch && <div className="row"><ReplayLink/><button className="primary" disabled={!!pending} onClick={watch}><Icon name="play"/> Watch it heal</button></div>}
    </div>
    <div className="columns">
      <div className="stack">
        {guided && result}
        {guided && answer && answer.verdict !== "error" && saml && !pending && <button className="link" onClick={() => ask(saml.question)}>
          Try missing knowledge · SAML SSO <Icon name="arrow"/>
        </button>}
        <form className="composer panel" onSubmit={e => { e.preventDefault(); submit() }}>
          <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
          }} aria-label="Ask a question" maxLength={2000} rows={2} placeholder="What would you like to know?"/>
          <div className="between"><small>Shift + Enter for a new line</small>
            <button className="primary" disabled={!!pending || text.trim().length < 3}>Ask <Icon name="send"/></button>
          </div>
        </form>
        {!n && <p className="notice">Start by <a className="link" href="#knowledge">adding a note</a> so answers have a source.</p>}
        {!guided && result}
        {suggestions.length > 0 && <section>
          <button className="link" aria-expanded={expanded || !id} onClick={() => setExpanded(!expanded)} disabled={!id}>
            <Icon name="spark"/> Demo questions {id && <Icon name="down"/>}</button>
          {(!id || expanded) && <div className="panel list suggestions">
            {suggestions.map(s => <button key={s.question} disabled={!!pending} onClick={() => props.suggest(s)}>
              <span>{s.question}{summary.is_demo && <small>{s.expect}</small>}</span><Icon name="diagonal"/>
            </button>)}
          </div>}
        </section>}
      </div>
      <aside>
        <div className="row"><Icon name="time"/><h3>History</h3></div>
        <Problem {...history}/>
        {!history.data && !history.error && <Loading/>}
        {history.data?.length === 0 && <p className="quiet">Questions from your team and agents will appear here.</p>}
        <div className="history">{history.data?.map(a => <a key={a.id} href={"#ask/" + a.id} aria-current={id === a.id ? "true" : undefined}>
          <span>{a.question}</span><small>{a.asker} · {date(a.created_at)}</small>
          <div className="row">
            <Badge status={a.verdict ?? "waiting"}/>
            {a.recall?.status === "changed" && <Badge status="changed"/>}
            {a.heal && <small>Case #{a.heal.id}</small>}
          </div>
        </a>)}</div>
      </aside>
    </div>
  </>
}

function Answer({ api, answer: a, cases, feedback, ask, refresh }: Props & { answer: Ask }) {
  const { error, busy, run } = useAction()
  const [correcting, setCorrecting] = useState(false)
  const [correction, setCorrection] = useState("")
  const heal = cases.find(h => h.id === a.heal?.id) ?? a.heal
  const rate = (vote: "up" | "down") => run(async () => {
    const result = await api.feedback(a.id, vote, vote === "down" ? correction : undefined)
    setCorrecting(false)
    refresh()
    if (result.heal_id) feedback(result.heal_id)
  })
  const budget = limited(a.grade_reason)
  const baseline = a.asker === "Acme demo history" && !a.model
  return <article className="panel stack">
    <small>{a.asker === a.channel ? (a.channel === "web" ? "Web" : a.channel) : a.asker + " via " + a.channel} · {date(a.created_at)}</small>
    <h2 className="question">{a.question}</h2>
    {!a.verdict ? <Loading>Waiting for an answer…</Loading> : a.verdict === "error" ?
      <div className="notice danger stack" role="alert">
        <strong>{budget ? "Live limit reached" : "Answer unavailable"}</strong>
        <p>{a.grade_reason || "UnderStudy couldn’t answer this question."}</p>
        <ReplayLink/>
        {!budget && <>{import.meta.env.DEV && <p>AI answers are only available on the deployed site.</p>}
          <button onClick={() => ask(a.question)}>Try again</button></>}
      </div>
      : <>
        <p className="prose">{a.answer}</p>
        {!!a.citations.length && <div className="sources">
          <h4>Sources</h4>{a.citations.map(n => <a key={n.id} href={"#knowledge/" + n.id}>
            <Icon name="note"/><span>#{n.id} · {n.title} <small>by {n.author}{n.status !== "active" && " · " + n.status}</small></span>
          </a>)}
        </div>}
        {!!a.heads_ups.length && <details><summary>Heads-ups ({a.heads_ups.length})</summary>
          {a.heads_ups.map((h, i) => <div className="notice" key={i}>{h.text} <a className="link" href={"#knowledge/" + h.note_id}>{h.note_title || "View note"}</a></div>)}</details>}
        <div className="grade"><div className="row"><strong>{baseline ? "Demo baseline" : "Answer grade"}</strong> <Badge status={a.verdict}/> {score(a.grade)}</div>
          <p>{a.grade_reason}</p></div>
        {a.issues.map((issue, i) => <div key={i} className="notice"><Badge status={issue.type}/> {issue.detail}</div>)}
        {a.recall && (inflight(a.recall.status)
          ? <div className="notice"><Loading>A cited note was retired by Fix #{a.recall.heal_id}. Rechecking this answer…</Loading></div>
          : a.recall.status === "changed"
            ? <div className="notice danger stack" role="status">
                <div className="between"><strong>Answer recalled · Fix #{a.recall.heal_id}</strong><Badge status="changed"/></div>
                <p>{a.recall.change_summary || "A note this answer cited was retired and the updated answer differs."}</p>
                {a.recall.new_answer && <details><summary>Updated answer ({score(a.recall.new_grade)})</summary><p className="prose">{a.recall.new_answer}</p></details>}
                <a className="link" href={"#healing/" + a.recall.heal_id}>Open Fix #{a.recall.heal_id} <Icon name="arrow" size={14}/></a>
              </div>
            : a.recall.status === "unchanged"
              ? <div className="notice success">
                  Rechecked after <a className="link" href={"#healing/" + a.recall.heal_id}>Fix #{a.recall.heal_id}</a> — {a.recall.change_summary || "this answer still holds under the updated notes."}
                </div>
              : null)}
      </>}
    {heal && <a className="caseLink between" href={"#healing/" + heal.id}><span className="row"><Icon name="healing"/> Healing case #{heal.id} <Badge status={heal.status}/></span><Icon name="arrow"/></a>}
    <div className="between">
      <small>{baseline ? "Seeded example · no AI call" : a.cost_usd != null ? money(a.cost_usd) : "Cost unavailable"}{a.model && " · " + a.model}{a.latency_ms != null && " · " + (a.latency_ms / 1000).toFixed(1) + "s"}</small>
      {!baseline && a.verdict && a.verdict !== "error" && <div className="row">
        <small>{a.feedback ? "Feedback saved" : "Helpful?"}</small>
        <button className="icon" aria-pressed={a.feedback === "up"} aria-label="Thumbs up" disabled={busy} onClick={() => rate("up")}><Icon name="up"/></button>
        <button className="icon thumbDown" aria-pressed={a.feedback === "down"} aria-expanded={correcting} aria-label="Thumbs down" disabled={busy} onClick={() => setCorrecting(!correcting)}><Icon name="up"/></button>
      </div>}
    </div>
    {correcting && <form className="stack" onSubmit={e => { e.preventDefault(); rate("down") }}>
      <label>Correction (optional)<textarea value={correction} onChange={e => setCorrection(e.target.value)} rows={3} maxLength={4000} placeholder="What should the answer say?"/></label>
      <div className="row"><button disabled={busy} className="primary">Send feedback</button><button type="button" onClick={() => setCorrecting(false)}>Cancel</button></div>
    </form>}
    <Problem error={error}/>
  </article>
}

import { useEffect, useRef, useState } from "react"
import { Calendar, FileMerge, Handoff } from "./ChallengeArt"
import { handoffDate, RunCosts } from "./Healing"
import { ReplayLink } from "./Replay"
import { Icon, money, score, scrollToTop } from "./ui"
import evidence from "./dec13-evidence.json"
import demo from "./refund-demo.json"

export function Pitch() {
  return <>UnderStudy tests changes on a copy of your knowledge base before a human ships them to your team and its AI agents.</>
}

const dates = demo.test.dated
const sample = demo.placeholder
const source = sample ? "Sample · Placeholder data" : "Recorded run · " + demo.approvedAt.slice(0, 10)
type Stage = "review" | "reveal" | "calendar" | "approved"
type Decision = "approve" | "flag"

function EvidencePapers({ reveal }: { reveal: boolean }) {
  const start = evidence.answer.indexOf("Priya Raman")
  const end = evidence.answer.indexOf(".", start)
  const quote = evidence.answer.slice(start, end)
  const split = quote.indexOf(",")
  return <div className={"papers" + (reveal ? " marked" : "")}>
    <section className="sheet">
      <div className="between">
        <strong>AI retest · Dec 13, 2026</strong>
        <span className="gradeSlip">{evidence.grade} · {evidence.verdict}</span>
      </div>
      <blockquote>“<mark>{quote.slice(0, split)}</mark>{quote.slice(split)}”</blockquote>
      <details>
        <summary>Full retest answer</summary>
        <p>{evidence.answer}</p>
      </details>
    </section>
    <div className="handoffSlip">
      <svg className="clip" width="30" height="58" viewBox="0 0 30 58" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
        <path d="M25 22V9C25-1 5-1 5 10V45C5 57 22 57 22 45V18C22 11 11 11 11 18V42C11 46 16 46 16 42V22"/>
      </svg>
      <strong title={evidence.handoff}>Priya Raman · Handoff note</strong>
      <p>“I'm out from <mark>December 18</mark> to January 5.”</p>
      {reveal && <svg className="swoop" viewBox="0 0 62 190" fill="none" stroke="#e64c19" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
        <path d="M4 4C65 19 76 156 8 181M25 185L6 182L17 166"/>
      </svg>}
    </div>
  </div>
}

function Review({ choice, decide, next }: { choice?: Decision; decide: (choice: Decision) => void; next: () => void }) {
  return <div className="challengeGrid review">
    <section className="story">
      {!choice ? <>
        <div className="kicker">The AI gave itself {score(evidence.grade)}</div>
        <h1>Would you <br/><em>approve it?</em></h1>
        <p>One note allowed 30 days for annual refunds. Another said 14. UnderStudy tested a merge for a customer who paid 20 days ago.</p>
      </> : <>
        <div className="kicker">{choice === "flag" ? "You caught what the grader missed." : "The grader agreed with you."}</div>
        <h1>Priya is still <br/><em>at work.</em></h1>
        <p>It’s December 13. The AI got the 14-day rule right and sent Priya on holiday five days early. Its grader missed the mistake.</p>
        <div className="revealCheck"><Calendar date="2026-12-13"/><p><strong>The current checks catch this.</strong> They compare dates and test who approves before, during and after leave.</p></div>
      </>}
    </section>
    <EvidencePapers key={choice ?? "review"} reveal={!!choice}/>
    <section className="challengeActions">
      {!choice ? <>
        <div className="row">
          <button className="primary" onClick={() => decide("approve")}><Icon name="check"/>Approve</button>
          <button onClick={() => decide("flag")}><Icon name="warn"/>Something’s wrong</button>
        </div>
        <small>Choose either. Nothing will be applied.</small>
      </> : <>
        <button className="primary" onClick={next}>Test the handoff <Icon name="arrow"/></button>
        <small>Your choice changed nothing in the workspace.</small>
      </>}
    </section>
  </div>
}

function DatePreview({ approve }: { approve: () => void }) {
  const [index, setIndex] = useState(0)
  const result = dates[index]
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  return <div className="challengeGrid datePreview">
    <section className="story">
      <div className="kicker">Test the proposed merge</div>
      <h1>Who approves <br/><em>the exception?</em></h1>
      <p>Pick a date to test who handles annual refund exceptions during Priya’s handoff.</p>
    </section>
    <section className="sheet dateSheet">
      <div className="dateScene">
        <Calendar date={result.date}/>
        <div className="handoffPeople">
          <Handoff approver={result.approver}/>
          <div className="between">{["Priya", "Marco"].map(name =>
            <span key={name} className={result.approver === name ? "onDuty" : ""}>{name}</span>)}</div>
        </div>
      </div>
      <div className="datePicker" role="group" aria-label="Simulated request date">
        {dates.map((d, i) => <button key={d.date} ref={el => { buttons.current[i] = el }}
          aria-pressed={i === index} onClick={() => setIndex(i)}
          onKeyDown={e => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            const next = (i + (e.key === "ArrowRight" ? 1 : -1) + dates.length) % dates.length
            setIndex(next)
            buttons.current[next]?.focus()
          }}>{handoffDate(d.date)}</button>)}
      </div>
      <div className="dateResult" aria-live="polite" aria-atomic="true">
        <div className="between"><strong><Icon name="check"/> {result.approver} approves</strong><small>{score(result.grade)} · {result.verdict}</small></div>
        <div className="windows"><span>Annual <b>{result.annual} days</b></span><span>Monthly <b>{result.monthly} days</b></span></div>
      </div>
      <details><summary>Answer for {handoffDate(result.date)} and proposed note</summary>
        <p>{result.answer}</p><p><strong>Proposed note</strong> · {demo.merged.body}</p>
      </details>
    </section>
    <section className="challengeActions">
      <button className="primary" onClick={approve}><Icon name="check"/> Approve tested fix</button>
      <small>All four dates passed. Approval stays in this demo.</small>
    </section>
  </div>
}

function Approved({ restart, onTryLive, busy }: { restart: () => void; onTryLive?: () => void; busy?: boolean }) {
  const total = demo.stages.reduce((sum, s) => sum + s.spend, 0)
  return <div className="challengeGrid finale">
    <section className="story">
      <div className="kicker">Deploy previews for AI knowledge</div>
      <h1>Enjoy your holiday, <br/><em>Priya.</em></h1>
      <p><Pitch/> Once approved, Recall rechecks earlier human and MCP answers that cited the retired notes.</p>
    </section>
    <FileMerge/>
    <section className="challengeActions">
      <div className="receipt">
        <div className="between"><strong>Two notes → one policy</strong>
          <b>{sample ? "Sample" : "Estimated"} · {money(total)}</b></div>
        <small>Question, diagnosis and tests through Netlify AI Gateway. Netlify Database keeps the replacement history.</small>
        <details><summary>Approved note and cost details</summary>
          <h4>{demo.merged.title}</h4><p>{demo.merged.body}</p>
          <RunCosts stages={demo.stages} retrieval="Full-text search" applied="merge_notes"/>
        </details>
        <small>Dec 13 production run · {money(evidence.answerCost + evidence.healCost)} estimated</small>
      </div>
      <div className="row">
        {onTryLive && <button className="primary" disabled={busy} onClick={onTryLive}>
          {busy ? "Creating demo…" : "Try the live demo"} <Icon name="arrow"/>
        </button>}
        <ReplayLink/>
        <button className="link" onClick={restart}><Icon name="reset"/> Start over</button>
      </div>
    </section>
  </div>
}

export function Challenge({ onTryLive, busy }: { onTryLive?: () => void; busy?: boolean }) {
  const [stage, setStage] = useState<Stage>("review")
  const [choice, setChoice] = useState<Decision>()
  const main = useRef<HTMLElement>(null)
  const reviewing = stage === "review" || stage === "reveal"
  useEffect(() => {
    document.title = "The 93% challenge · UnderStudy"
    main.current?.focus({ preventScroll: true })
    scrollToTop()
  }, [stage])
  return <main ref={main} tabIndex={-1} className="challenge wide">
    <div className="challengeBar between">
      <a className="link" href="/#home"><Icon name="back"/> Exit challenge</a>
      <span>{reviewing ? "Real production result · Earlier UnderStudy build · Dec 13, 2026" : source + " · Read-only demo"}</span>
    </div>
    {reviewing ? <Review choice={choice} decide={value => { setChoice(value); setStage("reveal") }} next={() => setStage("calendar")}/>
      : stage === "calendar" ? <DatePreview approve={() => setStage("approved")}/>
      : <Approved restart={() => { setChoice(undefined); setStage("review") }} onTryLive={onTryLive} busy={busy}/>}
  </main>
}

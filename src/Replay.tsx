import { useEffect, useState } from "react"
import { Badge, Brand, Icon, scrollToTop, score } from "./ui"
import { Changes, Evidence, JumpToTest, RunCosts, TestResult } from "./Healing"
import demo from "./refund-demo.json"

export function ReplayLink() {
  return <a className="link" href="/?replay"><Icon name="play"/>{demo.placeholder ? "Preview sample walkthrough" : "Watch recorded demo"}</a>
}

export function Replay({ limited }: { limited: boolean }) {
  const [step, setStep] = useState(0)
  const answer = step === 0 ? demo.before : demo.after
  const steps = ["Conflict", "Review", "Approval", "Verify"]
  useEffect(() => {
    document.title = "UnderStudy · " + (demo.placeholder ? "Sample replay" : "Recorded demo")
    scrollToTop()
  }, [step])
  const next = <button className="primary" onClick={() => setStep((step + 1) % steps.length)}>
    {["Review the fix", "Approve in replay", "See follow-up answer", "Replay from start"][step]}
    <Icon name={step === 3 ? "reset" : "arrow"}/>
  </button>
  return <div className="app replay">
    <header><div className="shell between"><Brand/><a href="/#home" className="link">Exit replay</a></div></header>
    <main className="shell">
      <section className="guide">
        <div className="between"><strong>{demo.placeholder ? "Sample replay · illustrative data" : "Recorded run · " + demo.approvedAt.slice(0, 10)}</strong>
          <small>Read-only · No live calls or changes</small></div>
        <div className="steps">{steps.map((s, i) => <span key={s} className={i <= step ? "filled" : ""}>{s}</span>)}</div>
        {limited && step === 0 && <p role="status">The live demo reached a budget or rate limit. Continue here with the {demo.placeholder ? "sample" : "recorded"} refund case.</p>}
        {demo.placeholder && <small>Placeholder for a production recording. Dates in this example refer to December 14, 2026.</small>}
      </section>
      <article className="stack case" key={step}>
        <div className="between"><h1>{["Two policies disagree", "Review the merge", "Merge approved", "Merged policy cited"][step]}</h1>
          {step > 0 && <button className="link" onClick={() => setStep(step - 1)}><Icon name="back"/> Back</button>}</div>
        {step === 1 ? <>
          <JumpToTest/>
          <Changes targets={demo.targets} {...demo.merged}/>
          <section className="panel decision stack" id="test-results" tabIndex={-1}><TestResult test={demo.test}/>{next}</section>
          <section className="panel evidence">
            <details><summary>Diagnosis</summary>{demo.explanation}</details>
            <Evidence test={demo.test}/>
            <RunCosts stages={demo.stages} retrieval="Full-text search"/>
          </section>
        </> : step === 2 ? <>
          <p className="notice success">In this replay, one note replaced both policies. The original versions stay in the history.</p>
          <section className="panel stack"><h3>{demo.merged.title}</h3><p>{demo.merged.body}</p></section>
          <p className="notice">In a live workspace, approval also runs <strong>Recall</strong> in a background function — rechecking earlier teammate and MCP answers that cited the retired notes and surfacing updates via <code>check_recalls</code>.</p>
          {next}
          <div className="panel evidence"><RunCosts stages={demo.stages} retrieval="Full-text search" applied="merge_notes"/></div>
        </> : <section className="panel stack">
          <h2 className="question">{demo.question}</h2>
          <p>{answer.answer}</p>
          <div className="sources"><h4>Sources</h4>{answer.citations.map(title => <div key={title}><Icon name="note"/> {title}</div>)}</div>
          {next}
          <details><summary>Answer grade · {score(answer.grade)} <Badge status={answer.verdict}/></summary>{answer.grade_reason}</details>
        </section>}
      </article>
    </main>
  </div>
}

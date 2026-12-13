import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ApiError, client, type Ask, type Heal, type Suggestion } from "./api"
import { Brand, Icon, inflight, Loading, Problem, useAction, useLoad } from "./ui"
import { Questions } from "./Questions"
import { Healing } from "./Healing"
import { Knowledge } from "./Knowledge"
import { BillView, Connect } from "./Reports"

const views = { ask: "Ask", healing: "Healing", knowledge: "Knowledge", bill: "Bill", connect: "Connect" }
type View = keyof typeof views

function route() {
  const [name, id] = location.hash.slice(1).split("/")
  return { view: Object.hasOwn(views, name) ? name as View : "ask" as const, id: Number(id) || undefined }
}

type Tour = { question: string; answer?: Ask; original?: Heal; caseId?: number }

function Guide({ tour, heal, stop, busy, again, failed }: {
  tour: Tour; heal?: Heal; stop: () => void; busy: boolean; again: () => void; failed: boolean
}) {
  const { answer, original } = tour
  const error = failed || answer?.verdict === "error"
  const done = !heal && original && answer && !error
  const stage = original || heal?.status === "applied" ? 4 : tour.caseId ? (heal && !inflight(heal.status) ? 3 : 2) : 1
  const cited = done && original.fix?.note_title && answer.citations.some(n => n.title === original.fix?.note_title)
  const copy = busy ? (original ? "Checking the same question against the approved change…" : "Two policies disagree. Can a customer get a refund 20 days after paying?")
    : error ? "The question couldn’t be answered. See the details below."
    : done ? (cited ? "The new answer cites the approved note. Open the source below to read it."
      : "Compare the new answer, grade and sources below with the first result.")
    : !tour.caseId ? "No case opened. If these notes still disagree, give the answer a thumbs down and describe the conflict."
    : !heal && answer?.heal ? "The refund notes disagree. Even a well-supported answer can reveal a conflict. Open the case to follow the fix."
    : heal?.status === "applied" ? "Your change is live. Ask the same question again to check the sources."
    : heal?.status === "ready" ? "Compare the test answers below. Approve the fix if the new policy looks right."
    : heal?.status === "needs_input" ? "UnderStudy needs a fact from you before it can test the fix."
    : heal?.status === "failed" ? "The fix wasn’t applied. Review the failure below and retry."
    : heal?.status === "dismissed" || heal?.status === "rejected" ? "This case closed without changes. Start fresh for a new demo."
    : "UnderStudy is investigating. It tests any fix on a copy before you approve it."
  return <section className="guide">
    <div className="between"><div className="row"><Icon name="play"/><strong>Watch it heal</strong>
      <span className="quiet">Step {stage} of 4</span></div>
      <button className="icon" onClick={stop} aria-label="End walkthrough"><Icon name="close"/></button>
    </div>
    <div className="steps">{["Ask", "Diagnose", "Review", "Verify"].map((s, i) =>
      <span className={i < stage ? "filled" : ""} key={s}>{s}</span>)}</div>
    <p role="status">{copy}</p>
    {!busy && !error && (done ? <div className="row"><a href="#bill" className="button">See the bill <Icon name="arrow"/></a><a className="link" href="#connect">Connect an agent</a></div>
      : heal?.status === "applied" ? <button className="primary" onClick={again}>Ask again <Icon name="arrow"/></button>
      : answer?.heal && !heal ? <a className="button primary" href={"#healing/" + answer.heal.id}>Watch case #{answer.heal.id} <Icon name="arrow"/></a> : null)}
  </section>
}

type Props = { workspaceKey: string; remember: (key: string) => void; fresh: () => void }
export function Workspace({ workspaceKey, remember, fresh }: Props) {
  const api = useMemo(() => client(workspaceKey), [workspaceKey])
  const [{ view, id }, setRoute] = useState(route)
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion(n => n + 1), [])
  const summary = useLoad(api.summary, version)
  const ws = summary.data
  const meta = useLoad(api.meta)
  const [tick, setTick] = useState(0)
  const caseId = view === "healing" ? id : undefined
  const loadCases = useCallback(async () => {
    const items = await api.heals()
    if (caseId && !items.some(h => h.id === caseId)) {
      const extra = await api.heal(caseId)
      if (extra) items.unshift(extra)
    }
    return items
  }, [api, caseId, view === "healing"])
  const cases = useLoad(loadCases, version + tick, !!ws)
  const loadHistory = useCallback(async () => {
    const items = await api.asks()
    if (view === "ask" && id && !items.some(a => a.id === id)) {
      const extra = await api.answer(id)
      if (extra) items.unshift(extra)
    }
    return items
  }, [api, view, id])
  const history = useLoad(loadHistory, version, !!ws && view === "ask")
  const [tour, setTour] = useState<Tour>()
  const [pending, setPending] = useState("")
  const action = useAction()
  const main = useRef<HTMLElement>(null)
  const started = useRef(false)
  const fetching = cases.data?.some(h => inflight(h.status)) || !!ws?.counts.heals_running
  const answering = view === "ask" && history.data?.some(a => !a.verdict)
  useEffect(() => {
    if (ws) remember(workspaceKey)
  }, [ws, workspaceKey, remember])
  useEffect(() => {
    function navigate() {
      setRoute(route())
      main.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", navigate)
    window.addEventListener("focus", refresh)
    return () => {
      window.removeEventListener("hashchange", navigate)
      window.removeEventListener("focus", refresh)
    }
  }, [refresh])
  useEffect(() => {
    document.title = views[view] + " · " + (ws?.name ?? "UnderStudy")
  }, [view, ws])
  useEffect(() => {
    if (!ws || cases.loading || summary.loading) return
    const timer = setTimeout(() => {
      if (fetching && !cases.error && cases.data?.some(h => inflight(h.status))) setTick(t => t + 1)
      else refresh()
    }, cases.error ? 12000 : fetching || answering ? 3000 : 45000)
    return () => clearTimeout(timer)
  }, [ws, fetching, answering, cases.data, cases.error, cases.loading, summary.loading, history.data, refresh])
  // On completion, sync the bill, counts and citations as well as the case itself.
  const wasRunning = useRef(false)
  useEffect(() => {
    const running = cases.data?.some(h => inflight(h.status)) ?? false
    if (wasRunning.current && !running) refresh()
    wasRunning.current = running
  }, [cases.data, refresh])

  function ask(question: string, guided = false, original?: Heal) {
    if (action.busy) return
    setPending(question)
    setTour(guided ? { question, original } : undefined)
    location.hash = "ask"
    window.scrollTo(0, 0)
    action.run(async () => {
      const answer = await api.ask(question)
      history.setData(list => [answer, ...(list ?? []).filter(a => a.id !== answer.id)])
      setTour(current => current && { ...current, answer, caseId: original?.id ?? answer.heal?.id })
      if (route().view === "ask" && !route().id) {
        window.history.replaceState(null, "", "#ask/" + answer.id)
        setRoute(route())
        main.current?.focus({ preventScroll: true })
      }
      refresh()
    })
  }
  const suggestions = meta.data?.demo_questions ?? []
  const refund = suggestions.find(s => /annual.*refund/i.test(s.question))
  useEffect(() => {
    if (ws?.is_demo && refund && location.hash === "#watch" && !started.current) {
      started.current = true
      window.history.replaceState(null, "", "#ask")
      ask(refund.question, true)
    }
  }, [ws, refund])

  if ((!ws && summary.error) || (summary.error instanceof ApiError && summary.error.status === 404)) {
    const missing = summary.error instanceof ApiError && summary.error.status === 404
    return <main className="center stack"><Brand/><h1>{missing ? "Workspace not found" : "Workspace unavailable"}</h1>
      {missing ? <p>Check your private link or start a new workspace.</p> : <Problem {...summary}/>}
      <div className="row"><a href="/#home" className="button">Go home</a><button className="primary" onClick={fresh}>Start fresh</button></div>
    </main>
  }
  if (!ws) return <main className="center stack"><Brand/><Loading>Opening your workspace…</Loading></main>

  const selected = cases.data?.find(h => h.id === id)
  const current = history.data?.find(a => a.id === id)
  const watching = tour && (view === "ask" ? (id ? tour.answer?.id === id : action.busy || action.error)
    : view === "healing" && !!id && tour.caseId === id)
  const c = ws.counts
  const counts = { ask: 0, healing: c.heals_waiting + c.heals_running, knowledge: c.pending_notes, bill: 0, connect: 0 }
  function watch(s: Suggestion) {
    const existing = cases.data?.find(h => h.question === s.question && !["rejected", "dismissed"].includes(h.status))
    if (!existing || !existing.ask_id) return ask(s.question, true)
    setTour({ question: s.question, caseId: existing.id, answer: history.data?.find(a => a.id === existing.ask_id) })
    location.hash = "healing/" + existing.id
  }
  return <div className="app">
    <a href="#main" className="skip" onClick={e => { e.preventDefault(); main.current?.focus() }}>Skip to content</a>
    <header>
      <div className="shell between">
        <div className="row"><Brand/><span className="wsName">{ws.name}</span>{ws.is_demo && <span className="badge demo">Demo</span>}</div>
        <button className="link" onClick={fresh}><Icon name="reset" size={15}/> Start fresh</button>
      </div>
      <nav className="shell" aria-label="Workspace">
        {(Object.keys(views) as View[]).map(v => <a key={v} href={"#" + v} aria-current={v === view ? "page" : undefined}>
          <Icon name={v}/>{views[v]}{counts[v] > 0 && <b>{counts[v]}</b>}</a>)}
      </nav>
    </header>
    <main ref={main} id="main" tabIndex={-1} className="shell">
      <Problem {...summary}/>
      {watching && tour && <Guide tour={tour} busy={action.busy} failed={!!action.error}
        stop={() => setTour(undefined)} heal={view === "healing" ? selected : undefined}
        again={() => ask(tour.question, true, selected)}/>}
      {view === "ask" && <>
        <Problem {...meta}/>
        {action.error && !id && <div className="stack"><Problem error={action.error}/><p>{pending}</p><button onClick={() => ask(pending, !!tour, tour?.original)}>Retry question</button></div>}
        <Questions api={api} summary={ws} suggestions={suggestions} guided={!!watching} watch={ws.is_demo && refund && !watching ? () => watch(refund) : undefined}
          pending={action.busy ? pending : ""} ask={q => ask(q, !!watching && q === tour?.question, tour?.original)}
          answer={current} id={id} history={history} refresh={refresh} cases={cases.data ?? []}
          feedback={healId => {
            if (watching && tour) setTour({ ...tour, caseId: healId })
            location.hash = "healing/" + healId
          }}/>
      </>}
      {view === "healing" && <>
        <Problem {...cases}/>
        {cases.data && !(id && !selected && cases.loading) ? <Healing api={api} cases={cases.data} selected={selected} id={id} refresh={refresh}
          update={item => cases.setData(list => list?.map(h => h.id === item.id ? item : h))}
          again={question => ask(question, !!watching, selected)} busy={action.busy} guided={!!watching}/>
          : !cases.error && <Loading>Loading healing cases…</Loading>}
      </>}
      {view === "knowledge" && <Knowledge api={api} id={id} version={version} refresh={refresh}/>}
      {view === "bill" && <BillView api={api} version={version}/>}
      {view === "connect" && <Connect workspaceKey={workspaceKey}/>}
    </main>
  </div>
}

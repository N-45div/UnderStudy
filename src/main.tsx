import { createRoot } from "react-dom/client"
import { useState } from "react"
import { create } from "./api"
import { Brand, Dialog, Icon, Problem, useAction } from "./ui"
import { Workspace } from "./Workspace"
import { Replay, ReplayLink } from "./Replay"
import { Challenge, Pitch } from "./Challenge"
import "./style.css"
import "./workspace.css"
import "./challenge.css"

const storageKey = "understudy.workspace"
function remembered() {
  try { return localStorage.getItem(storageKey) } catch { return null }
}
function remember(key: string) {
  try { localStorage.setItem(storageKey, key) } catch { /* Private browsing may disable storage. */ }
}

const steps = [
  ["Ask and grade", "A teammate or MCP agent asks a question. UnderStudy cites your notes and grades every answer with a second model."],
  ["Preview on a copy", "When notes conflict, go stale, or leave a gap, UnderStudy drafts a fix and runs regression and handoff-date checks on a copy."],
  ["Approve once", "Review the before/after proof and ship in one click. Superseded notes stay in Netlify Database with full lineage."],
  ["Recall who you told", "A background worker finds past answers that cited retired notes, rechecks them, and notifies agents via check_recalls."],
]
function StepArt({ i }: { i: number }) {
  return <svg className="stepArt" aria-hidden="true" width="65" height="58" viewBox="0 0 66 58" fill="#fffdf4" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    {[
      <g transform="rotate(-8 30 30)">
        <path fill="#ff662e" d="M22 21h31q7 0 7 7v10q0 7-6 7l1 8-11-8H22z"/>
        <path d="M12 8h28q7 0 7 7v14q0 7-7 7H23l-11 8 1-8q-8 0-8-7V15q0-7 7-7z"/>
        <path d="M16 22h22" strokeDasharray=".2 9" strokeWidth="4"/>
      </g>,
      <g><path d="m13 13 21-6 9 32-22 6z" fill="#ff662e"/><path d="m20 10 26 3-4 35-26-3zM24 18l13 2m-14 4 9 1"/>
        <path d="m46 39 12 10-4 5-13-12" fill="#ff662e"/><circle cx="39" cy="33" r="12"/><path d="m39 27v6m0 5v.1" strokeWidth="3"/><path d="m9 24-6-2m8 9-6 2M50 8l3-5"/></g>,
      <g><path d="M19 7h20m-17 1v16L8 44q-3 7 5 7h33q7 0 4-7L36 24V8"/><path fill="#ff662e" d="M18 31q6-4 12 0t11 0l9 13q3 7-4 7H13q-8 0-5-7z"/><path d="M23 15h6m-6 6h4M21 43h.1m9-5h.1m7 6h.1"/><path d="M51 8q0 9 7 10-7 1-7 10-1-9-7-10 6-1 7-10z" fill="currentColor"/></g>,
      <g><path d="m13 12 31-6 8 39-32 6z" fill="#ff662e"/><path d="m19 6 31 6-8 40-31-6zM24 16l17 3m-18 3 12 2"/><circle cx="44" cy="37" r="14" fill="#ff662e"/><path d="m37 37 5 5 9-11" strokeWidth="3"/><path d="m8 12-4-3m4 10-6 1M54 15l6-3"/></g>
    ][i]}
  </svg>
}

async function start(demo: boolean, name?: string) {
  const ws = await create(demo, name)
  remember(ws.key)
  location.assign("/w/" + ws.key + (demo ? "#watch" : ""))
}

function CreateDialog({ close, fresh }: { close: () => void; fresh: boolean }) {
  const { busy, error, run } = useAction()
  const [name, setName] = useState("")
  return <Dialog title={fresh ? "Start fresh" : "Create workspace"} close={close}>
    {fresh && <div className="stack">
      <p>Save your current link to come back later. This browser will remember the new workspace instead.</p>
      <button className="primary" disabled={busy} onClick={() => run(() => start(true))}>Start a fresh demo <Icon name="arrow"/></button>
      <hr/>
    </div>}
    <form className="stack" onSubmit={e => { e.preventDefault(); run(() => start(false, name)) }}>
      <p>Start with an empty knowledge base. Anyone with the workspace link can view and edit it. Bookmark it and keep it private.</p>
      <label>Workspace name<input value={name} onChange={e => setName(e.target.value)} required maxLength={80} placeholder="Your team"/></label>
      <button disabled={busy || !name.trim()} className={fresh ? "" : "primary"}>Create workspace</button>
      {busy && <p role="status">Setting up your workspace…</p>}
      <Problem error={error}/>
    </form>
  </Dialog>
}

function Landing({ open, previous }: { open: () => void; previous: string | null }) {
  const { busy, error, run } = useAction()
  const playing = new URLSearchParams(location.search).has("challenge")
  const live = <button className="link live" onClick={() => run(() => start(true))} disabled={busy}>
    {busy ? "Creating demo…" : "Try the live demo"} <Icon name="diagonal" size={15}/>
  </button>
  return <div className="landing" id="home">
    <header className="wide between">
      <Brand/>
      <nav className="row" aria-label="Main">
        {playing ? live : <><a href="#how">How it works</a><a href="#agents">For agents</a></>}
        {previous ? <a className="button workspaceLink" href={"/w/" + previous}>My workspace <Icon name="diagonal" size={15}/></a>
          : <button onClick={open}>Create workspace <Icon name="diagonal" size={15}/></button>}
      </nav>
    </header>
    {playing ? <><Problem error={error}/><Challenge onTryLive={() => run(() => start(true))} busy={busy}/></> : <main>
      <section className="hero wide">
        <div>
          <div className="kicker">Deploy previews for AI knowledge</div>
          <h1>An AI tested its own fix.<br/>It scored <em>93%<svg viewBox="0 0 160 28" aria-hidden="true"><path d="M3 18Q69 -2 156 10Q68 6 25 25"/></svg></em>.<br/>Would you approve it?</h1>
          <p><Pitch/></p>
          <div className="row">
            <a className="button primary" href="/?challenge">Try the challenge <Icon name="arrow" size={21}/></a>
            {live}
          </div>
          <div className="row replayOption"><small>One minute · No sign-up</small><ReplayLink/></div>
          <Problem error={error}/>
        </div>
        <img src={new URL("./files.svg", import.meta.url).href} width="540" height="450" alt="A mended document in a bright orange first-aid file box"/>
      </section>
      <section id="how" className="wide">
        <h2>How it works</h2>
        <ol>{steps.map(([title, text], i) => <li key={title}>
          <div className="row"><StepArt i={i}/>{i < 3 && <span className="trail"/>}</div>
          <h3>{title}</h3><p>{text}</p>
        </li>)}</ol>
      </section>
      <section id="agents" className="wide">
        <div><h2>Bring your own agent</h2>
          <p>Connect Claude Code, Codex or Cursor over Streamable HTTP MCP. Agents query the same notes, report mistakes, check recalled answers, and immediately use newly taught facts — or test live MCP calls right from the Connect tab.</p>
          <div className="row">
            <button onClick={open}>Create workspace <Icon name="arrow"/></button>
            {live}
          </div>
        </div>
        <div className="panel stack"><div className="row"><Icon name="connect"/> MCP setup · 8 tools</div>
          <code>claude mcp add --transport http understudy &lt;mcp-url&gt;</code>
          <small>Includes ask_understudy, report_problem, check_recalls, whats_new, and answer_open_question.</small></div>
      </section>
    </main>}
    {!playing && <footer className="wide between"><Brand/><span>Built with Netlify AI Gateway and Netlify Database</span></footer>}
  </div>
}

function App() {
  const [creating, setCreating] = useState(false)
  const replay = new URLSearchParams(location.search).get("replay")
  if (replay !== null) return <Replay limited={replay === "limit"}/>
  const previous = remembered()?.match(/^[\w-]{8,64}$/)?.[0] ?? null
  const match = location.pathname.match(/^\/w\/([^/]+)\/?$/)
  const open = () => setCreating(true)
  return <>
    {match ? <Workspace workspaceKey={match[1]} remember={remember} fresh={open}/> : <Landing previous={previous} open={open}/>}
    {creating && <CreateDialog close={() => setCreating(false)} fresh={!!match}/>}
  </>
}

createRoot(document.getElementById("root")!).render(<App/>)

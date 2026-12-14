import { useState } from "react"
import type { Client, Note } from "./api"
import { Badge, date, Dialog, Icon, Loading, Problem, useAction, useLoad } from "./ui"

type Props = { api: Client; version: number; refresh: () => void; id?: number }

export function Knowledge(props: Props) {
  const { api, id, version } = props
  const { data, error, retry, setData } = useLoad(api.notes, version)
  function update(note: Note) {
    setData(items => items?.map(n => n.id === note.id ? note : n))
    props.refresh()
  }
  const [creating, setCreating] = useState(false)
  const [news, setNews] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("all")
  const results = data?.filter(n => (filter === "all" || n.status === filter)
    && [n.title, n.body, n.author, ...n.tags].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
  const current = data?.find(n => n.id === id)
  return <>
    <div className="between heading">
      <div><h1>Knowledge</h1><p>Only active notes are used in answers.</p></div>
      <div className="row"><button onClick={() => { setNews(!!id || !news); location.hash = "knowledge" }}>
        <Icon name={news && !id ? "knowledge" : "time"}/>{news && !id ? "All notes" : "What’s new"}</button>
        <button className="primary" onClick={() => setCreating(true)}><Icon name="plus"/> Add a note</button></div>
    </div>
    <Problem error={error} retry={retry}/>
    {!data && !error && <Loading>Loading notes…</Loading>}
    {id ? <>
      <a className="link" href="#knowledge" onClick={() => setNews(false)}><Icon name="back"/> All notes</a>
      {data && (current ? <NoteCard key={id} api={api} update={update} note={current} notes={data}/> : <p>This note is unavailable.</p>)}
    </> : news ? <Changes {...props}/> : data && <>
      <div className="filters">
        <input aria-label="Search notes" placeholder="Search notes, authors and tags" type="search" value={query} onChange={e => setQuery(e.target.value)}/>
        <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All notes ({data.length})</option>
          {["pending", "active", "stale", "rejected"].map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)} ({data.filter(n => n.status === s).length})</option>)}
        </select>
      </div>
      <div className="stack">
        {results?.map(n => <NoteCard key={n.id} api={api} update={update} note={n} notes={data}/>)}
        {!results?.length && <p className="panel">{data.length ? "No matching notes. Try another search or filter." : "Add your first note to start answering questions."}</p>}
      </div>
    </>}
    {creating && <NewNote {...props} close={() => setCreating(false)} add={note => setData(items => [note, ...(items ?? [])])}/>}
  </>
}

function NoteCard({ note: n, notes, api, update }: { api: Client; note: Note; notes: Note[]; update: (n: Note) => void }) {
  const { run, busy, error } = useAction()
  const change = (status: "active" | "rejected" | "stale") => run(async () => {
    const result = await api.status(n.id, status)
    update({ ...n, ...result })
  })
  const refs = notes.filter(old => old.replaced_by === n.id)
  const replacement = notes.find(other => other.id === n.replaced_by)
  return <article className="panel stack note">
    <div className="between">
      <a className="noteTitle" href={"#knowledge/" + n.id}>{n.title}</a><Badge status={n.status}/>
    </div>
    <small>#{n.id} · {n.origin} · {n.author}{n.effective_date && " · Effective " + n.effective_date}</small>
    <p className="prose">{n.body}</p>
    {n.tags.length > 0 && <div className="row">{n.tags.map((tag,i) => <span className="tag" key={i}>{tag}</span>)}</div>}
    {replacement && <a className="link" href={"#knowledge/" + replacement.id}>Replaced by #{replacement.id} · {replacement.title}</a>}
    {refs.map(r => <a className="link" key={r.id} href={"#knowledge/" + r.id}>Replaces #{r.id} · {r.title}</a>)}
    {n.status === "pending" && <div className="row">
      <button className="primary" disabled={busy} onClick={() => change("active")}>Approve note</button>
      <button disabled={busy} onClick={() => change("rejected")}>Reject</button>
    </div>}
    {n.status === "active" && <button className="link quiet" disabled={busy} onClick={() => change("stale")}>Mark stale</button>}
    {n.status === "stale" && !replacement && <button className="link" disabled={busy} onClick={() => change("active")}>Restore note</button>}
    <Problem error={error}/>
  </article>
}

function NewNote({ api, close, refresh, add }: Props & { close: () => void; add: (n: Note) => void }) {
  const { busy, run, error } = useAction()
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [author, setAuthor] = useState("")
  const [tags, setTags] = useState("")
  const values = tags.split(",").map(t => t.trim()).filter(Boolean)
  return <Dialog title="Add a note" close={close}>
    <form className="stack" onSubmit={e => {
      e.preventDefault()
      run(async () => {
        const created = await api.add({ title, body, author, tags: values })
        add(created)
        close()
        refresh()
        location.hash = "knowledge/" + created.id
      })
    }}>
      <label>Title<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={200}/></label>
      <label>Note<textarea rows={6} value={body} onChange={e => setBody(e.target.value)} required maxLength={8000}/></label>
      <label>Author (optional)<input value={author} onChange={e => setAuthor(e.target.value)} maxLength={80}/></label>
      <label>Tags (optional)<input value={tags} onChange={e => setTags(e.target.value)} placeholder="billing, refunds"/></label>
      {values.length > 10 && <p role="alert">Use up to 10 tags.</p>}
      <Problem error={error}/>
      <button className="primary" disabled={busy || !title.trim() || !body.trim() || values.length > 10}>{busy ? "Publishing…" : "Publish note"}</button>
    </form>
  </Dialog>
}

function Changes({ api, version }: Props) {
  const news = useLoad(api.news, version)
  const data = news.data
  return <div className="stack">
    <Problem {...news}/>
    {!data && !news.error && <Loading/>}
    {data && <>
      <h2>Last {data.days} days</h2>
      {!data.notes.length && !data.fixes.length && !data.recalls?.length && <p>No changes this week.</p>}
      {data.recalls?.map(r => <a className="panel stack" key={"recall-" + r.id} href={"#healing/" + r.heal_id}>
        <div className="between"><strong>Recall · told to {r.asker} ({r.channel})</strong><Badge status={r.status}/></div>
        <small>{r.question}</small>
        {r.change_summary && <p>{r.change_summary}</p>}
      </a>)}
      {data.fixes.map(f => <a className="panel stack" key={f.id} href={"#healing/" + f.id}>
        <strong>Applied fix #{f.id} · {f.question}</strong><p>{f.explanation}</p>
      </a>)}
      {data.notes.map(n => <a className="panel stack" key={n.id} href={"#knowledge/" + n.id}>
        <div className="between"><strong>{n.title}</strong><Badge status={n.status}/></div>
        <small>{n.author} · {date(n.updated_at)}</small><p>{n.summary}</p>
      </a>)}
    </>}
  </div>
}

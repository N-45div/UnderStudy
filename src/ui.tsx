import { useEffect, useRef, useState, type ReactNode } from "react"
import { ApiError } from "./api"
import mark from "./mark.svg"

export function scrollToTop() {
  document.getElementById("root")?.scrollTo(0, 0)
  window.scrollTo(0, 0)
}

const paths = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  diagonal: "M5 19 19 5M6 5h13v13",
  down: "m6 9 6 6 6-6",
  ask: "M8 19H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7l-5 3zM7 9h10M7 13h6",
  healing: "M2 12h5l3-9 4 18 3-9h5",
  knowledge: "M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15",
  bill: "M5 22V2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2zM9 9h6M9 14h4",
  connect: "M6 8h12v5a6 6 0 0 1-12 0zM9 8V2m6 6V2m-3 17v3",
  close: "M5 5l14 14M5 19 19 5",
  check: "m4 12 5 5L20 6",
  play: "M6 4v16l14-8z",
  plus: "M4 12h16M12 4v16",
  note: "M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h4",
  copy: "M9 9h12v13H9zM5 16H3V2h12v3",
  time: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2",
  warn: "M2 20 12 3l10 17zM12 10v4m0 3v.1",
  up: "M6 10h1l5-8q4 0 2 7h5q3 0 2 4l-2 7q0 1-3 1L6 20zm0 0H2v10h4",
  reset: "M3 10a9 9 0 1 1 1 7M3 4v6h6",
  send: "M12 21V4m-7 7 7-7 7 7",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  spark: "M10 3Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-10M19 2v6m-3-3h6",
}
export function Icon({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

export function Brand() {
  return <a className="brand" href="/#home"><img src={mark} width="34" height="34" alt=""/>UnderStudy</a>
}

export function useLoad<T>(load: () => Promise<T>, revision = 0, enabled = true) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<Error>()
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{ load: typeof load; revision: number }>()
  useEffect(() => {
    if (!enabled) return
    let current = true
    load().then(value => {
      if (current) { setData(value); setError(undefined) }
    }, err => { if (current) setError(err) }).finally(() => {
      if (current) setLoaded({ load, revision })
    })
    return () => { current = false }
  }, [load, revision, attempt, enabled])
  const loading = enabled && (load !== loaded?.load || revision !== loaded.revision)
  return { data, setData, loading, error, retry: () => { setError(undefined); setAttempt(n => n + 1) } }
}

export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error>()
  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try { await task() }
    catch (err) { setError(err instanceof Error ? err : new Error("Please try again.")) }
    finally { setBusy(false) }
  }
  return { busy, error, run }
}

export function Problem({ error, retry }: { error?: Error; retry?: () => void }) {
  if (!error) return null
  return <div role="alert" className="notice danger">
    <div>{error instanceof ApiError && error.status === 429 && <strong>Rate limit reached. </strong>}{error.message}</div>
    {retry && <button className="link" onClick={retry}>Try again <Icon name="reset" /></button>}
  </div>
}

export function Loading({ children = "Loading…" }: { children?: ReactNode }) {
  return <div role="status" className="row quiet"><span className="spinner" />{children}</div>
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-heading" onCancel={close}>
    <div className="between"><h2 id="dialog-heading">{title}</h2><button className="icon" onClick={close} aria-label="Close"><Icon name="close" /></button></div>
    {children}
  </dialog>
}

export function money(cost: number | null) {
  if (cost == null) return "—"
  if (cost === 0) return "$0.00"
  return "$" + cost.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })
}
export function date(value: string) {
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}
export const readable = (value: string) => value.replace(/_/g, " ").replace(/^./, l => l.toUpperCase())
export const score = (n: number | null) => n == null ? "—" : Math.round(n * 100) + "%"
export const inflight = (status?: string) => status === "queued" || status === "running"
export function Badge({ status }: { status: string }) {
  return <span className={"badge " + status}>{inflight(status) && <span className="spinner" />}{status === "ready" ? "Ready for review" : readable(status)}</span>
}

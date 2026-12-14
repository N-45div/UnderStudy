import { useState } from "react"
import type { Client } from "./api"
import { date, Icon, Loading, money, Problem, readable, useAction, useLoad } from "./ui"

export function BillView({ api, version }: { api: Client; version: number }) {
  const { data, error, retry } = useLoad(api.bill, version)
  if (!data) return error ? <Problem error={error} retry={retry}/> : <Loading>Reading the bill…</Loading>
  const { totals: t, answers, heals } = data
  const groups = [
    { title: "Purpose", rows: data.by_purpose.map(r => ({ ...r, label: readable(r.purpose) })) },
    { title: "Model", rows: data.by_model.map(r => ({ ...r, label: r.model + " · " + r.provider })) },
    { title: "Asker", rows: data.by_asker.map(r => ({ ...r, label: r.asker })) },
  ]
  return <>
    <div className="heading"><h1>Bill</h1><p>All-time estimates in USD for this workspace.</p></div>
    <div className="stack">
      <Problem error={error} retry={retry}/>
      <section className="panel stack">
        <div className="metrics">
          <div><h4>Total spend</h4><strong>{money(t.spend)}</strong><small>{t.calls} model calls</small></div>
          <div><h4>Per grounded answer</h4><strong>{money(data.cost_per_grounded_answer)}</strong><small>{answers.grounded} grounded of {answers.total} questions</small></div>
          <div><h4>Answering</h4><strong>{money(Math.max(0, t.spend - t.healing_spend))}</strong><a href="#healing" className="link quiet">{answers.flagged} flagged for healing</a></div>
          <div><h4>Healing</h4><strong>{money(t.healing_spend)}</strong><small>{heals.applied} applied · {heals.waiting} waiting</small></div>
        </div>
        {!!t.spend && <div className="meter" aria-hidden="true"><div style={{width: t.healing_spend / t.spend * 100 + "%"}}/></div>}
        <small>{t.input_tokens.toLocaleString()} input tokens · {t.output_tokens.toLocaleString()} output tokens</small>
        <p>Cost per grounded answer includes all AI spend, including healing. A grounded answer can still flag a conflict. Flagged answers have a healing case.</p>
        <p>{data.note.replace("; ", ". ")}</p>
        {t.unpriced_calls > 0 && <p className="notice">Totals exclude {t.unpriced_calls} unpriced {t.unpriced_calls === 1 ? "call" : "calls"}. A dash indicates an unknown cost.</p>}
      </section>
      {!t.calls ? <div className="panel stack"><h3>No model calls recorded yet</h3><a className="link" href="#ask">Ask a question <Icon name="arrow"/></a></div> : <>
        <div className="breakdowns">
          {groups.map(group => <section key={group.title} className="panel">
            <table><thead><tr><th>{group.title}</th><th>Calls</th><th>Cost</th></tr></thead>
              <tbody>{group.rows.map(r => <tr key={r.label}><td>{r.label}</td><td>{r.calls}</td><td>{money(r.spend)}</td></tr>)}</tbody>
            </table>
          </section>)}
        </div>
        <h2>Model calls</h2>
        <div className="panel list">
          {data.items.map(r => <details key={r.id}>
            <summary><strong>{readable(r.purpose)} · {r.asker ?? "Unknown"}</strong> {!r.ok && <span className="badge error">Failed</span>}
              <span className="price">{money(r.cost_usd)}</span><small>{date(r.created_at)} · {r.model}</small>
            </summary>
            <p>{r.provider} · {r.input_tokens} in / {r.output_tokens} out{r.latency_ms != null && " · " + r.latency_ms + " ms"}</p>
            {r.ask_id && <a className="link" href={"#ask/" + r.ask_id}>{r.question || "View question"}</a>}
            {r.heal_id && <a className="link" href={"#healing/" + r.heal_id}>Case #{r.heal_id}</a>}
          </details>)}
        </div>
        <small>Showing up to 100 recent calls and the top 12 askers by spend.</small>
      </>}
    </div>
  </>
}

const tools = [
  ["ask_understudy", "Get a cited answer, warnings, grade and question ID."],
  ["search_knowledge", "Search the team’s notes, including pending proposals."],
  ["add_knowledge", "Propose a note for human approval."],
  ["report_problem", "Report a wrong answer using its question ID."],
  ["check_recalls", "Check whether earlier answers changed after a cited note was retired."],
  ["whats_new", "See recently changed notes, approved fixes, and recalled answers."],
  ["open_questions", "Find missing facts that need an expert."],
  ["answer_open_question", "Supply facts for testing and review."],
]

function Snippet({ title, text, hint }: { title: string; text: string; hint?: string }) {
  const [state, setState] = useState("Copy")
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState("Copied")
      setTimeout(() => setState("Copy"), 2500)
    } catch { setState("Select the text to copy manually") }
  }
  return <section className="panel stack">
    <div className="between">
      <h3>{title}</h3><button className="link" onClick={copy} aria-live="polite"><Icon name={state === "Copied" ? "check" : "copy"}/>{state}</button>
    </div>
    {hint && <p>{hint}</p>}
    <pre><code>{text}</code></pre>
  </section>
}

export function Connect({ workspaceKey, api, refresh }: { workspaceKey: string; api: Client; refresh: () => void }) {
  const url = location.origin + "/mcp/" + workspaceKey
  const beforePrompt = `Before writing isRefundEligible(plan, daysSincePayment, today), call UnderStudy's ask_understudy tool to check Acme Ledger's refund policy and who approves annual exceptions. Note any policy conflicts or handoff dates before implementing.`
  const afterPrompt = `Call UnderStudy's check_recalls and ask_understudy tools for the refund policy again. Update isRefundEligible and the exception approver handoff dates to match the newly approved policy.`
  return <>
    <div className="heading"><h1>Connect</h1><p>Use your team’s knowledge from any agent that supports MCP over HTTP.</p></div>
    <div className="stack">
      <div className="notice"><Icon name="lock"/> Keep this URL private. Anyone with the key can access and change this workspace.</div>
      <Snippet title="MCP server URL" text={url}/>
      <h2>Choose your client</h2>
      <Snippet title="Claude Code" text={"claude mcp add --transport http understudy " + url}/>
      <Snippet title="Codex" text={"codex mcp add understudy --url " + url}/>
      <Snippet title="Cursor and other JSON clients" text={JSON.stringify({ mcpServers: { understudy: { url } } }, null, 2)}
        hint="Add this server to your MCP settings. In Cursor, use .cursor/mcp.json and keep the key out of version control."/>
      <h2>The bug that wasn’t in the code</h2>
      <p className="quiet">Have a real coding agent read the policy over MCP before and after you approve a heal — the code changes because the knowledge healed.</p>
      <Snippet title="1. Before approving the heal" text={beforePrompt}
        hint="Paste into Claude Code, Codex or Cursor once UnderStudy is connected. The agent flags the conflict and opens a healing case automatically."/>
      <Snippet title="2. After approving the heal" text={afterPrompt}
        hint="In a fresh session (or the same one), the agent sees the recalled answer and cites the single merged policy."/>
      <h2>Try a live MCP call</h2>
      <McpTester api={api} url={url} refresh={refresh}/>
      <h2>Available tools</h2>
      <dl className="panel">{tools.map(([name, description]) =>
        <div key={name}><dt><code>{name}</code></dt><dd>{description}</dd></div>)}</dl>
    </div>
  </>
}

function McpTester({ api, url, refresh }: { api: Client; url: string; refresh: () => void }) {
  const [tool, setTool] = useState<"ask_understudy" | "check_recalls" | "whats_new">("ask_understudy")
  const [question, setQuestion] = useState("A customer on an annual plan paid 20 days ago and wants a refund. Can we give it?")
  const [agent, setAgent] = useState("coding-agent (MCP)")
  const [output, setOutput] = useState<string | null>(null)
  const action = useAction()
  const args = tool === "ask_understudy"
    ? { question: question.trim(), asked_by: agent.trim() || "coding-agent (MCP)" }
    : tool === "check_recalls" ? {} : { days: 7 }
  const curl = `curl -sS -X POST ${url} \\\n  -H "Content-Type: application/json" \\\n  -H "Accept: application/json, text/event-stream" \\\n  -d '${JSON.stringify({
    jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args },
  }).replace(/'/g, "'\\''")}'`
  function runTool(selectedTool: typeof tool, customArgs?: Record<string, unknown>) {
    setTool(selectedTool)
    action.run(async () => {
      const res = await api.mcpCall(selectedTool, customArgs ?? args)
      setOutput(res.text)
      refresh()
    })
  }
  return <section className="panel stack">
    <p>Send a real stateless JSON-RPC 2.0 request to your workspace’s <code>/mcp</code> endpoint right from the browser.</p>
    <div className="row">
      <button type="button" className={tool === "ask_understudy" ? "primary" : ""} onClick={() => setTool("ask_understudy")}>ask_understudy</button>
      <button type="button" className={tool === "check_recalls" ? "primary" : ""} onClick={() => runTool("check_recalls", {})} disabled={action.busy}>check_recalls</button>
      <button type="button" className={tool === "whats_new" ? "primary" : ""} onClick={() => runTool("whats_new", { days: 7 })} disabled={action.busy}>whats_new</button>
    </div>
    {tool === "ask_understudy" && <>
      <div className="mcpInputs">
        <label>Question<input value={question} onChange={e => setQuestion(e.target.value)} maxLength={2000}/></label>
        <label>Caller name (asked_by)<input value={agent} onChange={e => setAgent(e.target.value)} maxLength={60}/></label>
      </div>
      <div className="row">
        <button type="button" className="primary" disabled={action.busy || question.trim().length < 3} onClick={() => runTool("ask_understudy")}>
          <Icon name="connect"/> {action.busy ? "Calling MCP…" : "Send MCP request"}
        </button>
        <button type="button" className="link" onClick={() => setQuestion("Does Acme Ledger support SAML single sign-on?")}>Use SAML question</button>
      </div>
    </>}
    {action.busy && <Loading>Calling {tool} over MCP…</Loading>}
    <Problem error={action.error}/>
    {output && <div className="mcpReply stack">
      <small>Response from <code>{tool}</code></small>
      <pre><code>{output}</code></pre>
    </div>}
    <details>
      <summary>Equivalent curl command</summary>
      <pre><code>{curl}</code></pre>
    </details>
  </section>
}

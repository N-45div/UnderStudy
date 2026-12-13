// Node 22. Run against a clean, dedicated demo after approval and Ask again.
// node scripts/capture-demo.mjs https://your-site.netlify.app <workspace-key>
import { writeFile } from "node:fs/promises"
import refundDates from "../lib/refund-dates.json" with { type: "json" }

const [, , site, key = process.env.UNDERSTUDY_WORKSPACE_KEY] = process.argv
if (!site || !/^[\w-]{8,64}$/.test(key ?? "")) throw Error("Provide a production origin and demo workspace key.")
const url = new URL(site)
if (url.protocol !== "https:" || url.username || url.password) throw Error("Use an HTTPS origin.")

async function get(path) {
  const res = await fetch(`${url.origin}/api/w/${key}/${path}`, { redirect: "error" })
    .catch(() => { throw Error("Could not reach the demo workspace.") })
  if (!res.ok) throw Error(`Demo API returned HTTP ${res.status}.`)
  return res.json()
}

// Keep only presentation fields. Exclude workspace metadata, feedback and other asks.
function answer(a) {
  return {
    answer: a.answer, grade: a.grade, verdict: a.verdict, grade_reason: a.grade_reason,
    citations: a.citations.map(n => n.title),
  }
}

async function capture() {
  if (!(await get("")).is_demo) throw Error("Use a dedicated demo workspace.")
  const [asks, heals, notes] = await Promise.all(["asks", "heals", "notes"].map(get))
  for (const h of heals) {
    if (h.status !== "applied" || h.diagnosis !== "conflict" || h.fix?.type !== "merge_notes" ||
        !h.test?.passed || !h.test.checks?.length || !/annual.*refund/i.test(h.question)) continue
    const before = asks.find(a => a.id === h.ask_id)
    const merged = notes.find(n => n.origin === "heal" && h.target_notes.length >= 2 &&
      h.target_notes.every(t => notes.some(old => old.id === t.id && old.replaced_by === n.id)))
    if (!before?.answer || !merged) continue
    const after = asks.findLast(a => a.question === before.question && a.verdict === "grounded" &&
      Date.parse(a.created_at) >= Date.parse(h.resolved_at) && a.citations.some(n => n.id === merged.id))
    if (!after) continue
    const { passed, checks, before: original, after: retest, regressions, dated } = h.test
    if (!regressions.some(r => r.demoHistory && r.passed) || dated?.length !== refundDates.length ||
        !refundDates.every(({ date, expected }, i) => {
          const d = dated[i]
          return d.date === date && d.passed && d.expected === expected && d.approver === expected &&
            d.answer && d.verdict === "grounded" && d.annual === 14 && d.monthly === 30
        })) continue
    if (!h.stages?.length || h.stages.some(s => !Number.isFinite(s.spend))) continue
    return {
      placeholder: false, approvedAt: h.resolved_at, question: before.question,
      before: answer(before), after: answer(after), explanation: h.explanation,
      targets: h.target_notes.map(({ title, body }) => ({ title, body })),
      merged: { title: merged.title, body: merged.body },
      test: { passed, checks, before: original, after: retest, regressions, dated },
      stages: h.stages,
    }
  }
  throw Error("Use a fresh demo with four passing handoff dates, a monthly check and priced model calls. Approve the merge and ask again until the merged note is cited.")
}

const json = JSON.stringify(await capture(), null, 2).replaceAll(key, "[redacted]")
if (/\/(?:w|mcp)\/[\w-]{8,}|"(?:workspace_id|workspace_key|key)"\s*:|(?<![\w-])[\w-]{24}(?![\w-])/i.test(json)) {
  throw Error("Possible private identifier in recording. Use a clean demo.")
}
await writeFile(new URL("../src/refund-demo.json", import.meta.url), json + "\n")
console.log("Saved src/refund-demo.json. Review the answers and test before publishing.")

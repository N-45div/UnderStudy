// Demo workspace: the support team of "Acme Ledger", a fictional invoicing
// SaaS. The notes contain deliberate problems so visitors can watch
// UnderStudy heal:
//   - conflict: the 30-day refund rule vs the new 14-day annual-plan rule
//   - stale:    the 100 rpm API limit vs the Oct 14 raise for Pro/Business
//   - missing:  nothing covers SAML single sign-on
import { insertNote } from "./knowledge.ts";
import { sql } from "./db.ts";

interface SeedNote {
  title: string;
  body: string;
  author: string;
  effective_date: string;
  tags: string[];
}

export const DEMO_NAME = "Acme Ledger · Support";
export const HISTORY_ASKER = "Acme demo history";
export const MONTHLY_QUESTION = "Can a monthly customer who paid 20 days ago get a refund? State the window in days.";

export const DEMO_QUESTIONS = [
  {
    question: "A customer on an annual plan paid 20 days ago and wants a refund. Can we give it?",
    expect: "Two notes disagree. Watch it detect the conflict and propose one merged rule.",
  },
  {
    question: "What's the API rate limit for a Pro customer?",
    expect: "See which limit applies after the October change for Pro and Business.",
  },
  {
    question: "Does Acme Ledger support SAML single sign-on?",
    expect: "Nobody wrote this down. It asks you, the expert, then tests your answer.",
  },
  {
    question: "The billing migration looks stuck. Should I re-run the invoice backfill script?",
    expect: "A good answer with proactive heads-ups from Priya's handoff note.",
  },
  {
    question: "Who is on call over Christmas, and what are our holiday support hours?",
    expect: "A grounded answer that pulls from two notes.",
  },
];

const NOTES: SeedNote[] = [
  {
    title: "Refund policy",
    author: "Dana Okafor",
    effective_date: "2026-03-02",
    tags: ["billing", "refunds"],
    body: "Customers can get a full refund within 30 days of any payment, on any plan. Approve it in the admin panel under Billing > Refund. Money goes back to the original card in 5-10 business days.",
  },
  {
    title: "Annual plan refunds: new rule from Dec 1",
    author: "Priya Raman",
    effective_date: "2026-12-01",
    tags: ["billing", "refunds", "annual"],
    body: "For all refund requests made on or after December 1, 2026, even for earlier purchases, annual plans are refundable only within 14 days of payment. Monthly plans keep the 30-day window. Any annual refund after 14 days is an exception and needs approval from Priya (Marco covers December 18, 2026 through January 5, 2027 inclusive).",
  },
  {
    title: "API rate limits",
    author: "Leo Brandt",
    effective_date: "2026-02-10",
    tags: ["api", "limits"],
    body: "The public API allows 100 requests per minute per API key, on every plan. Requests over the limit get HTTP 429 with a Retry-After header. Customers can't buy a higher limit.",
  },
  {
    title: "Changelog: higher API limits for Pro and Business",
    author: "Leo Brandt",
    effective_date: "2026-10-14",
    tags: ["api", "limits", "changelog"],
    body: "Since October 14, 2026, Pro and Business API keys get 300 requests per minute. Free and Starter stay at 100 requests per minute.",
  },
  {
    title: "Plans and pricing",
    author: "Dana Okafor",
    effective_date: "2026-01-05",
    tags: ["billing", "pricing"],
    body: "Free: 1 user, 20 invoices a month. Starter: $12/month. Pro: $39/month. Business: $99/month. Annual billing gives two months free. Prices exclude VAT.",
  },
  {
    title: "Escalation path",
    author: "Marco Silva",
    effective_date: "2026-06-01",
    tags: ["support", "escalation", "incidents"],
    body: "P1 (outage or data loss): post in #incidents and page on-call through PagerDuty right away. P2 (wrong charges, billing errors): billing queue, owner Priya. P3 (everything else): normal queue, first reply within one business day.",
  },
  {
    title: "Holiday support hours 2026",
    author: "Marco Silva",
    effective_date: "2026-11-20",
    tags: ["support", "holidays", "hours"],
    body: "December 24-26 and December 31-January 1: on-call only, P1 incidents only, auto-reply switched on. Every other day: normal hours, 8am-6pm CET on weekdays.",
  },
  {
    title: "On-call rotation, December",
    author: "Marco Silva",
    effective_date: "2026-12-01",
    tags: ["support", "on-call", "holidays"],
    body: "Week of Dec 14: Leo Brandt. Week of Dec 21 (covers Christmas): Sam Lee. Week of Dec 28 (covers New Year): Marco Silva.",
  },
  {
    title: "Handoff: Priya out Dec 18 - Jan 5",
    author: "Priya Raman",
    effective_date: "2026-12-10",
    tags: ["handoff", "billing", "migration", "out-of-office"],
    body: "I'm out from December 18 to January 5. The billing migration to the new invoicing engine is at step 3 of 5; steps 4-5 wait until I'm back. Do NOT re-run the invoice backfill script: it double-charges EU customers. If the migration dashboard looks stuck, that's expected until step 4. Ask Marco for Stripe dashboard access. Annual refund exceptions go to Marco while I'm away.",
  },
  {
    title: "Known bug: blank page in long invoice PDFs",
    author: "Sam Lee",
    effective_date: "2026-11-28",
    tags: ["bug", "invoices", "pdf"],
    body: "Invoices with more than 40 line items render a blank second page in the PDF export. Workaround: export as CSV, or split the invoice in two. The fix is tracked in BILL-412, expected in January.",
  },
  {
    title: "Data export",
    author: "Sam Lee",
    effective_date: "2026-04-15",
    tags: ["data", "export"],
    body: "Settings > Data > Export all produces a ZIP of CSV files (invoices, clients, payments). It can take up to an hour; the owner gets an email with the link. Only account owners can export.",
  },
  {
    title: "Account deletion and GDPR requests",
    author: "Dana Okafor",
    effective_date: "2026-05-01",
    tags: ["privacy", "gdpr", "deletion"],
    body: "Complete deletion requests within 30 days. Use the admin tool 'Erase account' and confirm to the customer by email. Issued invoices are kept, anonymized, for 7 years because tax law requires it.",
  },
  {
    title: "VAT for EU customers",
    author: "Priya Raman",
    effective_date: "2026-03-20",
    tags: ["billing", "tax", "vat"],
    body: "EU customers are charged VAT at their country's rate unless they give a valid VAT ID, which we check against VIES. With a valid VAT ID the invoice uses reverse charge and shows 0% VAT.",
  },
  {
    title: "Chargebacks",
    author: "Priya Raman",
    effective_date: "2026-07-08",
    tags: ["billing", "chargebacks"],
    body: "Never refund a payment that has been charged back: that pays twice. Respond in Stripe within 7 days with the invoice and the usage log, and tag the ticket 'chargeback'.",
  },
  {
    title: "Payment methods",
    author: "Dana Okafor",
    effective_date: "2026-03-02",
    tags: ["billing", "payments"],
    body: "We accept cards through Stripe, and SEPA direct debit for EU customers on annual plans. We don't accept PayPal or bank transfers.",
  },
  {
    title: "Accounting integrations",
    author: "Sam Lee",
    effective_date: "2026-09-10",
    tags: ["integrations", "quickbooks", "xero"],
    body: "QuickBooks and Xero sync every night at 02:00 UTC; there's a manual 'Sync now' button in Settings > Integrations. Xero connections expire after 60 days, so if sync fails ask the customer to reconnect Xero.",
  },
  {
    title: "Status page",
    author: "Leo Brandt",
    effective_date: "2026-08-22",
    tags: ["incidents", "status"],
    body: "Public status page: status.acme-ledger.example. Post within 15 minutes of any P1 incident and update at least every 30 minutes until resolved.",
  },
  {
    title: "Reply tone",
    author: "Marco Silva",
    effective_date: "2026-02-01",
    tags: ["support", "writing"],
    body: "Use plain language and the customer's first name. Never blame the customer. Every reply says what happens next and when.",
  },
];

export async function seedDemo(workspaceId: string) {
  const refundIds: number[] = [];
  for (const note of NOTES) {
    const saved = await insertNote(workspaceId, { ...note, origin: "seed" });
    if (note.tags.includes("refunds")) refundIds.push(saved.id);
  }
  // An editorial baseline, with no model calls or automatic diagnosis.
  await sql`
    INSERT INTO asks (workspace_id, question, answer, cited_note_ids, retrieved_note_ids,
                      asker, channel, grade, verdict, grade_reason)
    VALUES (${workspaceId}, ${MONTHLY_QUESTION}, 'Yes. Monthly plans have 30 days from payment.',
            ${refundIds}::int[], ${refundIds}::int[], ${HISTORY_ASKER}, 'web', 0.9, 'grounded',
            'Acme demo history. Both policies grant monthly customers 30 days. The baseline grade is illustrative.')`;
}

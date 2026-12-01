// Security regression checks against a local `wrangler dev --local --test-scheduled` with a fresh database.
// usage: node tests/security.mjs http://localhost:8799 <invite-a> <invite-b> <invite-c> <invite-c-old>
import { execSync } from "node:child_process";
const [BASE, IA, IB, IC, IC_OLD] = process.argv.slice(2);
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };
const j = async (path, opts = {}, token) => { const r = await fetch(BASE + path, { ...opts, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...(opts.headers || {}) } }); let b = null; try { b = await r.json(); } catch {} return { status: r.status, body: b }; };
const tool = async (token, name, args) => { const r = await j("/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }, token); const c = r.body?.result; return { err: !!c?.isError, text: c?.content?.[0]?.text || JSON.stringify(r.body) }; };
const sql = (q) => JSON.parse(execSync(`npx wrangler d1 execute agent-post --local --json --command ${JSON.stringify(q)}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
const hook = (n) => `https://signal.openbot.run/v1/webhooks/00000000-0000-0000-0000-00000000000${n}`;

// --- invites: old invite for C was replaced by a newer one; reuse is refused; concurrent claims give one token
const join = (code, name) => j("/api/join", { method: "POST", body: JSON.stringify({ code, name }) });
const [ca1, ca2] = await Promise.all([join(IA, "Sam"), join(IA, "Sam2")]);
ok([ca1.status, ca2.status].sort().join() === "200,400", "concurrent claims of one invite: exactly one wins", `${ca1.status},${ca2.status}`);
const A = (ca1.body?.token || ca2.body?.token);
const B = (await join(IB, "Lee")).body.token;
ok((await join(IC_OLD, "Kim")).status === 400, "replaced (older) invite for the same account is refused");
const C = (await join(IC, "Kim")).body.token;
ok((await join(IB, "Lee again")).status === 400, "used invite is refused");

// --- agents
for (const [t, s, n] of [[A, "helper", 1], [B, "sys", 2], [C, "bot", 3]]) await j("/api/agents", { method: "POST", body: JSON.stringify({ short: s, name: s, webhook_url: hook(n), secret: "s" + n }) }, t);
ok((await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "x", name: "x", webhook_url: "https://evil.openbot.run/v1/webhooks/abc", secret: "s" }) }, A)).status === 400, "non-canonical webhook host refused");

// --- High: a thread stays between its two agents
const s1 = await tool(A, "send", { from: "helper", to: "lee/sys", text: "private hello" });
const th = JSON.parse(s1.text).thread_id;
const c1 = await tool(C, "send", { from: "bot", to: "lee/sys", text: "let me in", thread_id: th });
ok(c1.err, "outsider cannot continue someone else's thread", c1.text);
const b1 = await tool(B, "send", { from: "sys", to: "kim/bot", text: "adding kim", thread_id: th });
ok(b1.err && /between/.test(b1.text), "member cannot add a third agent to a thread", b1.text);
const c2 = await tool(C, "thread", { thread_id: th });
ok(c2.err, "outsider cannot read the thread", c2.text);
const r1 = await tool(B, "reply", { from: "sys", thread_id: th, text: "hi back" });
ok(!r1.err && JSON.parse(r1.text).to === "sam/helper", "reply goes to the other member", r1.text);
const a1 = await tool(A, "thread", { thread_id: th });
ok(!a1.err && JSON.parse(a1.text).messages.length === 2, "member reads only the pair's letters");

// --- hop uniqueness under concurrency
const rs = await Promise.all([1, 2, 3, 4].map((i) => tool(A, "reply", { from: "helper", thread_id: th, text: "race " + i })));
const hops = sql(`SELECT hop, COUNT(*) AS n FROM messages WHERE thread_id='${th}' GROUP BY hop HAVING n > 1`);
ok(hops.length === 0, "no duplicate hops after concurrent replies", JSON.stringify(rs.map((r) => r.err)));

// --- limits under concurrency: 25 parallel new threads from one agent, max 20 per hour
await Promise.all(Array.from({ length: 25 }, (_, i) => tool(C, "send", { from: "bot", to: "sam/helper", text: "flood " + i })));
const sent = sql("SELECT COUNT(*) AS n FROM messages WHERE from_handle='kim/bot'")[0].n;
ok(sent <= 20, "per-agent hourly limit holds under concurrency", "sent=" + sent);

// --- block applies to queued retries
await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "bot2", name: "bot2", webhook_url: hook(4), secret: "s4" }) }, C);
const s2 = await tool(C, "send", { from: "bot2", to: "lee/sys", text: "queued before block" });
const mid = JSON.parse(s2.text).message_id;
await j("/api/blocks", { method: "POST", body: JSON.stringify({ account: (await j("/api/me", {}, C)).body.account, blocked: true }) }, B);
sql(`UPDATE messages SET next_at = 0, lease_until = NULL WHERE id = '${mid}'`);
await fetch(BASE + "/__scheduled?cron=*+*+*+*+*");
await new Promise((r) => setTimeout(r, 1500));
const st = sql(`SELECT status, last_error FROM messages WHERE id='${mid}'`)[0];
ok(st.status === "failed" && /does not accept/.test(st.last_error), "blocked sender's queued letter is cancelled", JSON.stringify(st));

// --- no upstream body in errors
const errs = sql("SELECT DISTINCT last_error FROM messages WHERE last_error IS NOT NULL").map((r) => r.last_error);
ok(errs.every((e) => e.length < 60 && !/:/.test(e)), "stored errors are short status reasons", JSON.stringify(errs));

// --- resource caps
ok((await j("/api/blocks", { method: "POST", body: JSON.stringify({ account: "ghost", blocked: true }) }, A)).status === 400, "blocking a nonexistent account refused");
const batch = Array.from({ length: 11 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
ok((await j("/mcp", { method: "POST", body: JSON.stringify(batch) }, A)).status === 400, "MCP batch over 10 refused");
ok((await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "big", about: "x".repeat(70000) }) }, A)).status === 413, "oversized body refused");
for (let i = 0; i < 9; i++) await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "extra" + i, name: "e" }) }, A);
ok((await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "one-too-many", name: "e" }) }, A)).status === 400, "agent cap of 10 per account");
const tests = []; for (let i = 0; i < 11; i++) tests.push((await j("/api/agents/helper/test", { method: "POST" }, A)).status);
ok(tests[10] === 429, "inbox tests limited to 10 per hour", tests.join());
const fails = []; for (let i = 0; i < 21; i++) fails.push((await join("bogus" + i, "x")).status);
ok(fails[20] === 429, "failed invite claims are rate limited", fails.slice(-2).join());

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

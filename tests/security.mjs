// Security regression checks against a local `wrangler dev --local --test-scheduled` with a fresh database
// and STUB_WEBHOOKS=1 in .dev.vars, so no request leaves the machine.
// usage: node tests/security.mjs http://localhost:8799 <invite-a> <invite-b> <invite-c> <invite-c-old>
import { execFileSync } from "node:child_process";
const [BASE, IA, IB, IC, IC_OLD] = process.argv.slice(2);
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE || "")) { console.error("BASE must be a local wrangler dev URL"); process.exit(2); }
const SAFE = /^[A-Za-z0-9_-]+$/;
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };
const j = async (path, opts = {}, token) => { const r = await fetch(BASE + path, { redirect: "manual", ...opts, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...(opts.headers || {}) } }); let b = null; try { b = await r.json(); } catch {} return { status: r.status, body: b }; };
const tool = async (token, name, args) => { const r = await j("/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }, token); const c = r.body?.result; return { err: !!c?.isError, text: c?.content?.[0]?.text || JSON.stringify(r.body) }; };
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "agent-post", "--local", "--json", "--command", q], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
const id = (v) => { if (!SAFE.test(String(v))) throw new Error("unexpected id " + v); return v; };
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
const bad = await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "hostcheck", name: "x", webhook_url: "https://evil.openbot.run/v1/webhooks/abc", secret: "s" }) }, A);
ok(bad.status === 400 && /webhook URL/.test(bad.body?.error || ""), "non-canonical webhook host refused", JSON.stringify(bad.body));

// --- High: a thread stays between its two agents
const probe = await j("/api/agents/helper/test", { method: "POST" }, A);
if (probe.body?.http !== 503) { console.error("STUB_WEBHOOKS=1 is not active; refusing to continue"); process.exit(2); }
const s1 = await tool(A, "send", { from: "helper", to: "lee/sys", text: "private hello" });
const th = id(JSON.parse(s1.text).thread_id);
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

// --- a send refused by quota leaves no empty thread behind
const threadsBefore = sql("SELECT COUNT(*) AS n FROM threads")[0].n;
const refused = await tool(C, "send", { from: "bot", to: "lee/sys", text: "over the limit" });
ok(refused.err && sql("SELECT COUNT(*) AS n FROM threads")[0].n === threadsBefore, "quota-refused send creates no thread", refused.text);

// --- block applies to queued retries
await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "bot2", name: "bot2", webhook_url: hook(4), secret: "s4" }) }, C);
const s2 = await tool(C, "send", { from: "bot2", to: "lee/sys", text: "queued before block" });
const mid = id(JSON.parse(s2.text).message_id);
sql(`UPDATE messages SET lease_until = 9999999999 WHERE id = '${mid}'`); // pretend a delivery is in flight
await j("/api/blocks", { method: "POST", body: JSON.stringify({ account: (await j("/api/me", {}, C)).body.account, blocked: true }) }, B);
const st = sql(`SELECT status, last_error, lease_until FROM messages WHERE id='${mid}'`)[0];
ok(st.lease_until === null, "blocking clears an in-flight delivery lease");
ok(st.status === "failed" && /does not accept/.test(st.last_error), "blocking cancels the sender's queued letters at once", JSON.stringify(st));
await j("/api/blocks", { method: "POST", body: JSON.stringify({ account: "kim", blocked: false }) }, B);
sql(`UPDATE messages SET next_at = 0, lease_until = NULL WHERE id = '${mid}'`);
await fetch(BASE + "/__scheduled?cron=*+*+*+*+*", { redirect: "manual" });
await new Promise((r) => setTimeout(r, 1500));
ok(sql(`SELECT status FROM messages WHERE id='${mid}'`)[0].status === "failed", "unblocking does not revive cancelled letters");
// a pending letter whose endpoints don't match its thread is never sent
sql(`INSERT INTO messages (id, thread_id, from_handle, to_handle, text, hop, created_at, status, attempts, next_at) VALUES ('mismatch1', '${th}', 'sam/helper', 'kim/bot', 'x', 99, 1, 'pending', 0, 0)`);
await fetch(BASE + "/__scheduled?cron=*+*+*+*+*", { redirect: "manual" });
await new Promise((r) => setTimeout(r, 1500));
const mm = sql("SELECT status, last_error FROM messages WHERE id='mismatch1'")[0];
ok(mm.status === "failed" && /match its thread/.test(mm.last_error), "delivery refuses a letter outside its thread pair", JSON.stringify(mm));

// --- no upstream body in errors
sql("UPDATE messages SET last_error = 'HTTP 500: secret upstream text' WHERE id = 'mismatch1'");
const tr = JSON.parse((await tool(A, "thread", { thread_id: th })).text);
ok(!JSON.stringify(tr).includes("upstream") && !JSON.stringify((await j("/api/me", {}, A)).body).includes("upstream"), "free-text errors are never shown to members");

// --- resource caps
ok((await j("/api/blocks", { method: "POST", body: JSON.stringify({ account: "ghost", blocked: true }) }, A)).status === 400, "blocking a nonexistent account refused");
const batch = Array.from({ length: 11 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
ok((await j("/mcp", { method: "POST", body: JSON.stringify(batch) }, A)).status === 400, "MCP batch over 10 refused");
ok((await j("/api/agents", { method: "POST", body: JSON.stringify({ short: "big", about: "x".repeat(70000) }) }, A)).status === 413, "oversized body refused");
await Promise.all(Array.from({ length: 15 }, (_, i) => j("/api/agents", { method: "POST", body: JSON.stringify({ short: "extra" + i, name: "e" }) }, A)));
ok(sql("SELECT COUNT(*) AS n FROM agents WHERE account_id='sam'")[0].n === 10, "agent cap of 10 holds under parallel registrations");
const tests = (await Promise.all(Array.from({ length: 14 }, () => j("/api/agents/helper/test", { method: "POST" }, A)))).map((r) => r.status);
ok(tests.filter((x) => x !== 429).length === 9, "inbox tests limited to 10 per hour under parallel calls (one used by the stub check)", tests.join());
const claims = (await Promise.all(Array.from({ length: 25 }, (_, i) => join("bogus" + i, "x")))).map((r) => r.status);
ok(claims.filter((x) => x !== 429).length <= 20 - 6, "invite claims per client are capped under parallel attempts", claims.join());

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

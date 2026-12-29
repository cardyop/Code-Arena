const { describe, test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { openStore, eloChange } = require('../core/store')
const { judge, runFile } = require('../core/runner')
const { problems, byId } = require('../core/problems')
const { bank, fromBank } = require('../core/questions')
const ai = require('../core/ai')
const { startMatchServer } = require('../core/match-server')
const { Match, botSeconds } = require('../core/match')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ca-test-'))

const solutions = require('./solutions.json')
function player(s, name, opts) {
    const user = s.signup({ username: name, email: name + '@x.com', password: 'longenough' }), events = [], waits = []
    if (opts.elo) user.elo = opts.elo
    const m = new Match({ user, store: s, emit: e => { events.push(e); waits.splice(0).forEach(f => f()) }, ...opts })
    m.wait = async type => { while (!events.some(e => e.type === type)) await new Promise(r => waits.push(r)); return events.find(e => e.type === type) }
    m.start(); return m
}
describe('core', { concurrency: true }, () => {
test('there are 40 problems with at least 8 tests each', () => { assert.equal(problems.length, 40); for (const p of problems) { assert.ok(p.tests.length >= 8, p.id); assert.equal(p.hints.length, 2) } })
test('every problem can be solved, and its starter code does not pass', async () => {
    await Promise.all(problems.map(async p => {
        const r = await judge(p, solutions[p.id], 'python')
        assert.equal(r.passed, r.total, p.id + ' ' + JSON.stringify(r))
        assert.notEqual((await judge(p, 'def solution(*a):\n pass', 'python')).passed, r.total)
    }))
})
test('judge: JavaScript, errors, endless loops, printing, missing function', async () => {
    const p = byId('two-sum')
    const [js, err, loop, noisy, none] = await Promise.all([
        judge(p, 'function solution(n,t){for(let i=0;i<n.length;i++)for(let j=0;j<i;j++)if(n[i]+n[j]===t)return [i,j]}', 'javascript'),
        judge(p, 'def solution(a,b): return 1/0', 'python'), judge(p, 'def solution(a,b):\n while True: pass', 'python'),
        judge(byId('reverse'), 'def solution(s):\n print("hi", end="")\n return s[::-1]', 'python'), judge(p, 'x = 1', 'python')])
    assert.equal(js.passed, js.total); assert.equal(err.passed, 0); assert.match(err.results[0].error, /ZeroDivision/)
    assert.ok(loop.timedOut); assert.equal(noisy.passed, noisy.total); assert.match(none.stderr, /called solution/)
})
test('runs Python, JavaScript and C++ files with input', async () => {
    const d = tmp(), f = (n, c) => { fs.writeFileSync(path.join(d, n), c); return path.join(d, n) }
    const [py, js, cpp, bad] = await Promise.all([runFile(f('a.py', 'print("hi", input())'), 'om'), runFile(f('a.js', 'console.log(1+1)')),
        runFile(f('a.cpp', '#include <iostream>\nint main(){int x;std::cin>>x;std::cout<<x*2;}'), '21'), runFile(f('b.cpp', 'int main({'))])
    assert.equal(py.stdout, 'hi om\n'); assert.equal(js.stdout, '2\n'); assert.equal(cpp.stdout, '42'); assert.notEqual(bad.code, 0); assert.match(bad.stderr, /error/)
    fs.rmSync(d, { recursive: true })
})
test('accounts: passwords are hashed and checked', () => {
    const d = tmp(), s = openStore(path.join(d, 'x.db'))
    const u = s.signup({ username: 'a', email: 'A@x.com', password: 'longenough' })
    assert.equal(u.password, undefined); assert.equal(s.login({ email: 'a@x.com', password: 'longenough' }).id, u.id)
    assert.throws(() => s.login({ email: 'a@x.com', password: 'nope' })); assert.throws(() => s.signup({ username: 'b', email: 'a@X.com', password: 'longenough' }))
    assert.throws(() => s.signup({ username: 'b', email: 'b@x.com', password: 'short' })); s.changePassword(u.id, { oldPassword: 'longenough', newPassword: 'another-one' }); assert.throws(() => s.login({ email: 'a@x.com', password: 'longenough' })); assert.throws(() => s.changePassword(u.id, { oldPassword: 'x', newPassword: 'another-one' })); s.login({ email: 'a@x.com', password: 'another-one' }); s.close()
    for (const f of fs.readdirSync(d)) assert.ok(!fs.readFileSync(path.join(d, f)).includes('longenough'))
    fs.rmSync(d, { recursive: true })
})
test('question bank is well formed', () => {
    for (const list of Object.values(bank)) for (const [q, o] of list) { assert.ok(q); assert.equal(new Set(o).size, 4) }
    const q = fromBank('expert'), src = bank.expert.find(b => b[0] === q.question); assert.equal(q.options['ABCD'.indexOf(q.correct)], src[1][0])
})
test('questions: no repeats, answers double-checked, clear reasons when AI is unavailable', async t => {
    const seen = []; for (let i = 0; i < bank.beginner.length; i++) seen.unshift(fromBank('beginner', seen).question)
    assert.equal(new Set(seen).size, bank.beginner.length); const again = fromBank('beginner', seen); assert.ok(again.repeat); assert.equal(again.question, seen.at(-1))
    assert.ok(ai.tooSimilar('What does a loop do?', 'what does a LOOP do ?')); assert.ok(!ai.tooSimilar('What does print(2+3) show in Python?', 'What does print(2*3) show in Python?'.replace('print', 'len')))
    let replies = [], bodies = []
    t.mock.method(global, 'fetch', async (_u, o) => { bodies.push(JSON.parse(o.body)); const r = replies.shift(); if (r instanceof Error) throw r; return r.status ? { ok: false, status: r.status, json: async () => ({ error: { message: 'x' } }) } : { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(r) } }] }) } })
    const q = question => ({ question, A: 'one', B: 'two', C: 'three', D: 'four', correct: 'B', explanation: 'because' }), ok = { answer: 'B', exactly_one_right: true }
    replies = [q('Old question about lists?'), q('Shaky question?'), { answer: 'C', exactly_one_right: true }, q('Brand new question?'), ok]
    const r = await ai.question({ key: 'k' }, 'beginner', ['Old question about lists?'])
    assert.equal(r.question, 'Brand new question?'); assert.equal(r.options['ABCD'.indexOf(r.correct)], 'two'); assert.equal(r.source, 'AI'); assert.equal(bodies.length, 5)
    assert.ok(bodies[0].messages[1].content.includes('Old question about lists?')); assert.ok(!JSON.stringify(bodies[4]).includes('because'))
    replies = [q('What prints?\\nx = 1'), ok]; assert.equal((await ai.question({ key: 'k' }, 'beginner')).question, 'What prints?\nx = 1')
    replies = [{ status: 401 }]; bodies = []; assert.match((await ai.question({ key: 'k' }, 'expert')).reason, /did not accept/); assert.equal(bodies.length, 1)
    replies = [1, 2, 3].map(() => new TypeError('fetch failed')); assert.match((await ai.question({ key: 'k' }, 'expert')).reason, /internet/)
    assert.equal((await ai.question({}, 'expert')).reason, 'no-key')
})
test('gate: missed topics come back, and later each time', () => {
    const s = openStore(':memory:'), u = s.signup({ username: 'a', email: 'a@x.com', password: 'longenough' }), day = 86400000, now = Date.now()
    s.recordTopic(u.id, 'loops', 'beginner', true, now); assert.equal(s.dueTopic(u.id, now), null)
    s.recordTopic(u.id, 'loops', 'beginner', false, now); assert.equal(s.dueTopic(u.id, now).topic, 'loops')
    s.recordTopic(u.id, 'loops', 'beginner', true, now); assert.equal(s.dueTopic(u.id, now), null); assert.equal(s.dueTopic(u.id, now + day).topic, 'loops')
    for (let i = 0; i < 4; i++) s.recordTopic(u.id, 'loops', 'beginner', true, now); assert.equal(s.topics(u.id).length, 0)
    const all = new Set(Object.values(ai.TOPICS).flat()); for (const list of Object.values(bank)) for (const q of list) assert.ok(all.has(q[2]), q[0])
    const q = fromBank('intermediate', [], 'recursion'); assert.equal(q.topic, 'recursion')
})
test('password recovery works once, and old databases are upgraded', () => {
    const d = tmp(), f = path.join(d, 'old.db'), { DatabaseSync } = require('node:sqlite'), old = new DatabaseSync(f)
    old.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'beginner', assessment_done INTEGER NOT NULL DEFAULT 0, elo INTEGER NOT NULL DEFAULT 1200, created_at INTEGER NOT NULL)"); old.close()
    const s = openStore(f), u = s.signup({ username: 'a', email: 'a@x.com', password: 'longenough' })
    assert.throws(() => s.resetPassword({ email: 'a@x.com', code: '', newPassword: 'brand-new-1' }))
    const code = s.newRecoveryCode(u.id); assert.match(code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/)
    assert.throws(() => s.resetPassword({ email: 'a@x.com', code: 'AAAA-AAAA-AAAA-AAAA', newPassword: 'brand-new-1' })); assert.throws(() => s.resetPassword({ email: 'a@x.com', code, newPassword: 'short' }))
    const next = s.resetPassword({ email: 'A@x.com', code: code.toLowerCase().replaceAll('-', ' '), newPassword: 'brand-new-1' }).code
    assert.notEqual(next, code); s.login({ email: 'a@x.com', password: 'brand-new-1' }); assert.throws(() => s.resetPassword({ email: 'a@x.com', code, newPassword: 'brand-new-2' }))
    s.close(); fs.rmSync(d, { recursive: true })
})
test('bot adapts to the player', () => {
    const m = (result, seconds, title = 'Two Sum') => ({ is_bot: 1, solved: result === 'win' ? 1 : 0, result, seconds, problem: title }), avg = h => { let t = 0; for (let i = 0; i < 300; i++) t += botSeconds(byId('reverse'), h); return t / 300 }
    const fresh = avg([]), fast = avg([m('win', 90), m('win', 100), m('win', 110)]), losing = avg([m('loss', 400), m('loss', 400)])
    assert.ok(fast < 130 && fast > 80, 'fast ' + fast); assert.ok(losing > fresh * 1.3, 'losing'); assert.ok(avg([m('win', 1)]) >= 45)
})
test('matchmaking prefers close ratings, then widens', { timeout: 15000 }, async () => {
    const s = openStore(':memory:'), srv = await startMatchServer({ port: 0, widen: 400 }), server = `ws://127.0.0.1:${srv.port}`
    const a = player(s, 'low', { mode: 'online', server, elo: 1200 }), b = player(s, 'high', { mode: 'online', server, elo: 2600 }), t0 = Date.now()
    await new Promise(r => setTimeout(r, 400)); assert.equal(a.state, 'searching')
    const c = player(s, 'near', { mode: 'online', server, elo: 1230 }); assert.equal((await a.wait('found')).opponent.name, 'near'); assert.equal(b.state, 'searching')
    const d = player(s, 'far', { mode: 'online', server, elo: 1300 }); assert.equal((await d.wait('found')).opponent.name, 'high'); assert.ok(Date.now() - t0 > 1000)
    for (const p of [a, b, c, d]) p.leave(); srv.close()
})
const steps = (file, code, breaks, script, input) => new Promise((resolve, reject) => {
    const d = fs.realpathSync(tmp()), f = path.join(d, file), seen = [], timer = setTimeout(() => { s.stop(); reject(new Error('debugger got stuck: ' + JSON.stringify(seen))) }, 12000)
    fs.writeFileSync(f, code)
    const s = require('../core/debug').startDebug({ file: f, root: d, breaks: { [f]: breaks }, input, onEvent(e) {
        seen.push(e)
        if (e.type === 'stop' || e.type === 'value') { let next = script.shift(); while (next?.cmd === 'breaks') { s.command(next); next = script.shift() } next ? s.command(next) : s.stop() }
        if (e.type === 'end') { clearTimeout(timer); fs.rmSync(d, { recursive: true, force: true }); resolve({ seen, stops: seen.filter(x => x.type === 'stop'), out: seen.filter(x => x.type === 'out').map(x => x.text).join(''), values: seen.filter(x => x.type === 'value').map(x => x.text) }) }
    } })
})
const named = (stop, n) => stop.vars.find(v => v.name === n)?.value
test('debugger: Python breakpoints, stepping, values, input and errors', async () => {
    const code = 'import json\ndef add(a, b):\n    c = a + b\n    return c\nx = add(2, 3)\nprint(json.dumps(x), input())\n1/0\n'
    const r = await steps('a.py', code, [5], [{ cmd: 'into' }, { cmd: 'over' }, { cmd: 'eval', text: 'a * 10' }, { cmd: 'out' }, { cmd: 'continue' }], 'hey')
    assert.equal(r.stops[0].line, 5); assert.ok(r.stops.some(s => s.stack[0].name === 'add' && s.line === 4 && named(s, 'c') === '5' && s.stack[1].line === 5)); assert.deepEqual(r.values, ['20'])
    assert.ok(r.stops.every(s => path.basename(s.file) === 'a.py')); assert.match(r.out, /5 hey/); assert.match(r.out, /line 7[\s\S]*ZeroDivisionError/); assert.doesNotMatch(r.out, /bdb|<string>/)
    const loop = await steps('b.py', 'for i in range(3):\n    print(i)\n', [2], [{ cmd: 'continue' }, { cmd: 'breaks', breaks: {} }, { cmd: 'continue' }]); assert.equal(loop.stops.length, 2); assert.equal(loop.seen.at(-1).code, 0)
    const none = await steps('c.py', 'y = 1\nprint(y)\n', [], [{ cmd: 'continue' }]); assert.equal(none.stops[0].line, 1)
})
test('debugger: JavaScript breakpoints, stepping and values', async () => {
    const code = 'function add(a, b) {\n  const c = a + b\n  return c\n}\nconst list = [1, 2]\nconst x = add(2, 3)\nconsole.log("got", x)\n'
    const r = await steps('a.js', code, [6], [{ cmd: 'into' }, { cmd: 'over' }, { cmd: 'eval', text: 'a * 10' }, { cmd: 'continue' }])
    assert.equal(r.stops[0].line, 6); assert.equal(named(r.stops[0], 'list'), '[1, 2]'); assert.equal(r.stops[1].stack[0].name, 'add'); assert.equal(named(r.stops[2], 'c'), '5'); assert.deepEqual(r.values, ['20'])
    assert.match(r.out, /got 5/); assert.doesNotMatch(r.out, /Debugger|debugger/); assert.equal(r.seen.at(-1).code, 0)
})
test('checks Python and C++ without running them', async () => {
    const { check } = require('../core/runner')
    const [bad, good, cpp] = await Promise.all([check('/tmp/a.py', 'x = 1\nif x\n  pass'), check('/tmp/a.py', 'print("never")'), check('/tmp/a.cpp', 'int main() {\n  int x = "a";\n}')])
    assert.equal(bad[0].line, 2); assert.deepEqual(good, []); assert.equal(cpp[0].line, 2)
})
test('git: start, stage, commit, change, compare, discard, branch', async () => {
    const d = tmp(), g = require('../core/git').actions, run = a => require('node:child_process').execFileSync('git', a, { cwd: d })
    assert.equal((await g.status(d)).repo, false); await g.init(d); run(['config', 'user.name', 'T']); run(['config', 'user.email', 't@x.com']); run(['config', 'commit.gpgsign', 'false'])
    fs.mkdirSync(path.join(d, 'sub')); fs.writeFileSync(path.join(d, 'sub', 'é a.py'), 'one\n'); fs.writeFileSync(path.join(d, 'b.py'), 'b\n')
    assert.deepEqual((await g.status(d)).changed.map(f => f.name).sort(), ['b.py', 'sub/é a.py']); await g.stage(d, {}); await g.unstage(d, { name: 'b.py' }); let s = await g.status(d); assert.equal(s.staged.length, 1); assert.equal(s.changed[0].state, 'new')
    assert.throws(() => g.commit(d, { message: ' ' })); await g.stage(d, {}); await g.commit(d, { message: '-first "x"' }); s = await g.status(d); assert.equal(s.log[0].subject, '-first "x"'); assert.equal(s.changed.length, 0)
    fs.writeFileSync(path.join(d, 'b.py'), 'changed\n'); assert.equal(await g.before(d, { name: 'b.py' }), 'b\n'); assert.equal((await g.status(path.join(d, 'sub'))).changed.length, 0); await g.discard(d, { name: 'b.py' }); assert.equal(fs.readFileSync(path.join(d, 'b.py'), 'utf8'), 'b\n')
    await g.switch(d, { branch: 'idea', create: true }); s = await g.status(d); assert.equal(s.branch, 'idea'); assert.deepEqual(s.branches.sort(), ['idea', 'main']); await assert.rejects(async () => g.switch(d, { branch: '--bad' }))
    fs.rmSync(d, { recursive: true, force: true })
})
test('progress: days in a row, rating history, and deleting an account', () => {
    const s = openStore(':memory:'), u = s.signup({ username: 'a', email: 'a@x.com', password: 'longenough' }), other = s.signup({ username: 'b', email: 'b@x.com', password: 'longenough' })
    assert.deepEqual([s.progress(u.id).streak, s.progress(u.id).ratings], [0, [1200]])
    s.markSolved(u.id, 'reverse'); s.addAsked(u.id, 'q'); s.recordMatch(u.id, { opponent: 'x', isBot: true, problem: 'p', result: 'win', eloChange: 16, seconds: 5, solved: true }); s.recordMatch(u.id, { opponent: 'x', isBot: true, problem: 'p', result: 'loss', eloChange: -10, seconds: 5, solved: false })
    const now = new Date(), at = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12), p = s.progress(u.id)
    assert.equal(p.streak, 1); assert.deepEqual(p.ratings, [1200, 1216, 1206]); assert.deepEqual(Object.values(p.days), [4]); assert.equal(s.progress(u.id, at(1)).streak, 1); assert.equal(s.progress(u.id, at(2)).streak, 0)
    s.recordTopic(u.id, 'loops', 'beginner', false); s.addProject(u.id, { name: 'p', dir: '/x', language: 'python' }); s.addAsked(other.id, 'q'); s.deleteUser(u.id)
    assert.equal(s.user(u.id), undefined); assert.throws(() => s.login({ email: 'a@x.com', password: 'longenough' })); assert.equal(s.asked(other.id).length, 1)
})
test('elo', () => { assert.equal(eloChange(1200, 1200, 1), 16); assert.equal(eloChange(1200, 1200, 0), -16); assert.ok(eloChange(1000, 1600, 1) > 28) })

test('two real players: first to solve wins; leaving loses; bot wins on time; no server gives an error', { timeout: 20000 }, async () => {
    const s = openStore(':memory:'), srv = await startMatchServer({ port: 0 }), server = `ws://127.0.0.1:${srv.port}`
    const a = player(s, 'ann', { mode: 'online', server }), b = player(s, 'bob', { mode: 'online', server })
    const [fa, fb] = await Promise.all([a.wait('found'), b.wait('found')])
    assert.equal(fa.problem.id, fb.problem.id); assert.equal(fa.opponent.name, 'bob')
    assert.notEqual((await b.run('def solution(*a): return None', 'python', true)).passed, 99); assert.equal(b.state, 'playing')
    await a.run(solutions[fa.problem.id], 'python', true)
    assert.equal((await a.wait('result')).result, 'win'); assert.equal((await b.wait('result')).result, 'loss')
    assert.equal(s.user(a.user.id).elo, 1216); assert.equal(s.user(b.user.id).elo, 1184)
    const c = player(s, 'cat', { mode: 'online', server }), d = player(s, 'dan', { mode: 'online', server })
    await Promise.all([c.wait('found'), d.wait('found')]); c.leave()
    assert.equal((await d.wait('result')).result, 'win'); assert.equal(s.stats(c.user.id).losses, 1)
    assert.equal(s.stats(d.user.id).bestSeconds, null); assert.equal(typeof s.stats(a.user.id).bestSeconds, 'number')
    const bot = player(s, 'eve', { mode: 'bot', botDelay: 0.1 }), br = await bot.wait('result'); assert.equal(br.result, 'loss'); assert.equal(br.eloChange, 0); assert.equal(s.user(bot.user.id).elo, 1200)
    srv.close()
    const lost = player(s, 'fay', { mode: 'online', server: 'ws://127.0.0.1:1' }); assert.match((await lost.wait('error')).message, /reach/)
})
test('lost connection: a player can come back, and staying offline is a loss', { timeout: 20000 }, async () => {
    const s = openStore(':memory:'), srv = await startMatchServer({ port: 0, grace: 1.5 }), server = `ws://127.0.0.1:${srv.port}`
    const pair = async (x, y) => { const p = [x, y].map(n => player(s, n, { mode: 'online', server, grace: 1.5 })); await Promise.all(p.map(m => m.wait('found'))); return p }
    const solve = m => m.run(solutions[m.problem.id], 'python', true)
    // Comes back in time, and a solution finished while offline still counts.
    const [a, b] = await pair('ann', 'bob')
    a.ws.terminate(); await a.wait('reconnecting'); await b.wait('away'); await solve(a)
    assert.equal((await a.wait('result')).result, 'win'); await a.wait('reconnected'); assert.equal((await b.wait('result')).result, 'loss')
    // Never comes back: a loss for them and a win for the other player.
    const nowhere = 'ws://192.0.2.1:9'
    const [c, d] = await pair('cat', 'dan')
    c.server = nowhere; c.ws.terminate()
    const [rc, rd] = await Promise.all([c.wait('result'), d.wait('result')])
    assert.deepEqual([rc.result, rc.reason, rd.result, rd.reason], ['loss', 'lost', 'win', 'lost'])
    assert.equal(s.user(c.user.id).elo, 1184); assert.equal(s.user(d.user.id).elo, 1216)
    // The other player solves it during the gap, so the result is waiting on return.
    const [e, f] = await pair('eve', 'fay')
    e.server = nowhere; e.ws.terminate(); await f.wait('away'); await solve(f); assert.equal((await f.wait('result')).result, 'win')
    clearTimeout(e.retry); e.server = server; e.connect()
    assert.deepEqual([(await e.wait('result')).result, (await e.wait('result')).reason], ['loss', 'solved'])
    // The server itself stopping is nobody's loss.
    const [g, h] = await pair('gus', 'hal'); srv.close()
    for (const m of [g, h]) { assert.match((await m.wait('error')).message, /not counted/); assert.equal(s.user(m.user.id).elo, 1200) }
})
})

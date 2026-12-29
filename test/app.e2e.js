// Clicks through the real app in a hidden window with temporary data.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-e2e-')), shots = process.env.SHOTS
Object.assign(process.env, { CODEARENA_DATA: path.join(tmp, 'data'), CODEARENA_PROJECTS: path.join(tmp, 'projects'), CODEARENA_HIDDEN: '1', CODEARENA_NO_SERVER: '1', CODEARENA_ENV: path.join(tmp, 'env') })
delete process.env.GROQ_API_KEY
const { startMatchServer } = require('../core/match-server'), { bank } = require('../core/questions'), WebSocket = require('ws')
require('../index.js')
const right = Object.fromEntries(Object.values(bank).flat().map(([q, o]) => [q, o[0]]))
const problems = []
let win, recovery
// A page that is changing may never reply, so every request has a time limit.
const js = (code, ms = 5000) => Promise.race([win.webContents.executeJavaScript(`(async()=>{${code}})()`),
    new Promise((_, no) => setTimeout(() => no(new Error('No reply from page: ' + code.slice(0, 80))), ms))])
const wait = async (cond, what, ms = 9000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { try { if (await js(`return !!(${cond})`, 800)) return } catch { /* page is changing */ } await new Promise(r => setTimeout(r, 60)) }
    throw new Error(`Timed out: ${what} | ${await js('return location.href + " " + document.body.innerText.slice(0, 600)')}`)
}
const at = page => wait(`location.pathname.endsWith('/${page}.html') && document.readyState === 'complete'`, page)
const click = id => js(`document.getElementById('${id}').click()`)
const shot = async name => {
    if (!shots) return
    await new Promise(r => setTimeout(r, 900))
    const img = await Promise.race([win.webContents.capturePage().catch(() => null), new Promise(r => setTimeout(r, 2500))])
    if (img) fs.writeFileSync(path.join(shots, name + '.png'), img.toPNG()); else console.log('     (no screenshot: ' + name + ')')
}
const answer = async () => {
    const q = await js(`return document.getElementById('questionText').textContent`)
    await js(`[...document.querySelectorAll('.option')].find(o => o.querySelector('.option-text').textContent === ${JSON.stringify(right[q])}).click()`)
}
const real = global.fetch
let n = 0
function aiOn() {
    fs.writeFileSync(process.env.CODEARENA_ENV, 'GROQ_API_KEY=gsk_pretend_key\n')
    global.fetch = async (_u, o) => {
        const kind = JSON.parse(o.body).response_format?.json_schema.name
        const c = { question: () => ({ question: `Pretend number ${++n} about topic${n} item${n}?`, A: 'right', B: 'b', C: 'c', D: 'd', correct: 'A', explanation: 'Because it is.' }), check: () => ({ answer: 'A', exactly_one_right: true }), review: () => ({ strength: 'Clear `names`.', improvement: 'Look at the **inner loop**.', time: 'O(n^2)', memory: 'O(1)' }) }[kind]
        return { ok: true, json: async () => ({ choices: [{ message: { content: c ? JSON.stringify(c()) : 'Try <img src=x> `range`' } }] }) }
    }
}
function aiOff() { fs.rmSync(process.env.CODEARENA_ENV); global.fetch = real }
const step = async (name, fn) => { await fn(); console.log('ok   ' + name) }
const twoSum = 'def solution(a, t):\n    for i in range(len(a)):\n        for j in range(i):\n            if a[i] + a[j] == t: return [j, i]'

setTimeout(() => { console.error('FAIL the whole test took over 60 seconds'); app.exit(1) }, 60000)
app.whenReady().then(async () => {
    while (!(win = BrowserWindow.getAllWindows()[0])) await new Promise(r => setTimeout(r, 50))
    win.webContents.on('console-message', e => { if (e.level === 'error') problems.push(`${e.message} (${e.sourceId}:${e.lineNumber})`) })
    let code = 0
    try {
        require('electron').nativeTheme.themeSource = 'light'; await at('auth'); await shot('1-login')
        await step('sign up, with a short password refused', async () => {
            await js(`$('signupTab').click(); $('signupUsername').value='<b>Om</b>'; $('signupEmail').value='om@example.com'; $('signupPassword').value='short'; $('signupBtn').click()`)
            await wait(`$('feedback').textContent.includes('8 characters')`, 'short password')
            await js(`$('signupPassword').value='test-password'; $('signupBtn').click()`); await wait(`document.querySelector('.recovery')`, 'recovery code')
            recovery = await js(`return document.querySelector('.recovery').textContent`); await shot('13-recovery'); await js(`document.querySelector('.modal button').click()`); await at('assessment')
        })
        await step('skill test, all right = expert', async () => {
            await shot('2a-intro'); await click('beginBtn')
            for (let i = 1; i <= 10; i++) {
                await wait(`$('progressText').textContent.startsWith('Question ${i} ') && !$('questionScreen').classList.contains('hidden')`, 'question ' + i)
                if (i === 1) await shot('2-skill-test')
                await answer(); await wait(`!$('nextBtn').classList.contains('hidden')`, 'next'); await click('nextBtn')
            }
            await wait(`$('scoreNumber').textContent === '10/10' && $('resultLevel').textContent === 'expert'`, 'result'); await click('startBtn'); await at('gatekeeper')
        })
        await step('GateKeeper blocks other pages until answered', async () => {
            await js(`go('home_page')`); await at('gatekeeper')
            await wait(`!$('submitBtn').disabled && !$('questionSection').classList.contains('hidden')`, 'gate'); await shot('3-gatekeeper')
            await js(`[...document.querySelectorAll('.option')].find(o => o.querySelector('.option-text').textContent !== ${JSON.stringify('x')} && !Object.values(${JSON.stringify(right)}).includes(o.querySelector('.option-text').textContent)).click(); $('submitBtn').click()`)
            await wait(`$('submitText').textContent === 'Next question'`, 'wrong answer'); await click('submitBtn')
            await wait(`!$('submitBtn').disabled && $('submitText').textContent === 'Open the gate'`, 'next question'); assert.match(await js(`return $('source').textContent`), /^$|is back/); await answer(); await click('submitBtn'); await at('home_page')
        })
        await step('GateKeeper with the owner key: new AI question each time, no AI options shown to players (pretend Groq)', async () => {
            aiOn()
            await js(`go('gatekeeper')`); await at('gatekeeper'); await wait(`$('questionText').textContent.startsWith('Pretend number 1') && !$('questionSection').classList.contains('hidden')`, 'AI question'); await shot('11-gate-ai')
            await click('hintBtn'); await wait(`$('questionText').textContent.startsWith('Pretend number 2')`, 'different question')
            await js(`[...document.querySelectorAll('.option')].find(o => o.querySelector('.option-text').textContent === 'b').click(); $('submitBtn').click()`); await wait(`$('feedback').textContent.includes('Because it is.')`, 'explanation')
            assert.ok(!/key|settings|turn on/i.test(await js(`return document.body.innerText`)))
            assert.ok(!JSON.stringify(await js(`return await call('settings')`)).includes('gsk_'))
            aiOff(); await js(`go('home_page')`); await at('home_page')
        })
        await step('editor: project, run, stop, tabs, problems, quick open, menus, terminal, rename, delete, search', async () => {
            await wait(`document.body.dataset.ready && $('welcome').textContent.includes('<b>Om</b>') && !$('guide').classList.contains('hidden') && $('days').children.length > 100`, 'name shown as text, first steps'); await shot('5a-first-home')
            await click('new-project-btn'); await js(`const i=document.querySelector('.modal input'); i.value='First App'; document.querySelector('.modal-buttons button:last-child').click()`)
            await at('editor_main'); await wait(`document.body.dataset.ready`, 'editor')
            await wait(`$('iconMentor').getBoundingClientRect().right <= innerWidth`, 'every tab visible'); await click('runBtn'); await wait(`$('outputContent').textContent.includes('Hello, CodeArena!') && $('outputContent').textContent.includes('Finished')`, 'run'); await shot('4-editor')
            await js(`editor.setValue('print(int(input()) * 2)'); $('inputContent').value='21'; $('runBtn').click()`); await wait(`$('outputContent').textContent.includes('42')`, 'input')
            await js(`editor.setValue('while True: pass'); $('runBtn').click()`); await wait(`running`, 'started'); await new Promise(r => setTimeout(r, 400)); await click('runBtn'); await wait(`!running`, 'stop')
            await click('newFileBtn'); await js(`document.querySelector('.modal input').value='../evil.py'; document.querySelector('.modal-buttons button:last-child').click()`); await wait(`document.querySelector('.modal .bad').textContent`, 'bad name')
            await js(`document.querySelector('.modal input').value='helper.js'; document.querySelector('.modal-buttons button:last-child').click()`); await wait(`current === 'helper.js'`, 'new file')
            await js(`editor.setValue('console.log("needle", 6 * 7)'); $('runBtn').click()`); await wait(`$('outputContent').textContent.includes('needle 42')`, 'js')
            await js(`$('iconSearch').click(); $('searchInput').value='NEEDLE'; $('searchInput').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))`); await wait(`$('searchResults').textContent.includes('helper.js:1')`, 'search')
            await js(`$('iconMentor').click(); $('chatInput').value='help'; $('chatSend').click()`); await wait(`$('chat').textContent.includes('not available')`, 'mentor without key')
            aiOn(); await js(`$('chatInput').value='help'; $('chatSend').click()`); await wait(`$('chat').querySelector('code')?.textContent === 'range' && !$('chat').querySelector('img')`, 'mentor reply'); aiOff()
            await js(`editor.setValue('let a = 1\\nthrow new Error("boom")'); await run()`); await wait(`$('problemsContent').textContent.includes('boom') && $('problemsContent').textContent.includes('line 2') && $('errorCount').textContent === '1'`, 'problem list'); await js(`showView('iconFiles'); showTab('problems')`); await shot('4b-problems')
            await js(`editor.setValue('1')`); await wait(`$('errorCount').textContent === '0'`, 'problem cleared by editing')
            const key = (k, o = {}) => js(`(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true, cancelable: true, ...${JSON.stringify(o)} }))`)
            await key('p', { ctrlKey: true }); await js(`const i = document.querySelector('.quick input'); i.value = 'mainpy'; i.oninput()`); await wait(`document.querySelector('.quick .on').textContent.includes('main.py')`, 'quick open'); await key('Enter'); await wait(`current === 'main.py' && tabs.size === 2`, 'switch tab')
            await key('P', { ctrlKey: true, shiftKey: true }); await wait(`document.querySelectorAll('.quick-list button').length > 25`, 'command palette'); await shot('4c-palette'); await key('Escape')
            await click('menuBtn'); await wait(`document.querySelectorAll('.sheet button').length > 45 && document.querySelector('.sheet').scrollWidth <= document.querySelector('.sheet').clientWidth`, 'menu'); await shot('4e-menu'); await key('Escape'); await wait(`!document.querySelector('.sheet')`, 'menu closed')
            const type = text => js(`$('terminalInput').value = ${JSON.stringify(text)}; $('terminalInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`)
            await js(`editor.setValue('name = input("Name? ")\\nprint("Hi " + name)'); showTab('terminal')`); await type('python3 main.py'); await wait(`$('terminalLog').textContent.includes('Name? ')`, 'terminal prompt'); await type('Om'); await wait(`$('terminalLog').textContent.includes('Hi Om') && !busy`, 'terminal input')
            await type('mkdir -p sub && echo hey > sub/note.md'); await wait(`!busy && files.includes('sub/note.md')`, 'terminal makes files'); await type('cd sub'); await wait(`$('terminalPrompt').textContent === 'sub $'`, 'cd'); await type('sleep 60'); await wait(`busy`, 'busy')
            await js(`$('terminalInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true }))`); await wait(`!busy`, 'ctrl+c'); await js(`openFolders.add('sub'); drawTree()`); await shot('4d-terminal')
            const press = `document.querySelector('.modal-buttons button:last-child').click()`
            await js(`renameFile('helper.js'); document.querySelector('.modal input').value = 'main.py'; ${press}`); await wait(`document.querySelector('.modal .bad').textContent.includes('already exists')`, 'rename onto a file'); await js(`document.querySelector('.modal input').value = 'tools.js'; ${press}`); await wait(`files.includes('tools.js') && !files.includes('helper.js') && !document.querySelector('.modal')`, 'rename')
            const { shell } = require('electron'); let trashed; shell.trashItem = async f => { trashed = f; fs.rmSync(f) }
            await js(`deleteFile('tools.js'); ${press}`); await wait(`!files.includes('tools.js')`, 'delete'); assert.match(trashed, /First App.tools\.js$/)
            await js(`editor.setValue('print(5)'); await closeTab()`); await wait(`!current && !$('welcome').classList.contains('hidden')`, 'all tabs closed'); await js(`openFile('main.py')`); await wait(`current === 'main.py' && editor.getValue() === 'print(5)'`, 'saved on close')
            // live checks, breakpoints and stepping
            await js(`editor.setValue('def f(:\\n  pass')`); await wait(`$('errorCount').textContent !== '0'`, 'live check')
            await js(`editor.setValue('def add(a, b):\\n    c = a + b\\n    return c\\n\\ntotal = add(2, 3)\\nprint("total", total)\\n')`); await wait(`$('errorCount').textContent === '0'`, 'check cleared')
            await js(`toggleBreak('main.py', 5); editor.setPosition({ lineNumber: 1, column: 1 })`); await key('F6'); await wait(`paused?.line === 5`, 'paused at breakpoint'); await key('F11'); await wait(`paused?.stack[0].name === 'add' && paused.line === 2`, 'step in'); await key('F10'); await wait(`paused?.line === 3 && $('dbgVars').textContent.includes('c5')`, 'values')
            await js(`$('dbgInput').value = 'a * 100'; $('dbgInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`); await wait(`$('dbgAnswers').textContent.includes('200')`, 'check a value'); await shot('4f-debug'); await js(`debugGo()`); await wait(`!debugging && $('dbgOut_').textContent.includes('total 5') && $('dbgOut_').textContent.includes('Finished')`, 'debug end'); await js(`toggleBreak('main.py', 5)`)
            // outline, definition, split
            await js(`showView('iconOutline')`); await wait(`$('outlineList').textContent.includes('add')`, 'outline'); await js(`editor.setPosition({ lineNumber: 5, column: 10 }); goDefinition()`); await wait(`editor.getPosition().lineNumber === 1`, 'definition')
            await js(`split()`); await wait(`views.length === 2 && active === 1`, 'split'); await shot('4g-split'); await js(`await closeTab()`); await wait(`views.length === 1`, 'split closes with its file'); await js(`openFile('main.py')`); await wait(`current === 'main.py'`, 'open again')
            // new folder, replace everywhere
            await js(`$('newFileBtn').click(); document.querySelector('.modal input').value = 'lib/tools.py'; ${press}`); await wait(`current === 'lib/tools.py' && files.includes('lib/tools.py')`, 'file in new folder'); await js(`editor.setValue('total = 1  \\n'); await saveTidy()`); assert.equal(await js(`return await call('readFile', { id, name: 'lib/tools.py' })`), 'total = 1\n')
            await js(`showView('iconSearch'); $('searchInput').value = 'total'; $('optWord').checked = true; await search(); $('replaceInput').value = 'sum_$1'; $('replaceBtn').click(); ${press}`); await wait(`$('searchNote').textContent.startsWith('Replaced 4 in 2')`, 'replace all'); await wait(`editor.getValue().startsWith('sum_$1 = 1')`, 'open file follows')
            // changes
            for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com'], ['commit.gpgsign', 'false']]) { process.env.GIT_CONFIG_COUNT = String(Number(process.env.GIT_CONFIG_COUNT || 0) + 1); process.env['GIT_CONFIG_KEY_' + (process.env.GIT_CONFIG_COUNT - 1)] = k; process.env['GIT_CONFIG_VALUE_' + (process.env.GIT_CONFIG_COUNT - 1)] = v }
            await js(`showView('iconGit')`); await wait(`$('gitPanel').textContent.includes('Start keeping history')`, 'no repo'); await js(`$('gitPanel').querySelector('.btn').click()`); await wait(`gitNow.repo && $('gitCount').textContent === '3'`, 'repo')
            await js(`$('commitMessage').value = 'First'; $('commitBtn').click()`); await wait(`gitNow.log?.[0]?.subject === 'First' && $('gitCount').classList.contains('hidden')`, 'commit'); await js(`await openFile('main.py'); editor.setValue(editor.getValue() + 'print("new line")\\n'); await save(); await refresh()`); await wait(`gitNow.changed.length === 1`, 'change seen')
            await js(`$('gitPanel').querySelector('.change .file').click()`); await wait(`differ?.getLineChanges()?.length === 1`, 'compare'); await shot('4h-changes'); await js(`discard('main.py'); ${press}`); await wait(`gitNow.changed.length === 0 && !editor.getValue().includes('new line') && !differ`, 'discard')
            // settings are kept, themes and layouts
            await js(`openSettings()`); await shot('4i-settings'); await js(`document.querySelector('.modal .solid').click(); setPref('theme', 'night')`); await shot('4j-night'); await js(`setPref('theme', 'chalk'); setPref('layout', 'below'); showView('iconFiles')`); await shot('4k-chalk'); await js(`await call('saveEditorPrefs', prefs)`); assert.equal((await js(`return await call('editorPrefs')`)).layout, 'below'); await js(`setPref('theme', 'court'); setPref('layout', 'side'); editor.setValue('print(5)'); await save()`)
            win.setContentSize(800, 600); await wait(`innerWidth <= 800 && document.documentElement.scrollWidth <= innerWidth && $('runBtn').getBoundingClientRect().right <= innerWidth && $('menuBtn').getBoundingClientRect().right <= innerWidth && $('commandCenter').offsetWidth >= 60 && $('codeEditor').offsetHeight > 100`, 'small editor'); await shot('small-editor'); win.setContentSize(1280, 800)
            const esc = await js(`return (await window.arena.call('readFile', { id, name: '../../../data/codearena.db' })).error`); assert.match(esc, /outside/)
            await click('backBtn'); await at('home_page'); await wait(`document.body.innerText.includes('First App') && !$('topics').classList.contains('hidden')`, 'project and missed topic'); await shot('5-home')
        })
        await step('practice: wrong, hint, right', async () => {
            await click('practiceBtn'); await at('practice'); await wait(`document.body.dataset.ready`, 'practice')
            await js(`open(list.find(p => p.id === 'two-sum')); $('submitBtn').click()`); await wait(`$('outputBox').textContent.includes('0 of 12')`, 'wrong')
            await js(`$('levelFilter').children[3].click()`); await wait(`[...$('problemList').children].length === list.filter(p => p.difficulty === 'Hard').length`, 'filter'); await js(`$('levelFilter').children[0].click(); $('problemSearch').value = 'two s'; $('problemSearch').oninput()`); await wait(`$('problemList').children.length === 1`, 'find'); await js(`$('problemSearch').value = ''; draw()`)
            await click('hintBtn'); await wait(`$('hints').children.length === 1 && $('hints').textContent.includes('pair')`, 'built-in hint')
            aiOn(); await click('hintBtn'); await wait(`$('hints').textContent.includes('range')`, 'AI hint')
            await js(`editor.setValue(${JSON.stringify(twoSum)}); $('submitBtn').click()`); await wait(`$('outputBox').textContent.includes('12 of 12') && $('solvedText').textContent.startsWith('1 of')`, 'right'); await wait(`$('hints').textContent.includes('inner loop')`, 'review'); aiOff(); await shot('6-practice')
        })
        await step('bot match starts, leaving loses', async () => {
            await js(`go('pvp_lobby')`); await at('pvp_lobby'); await click('startBotBtn'); await at('pvp'); await wait(`document.body.dataset.ready`, 'bot'); await shot('7-battle')
            await click('leaveBtn'); await js(`document.querySelector('.modal-buttons button:last-child').click()`); await at('pvp_lobby'); await wait(`$('totalLosses').textContent === '1'`, 'loss')
        })
        await step('online match: opponent progress and win by them leaving', async () => {
            const srv = await startMatchServer({ port: 0 }), net = require('node:net'), links = new Set()
            // The app connects through this, so the test can cut its connection.
            const cable = net.createServer(c => { const u = net.connect(srv.port, '127.0.0.1'); links.add(c); for (const x of [c, u]) x.on('error', () => {}); c.on('close', () => u.destroy()); u.on('close', () => c.destroy()); c.pipe(u); u.pipe(c) })
            await new Promise(ok => cable.listen(0, '127.0.0.1', ok))
            await js(`await call('saveServer', 'ws://127.0.0.1:${cable.address().port}')`)
            await click('startPvpBtn'); await at('pvp')
            let ws = new WebSocket(`ws://127.0.0.1:${srv.port}`), token
            ws.on('message', raw => { token = JSON.parse(raw).token || token })
            ws.on('open', () => ws.send(JSON.stringify({ type: 'join', name: 'Rival', elo: 1250, level: 'beginner' })))
            await wait(`document.body.dataset.ready && $('opponentName').textContent === 'Rival'`, 'found')
            ws.send(JSON.stringify({ type: 'progress', passed: 2, total: 4 })); await wait(`$('opponentStatus').textContent.includes('2/4')`, 'progress'); await shot('12-line-moves')
            links.forEach(c => c.destroy()); await wait(`$('yourStatus').textContent === 'Reconnecting' && $('outputBox').textContent.includes('counts as a loss')`, 'reconnecting'); await shot('13-reconnecting')
            await wait(`$('yourStatus').textContent === 'Coding' && $('outputBox').textContent.includes('connected again')`, 'reconnected')
            ws.close(); await wait(`$('opponentStatus').textContent === 'Reconnecting'`, 'rival away')
            ws = new WebSocket(`ws://127.0.0.1:${srv.port}`); ws.on('open', () => ws.send(JSON.stringify({ type: 'resume', token }))); await wait(`$('opponentStatus').textContent.includes('2/4')`, 'rival back')
            aiOn(); await js(`editor.setValue('def solution(*a): return 1')`); ws.send(JSON.stringify({ type: 'leave' })); await wait(`$('resultTitle').textContent.includes('You win') && $('review').textContent.includes('inner loop')`, 'win'); aiOff(); await shot('8-result')
            await click('homeBtn'); await at('pvp_lobby'); await wait(`$('totalWins').textContent === '1'`, 'win saved'); await shot('9-lobby'); srv.close(); cable.close()
        })
        await step('small window: nothing is cut off', async () => {
            win.setContentSize(800, 600)
            for (const page of ['home_page', 'practice', 'pvp_lobby', 'settings']) {
                await js(`go('${page}')`); await at(page); await wait(`innerWidth <= 800 && $('rail').children.length && document.fonts.status === 'loaded'`, page + ' small')
                if (page === 'practice') await wait(`document.body.dataset.ready`, 'practice small')
                assert.ok(await js(`return document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.btn')].every(b => !b.offsetParent || (b.getBoundingClientRect().right <= innerWidth && b.getBoundingClientRect().left >= 0))`), page + ' is cut off')
                await shot('small-' + page)
            }
            win.setContentSize(1280, 800)
        })
        await step('settings and log out', async () => {
            await js(`go('settings')`); await at('settings'); await wait(`$('serverUrl').value`, 'settings'); await shot('10-settings'); await js(`$('themePick').querySelector('[data-theme=dark]').click()`); await wait(`matchMedia('(prefers-color-scheme: dark)').matches && $('themePick').querySelector('[data-theme=dark]').getAttribute('aria-pressed') === 'true'`, 'dark mode'); await shot('10b-dark')
            for (const p of ['home_page', 'practice', 'pvp_lobby']) { await js(`go('${p}')`); await at(p); if (p === 'practice') await wait(`document.body.dataset.ready`, 'dark practice'); await wait(`$('rail').children.length`, p); await shot('dark-' + p) }
            await js(`go('settings')`); await at('settings'); await wait(`$('serverUrl').value`, 'settings again'); await js(`$('themePick').querySelector('[data-theme=light]').click()`); await wait(`!matchMedia('(prefers-color-scheme: dark)').matches`, 'light mode')
            await js(`$('oldPassword').value='test-password'; $('newPassword').value='test-password2'; $('savePassword').click()`); await wait(`$('feedback').textContent.includes('Password changed')`, 'change password')
            await click('logoutBtn'); await at('auth')
            await js(`$('loginEmail').value='om@example.com'; $('loginPassword').value='wrong-one'; $('loginBtn').click()`); await wait(`$('feedback').textContent.includes('Wrong')`, 'wrong password')
            await js(`$('forgotBtn').click(); $('resetCode').value='${recovery}'; $('resetPassword').value='test-password3'; $('resetBtn').click()`); await wait(`document.querySelector('.recovery')`, 'reset'); assert.notEqual(await js(`return document.querySelector('.recovery').textContent`), recovery)
            await js(`document.querySelector('.modal button').click()`); await at('gatekeeper')
            assert.match(await js(`return (await window.arena.call('deleteAccount', 'wrong')).error`), /not right/); await js(`await call('deleteAccount', 'test-password3'); go('auth')`); await at('auth'); assert.match(await js(`return (await window.arena.call('login', { email: 'om@example.com', password: 'test-password3' })).error`), /Wrong/)
        })
    } catch (e) { console.error('FAIL ' + e.message); code = 1 }
    console.log('page errors:', [...new Set(problems)])
    app.on('will-quit', () => fs.rmSync(tmp, { recursive: true, force: true }))
    app.exit(code); fs.rmSync(tmp, { recursive: true, force: true })
})

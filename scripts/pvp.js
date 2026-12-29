const mode = new URLSearchParams(location.search).get('mode') === 'bot' ? 'bot' : 'online'
let editor, me, problem, deadline, ticker, busy = false, language = 'python'
const drafts = {}
// What each side is doing, put back after a lost connection returns.
const doing = { your: 'Coding', opponent: 'Coding' }
const status = (who, text) => { $(who + 'Status').textContent = doing[who] = text }
const show = id => ['matchmakingScreen', 'battleScreen', 'resultScreen'].forEach(s => $(s).classList.toggle('hidden', s !== id))
// The line between the two sides moves towards whoever is behind.
let score = { you: 0, rival: 0 }
const moveLine = () => $('scoreboard').style.setProperty('--mid', 50 + (score.you - score.rival) * 22 + '%')
const tick = () => { $('timer').textContent = mmss(Math.max(0, (deadline - Date.now()) / 1000)) }

async function start() {
    clearInterval(ticker)
    $('findingTitle').textContent = mode === 'bot' ? 'The bot is warming up' : 'Looking for a player'
    $('findingText').textContent = mode === 'bot' ? 'It plays at about your usual speed. Pass every test before it does. Bot matches do not change your rating.' : 'We look for someone near your rating first, then search wider the longer you wait.'
    show('matchmakingScreen')
    me = await guard()
    await call('startMatch', mode)
}
async function begin(e) {
    problem = e.problem
    for (const k in drafts) delete drafts[k]
    deadline = Date.now() + e.seconds * 1000; tick(); ticker = setInterval(tick, 500)
    $('yourName').textContent = me.username; $('yourElo').textContent = me.elo; status('your', 'Coding')
    $('opponentName').textContent = e.opponent.name; $('opponentElo').textContent = e.opponent.elo; status('opponent', 'Coding')
    score = { you: 0, rival: 0 }; moveLine()
    $('problemTitle').textContent = problem.title; $('problemDesc').textContent = problem.desc; $('problemDifficulty').textContent = $('problemDifficulty').dataset.d = problem.difficulty
    $('exInput').textContent = 'Input: ' + problem.example.input; $('exOutput').textContent = 'Output: ' + problem.example.output
    $('outputBox').textContent = 'Run example tries your code once. Submit checks every test. The first to pass them all wins.'
    show('battleScreen')
    editor ??= await makeEditor($('codeEditor'), '', language)
    monaco.editor.setModelLanguage(editor.getModel(), language)
    editor.setValue(problem.starter[language]); editor.focus()
    document.body.dataset.ready = '1'
}
$('langSelect').onchange = () => {
    drafts[language] = editor.getValue(); language = $('langSelect').value
    monaco.editor.setModelLanguage(editor.getModel(), language)
    editor.setValue(drafts[language] ?? problem.starter[language])
}
async function check(submit) {
    if (busy) return
    busy = true; $('runBtn').disabled = $('submitBtn').disabled = true
    $('outputBox').textContent = 'Running...'
    try {
        const r = await call('matchRun', { code: editor.getValue(), language, submit })
        showReport($('outputBox'), r)
        if (submit) { status('your', `${r.passed}/${r.total} tests`); score.you = r.passed / r.total; moveLine() }
    } catch (e) { $('outputBox').textContent = e.message }
    busy = false; $('runBtn').disabled = $('submitBtn').disabled = false
}
$('runBtn').onclick = () => check(false)
$('submitBtn').onclick = () => check(true)

window.arena.onMatch(e => {
    if (e.type === 'found') begin(e)
    if (e.type === 'opponent') { status('opponent', `${e.passed}/${e.total} tests`); score.rival = e.total ? Math.min(1, e.passed / e.total) : 0; moveLine() }
    if (e.type === 'away') $('opponentStatus').textContent = 'Reconnecting'
    if (e.type === 'back') $('opponentStatus').textContent = doing.opponent
    if (e.type === 'reconnecting') { $('yourStatus').textContent = 'Reconnecting'; $('outputBox').textContent = `Your connection was lost. Trying to reconnect. After ${e.seconds} seconds offline this counts as a loss. You can keep coding.` }
    if (e.type === 'reconnected') { $('yourStatus').textContent = doing.your; $('outputBox').textContent = 'You are connected again.' }
    if (e.type === 'error') { clearInterval(ticker); $('findingTitle').textContent = 'Match stopped'; $('findingText').textContent = e.message; show('matchmakingScreen') }
    if (e.type === 'result') {
        clearInterval(ticker); document.querySelector('.modal-overlay')?.remove()
        $('resultTitle').textContent = e.result === 'win' ? (e.reason === 'left' ? 'Your opponent left. You win.' : e.reason === 'lost' ? 'Your opponent lost connection. You win.' : 'You win') : e.result === 'loss' ? 'You lose' : 'Draw'
        $('resultNote').textContent = `${problem.title}, against ${$('opponentName').textContent}.` + (e.reason === 'time' ? ' Time ran out.' : e.reason === 'lost' && e.result === 'loss' ? ' You were offline for too long.' : '')
        $('eloChange').textContent = mode === 'bot' ? 'Rating unchanged' : `${e.eloChange >= 0 ? '+' : ''}${e.eloChange} rating`; $('eloChange').classList.toggle('down', e.eloChange < 0)
        // The winner takes most of the court.
        const share = { win: 82, draw: 50, loss: 18 }[e.result], [mine, theirs] = $('resultCourt').children
        mine.style.setProperty('--share', 50); theirs.style.setProperty('--share', 50)
        setTimeout(() => { mine.style.setProperty('--share', share); theirs.style.setProperty('--share', 100 - share) }, 60)
        $('speedScore').textContent = mmss(e.seconds); $('complexityScore').textContent = `${e.passed}/${e.total}`
        $('qualityScore').textContent = e.ms === null ? 'Not run' : e.ms + ' ms'
        show('resultScreen')
        const code = editor?.getValue() ?? ''
        if (code.trim() && code !== problem.starter[language]) showReview($('review'), { id: problem.id, code, language, passed: e.passed === e.total })
        else $('review').replaceChildren(el('p', { className: 'dim', textContent: 'You had not written any code yet. Try this problem in Practice.' }))
    }
})
const leave = async () => { await call('leaveMatch'); go('pvp_lobby') }
$('cancelBtn').onclick = leave
$('homeBtn').onclick = leave
$('leaveBtn').onclick = () => popup({ title: 'Leave the match?', text: 'Leaving counts as a loss.', ok: 'Leave', onOk: leave })
$('playAgainBtn').onclick = start
start()

let editor, list, solved, current, hintsShown = 0, busy = false
const drafts = {}
const lang = () => $('langSelect').value
const key = () => current.id + ':' + lang()

function draw() {
    $('solvedText').textContent = `${solved.size} of ${list.length} solved`
    const level = $('levelFilter').querySelector('[aria-pressed=true]').textContent, find = $('problemSearch').value.trim().toLowerCase()
    const shown = list.filter(p => (level === 'All' || p.difficulty === level) && p.title.toLowerCase().includes(find))
    $('problemList').replaceChildren(...(shown.length ? shown.map(p => { const b = el('button', { className: (p === current ? 'active ' : '') + (solved.has(p.id) ? 'solved' : ''), onclick: () => open(p) }, svg(solved.has(p.id) ? 'done' : 'todo'), el('span', { textContent: p.title }), el('small', { textContent: p.difficulty })); if (solved.has(p.id)) b.title = 'Solved'; return b })
        : [el('p', { className: 'dim', textContent: 'No problem matches. Try another word or level.' })]))
}
function loadCode() {
    monaco.editor.setModelLanguage(editor.getModel(), lang())
    editor.setValue(drafts[key()] ?? current.starter[lang()])
}
function open(p) {
    current = p; hintsShown = 0
    $('hints').replaceChildren(); $('hintBtn').disabled = false; $('hintBtn').textContent = 'Give me a hint'; $('hintBtn').classList.remove('hidden')
    $('problemTitle').textContent = p.title; $('problemDesc').textContent = p.desc; $('problemDifficulty').textContent = $('problemDifficulty').dataset.d = p.difficulty
    $('exInput').textContent = 'Input: ' + p.example.input; $('exOutput').textContent = 'Output: ' + p.example.output
    $('outputBox').textContent = 'Run example tries your code once. Submit checks every test.'
    loadCode(); draw()
}
async function check(submit) {
    if (busy) return
    busy = true; $('runBtn').disabled = $('submitBtn').disabled = true
    $('outputBox').textContent = 'Running...'
    const p = current
    try {
        const r = await call('tryProblem', { id: p.id, code: editor.getValue(), language: lang(), submit })
        const done = submit && r.passed === r.total, code = editor.getValue()
        if (done) { solved.add(p.id); draw() }
        if (p === current) {
            showReport($('outputBox'), r)
            if (done) { $('hintBtn').classList.add('hidden'); const box = el('div', { className: 'review' }); $('hints').replaceChildren(el('h2', { textContent: 'Review of your code' }), box); showReview(box, { id: p.id, code, language: lang(), passed: true }) }
        }
    } catch (e) { $('outputBox').textContent = e.message }
    busy = false; $('runBtn').disabled = $('submitBtn').disabled = false
}
$('problemSearch').oninput = draw
for (const b of $('levelFilter').children) b.onclick = () => { for (const o of $('levelFilter').children) o.setAttribute('aria-pressed', o === b); draw() }
$('runBtn').onclick = () => check(false)
$('submitBtn').onclick = () => check(true)
$('langSelect').onchange = loadCode
$('hintBtn').onclick = async () => {
    const p = current, note = el('div', { textContent: 'Looking at your code...' })
    $('hintBtn').disabled = true; $('hints').append(note)
    try { note.replaceChildren(rich(await call('hint', { id: p.id, n: hintsShown++, code: editor.getValue(), language: lang(), output: $('outputBox').textContent }))) } catch (e) { note.textContent = e.message }
    if (p === current) { $('hintBtn').disabled = false; $('hintBtn').textContent = 'Another hint' }
    note.scrollIntoView({ block: 'nearest' })
}
guard().then(async () => {
    const r = await call('problems')
    list = r.list; solved = new Set(r.solved)
    editor = await makeEditor($('codeEditor'), '', 'python')
    editor.onDidChangeModelContent(() => { if (current) drafts[key()] = editor.getValue() })
    open(list.find(p => p.id === new URLSearchParams(location.search).get('id')) || list.find(p => !solved.has(p.id)) || list[0])
    document.body.dataset.ready = '1'
})

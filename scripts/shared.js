// Helpers used by every screen
const $ = id => document.getElementById(id)
async function call(name, arg) {
    const r = await window.arena.call(name, arg)
    if (r.error) throw new Error(r.error)
    return r.value
}
const go = page => { window.location.href = page + '.html' }
function el(tag, props = {}, ...children) {
    const e = Object.assign(document.createElement(tag), props)
    e.append(...children)
    return e
}
function say(text, kind = '') {
    $('feedback').textContent = text
    $('feedback').className = 'feedback ' + kind
}
// Sends people to the right screen if they are not logged in or have not passed the GateKeeper.
async function guard(needUnlocked = true) {
    const s = await call('session')
    if (!s.user) { go('auth'); return new Promise(() => {}) }
    if (needUnlocked && !s.unlocked) { go('gatekeeper'); return new Promise(() => {}) }
    drawRail(s.user)
    return s.user
}
const RANKS = [['Bronze', 0], ['Silver', 1500], ['Gold', 2000], ['Diamond', 2500], ['Grandmaster', 3000]]
const rankOf = elo => RANKS.findLastIndex(r => elo >= r[1])
function drawRail(user) {
    if (!$('rail')) return
    const here = location.pathname.split('/').pop()
    const link = ([page, name, picture]) => { const a = el('a', { href: page }, svg(picture), name); if (page === here) a.setAttribute('aria-current', 'page'); return a }
    $('rail').replaceChildren(el('div', { className: 'brand' }, el('i', { className: 'mark' }), 'CodeArena'),
        ...[['home_page.html', 'Home', 'home'], ['practice.html', 'Practice', 'practice'], ['pvp_lobby.html', 'Battle', 'battle'], ['settings.html', 'Settings', 'settings']].map(link),
        el('div', { className: 'who' }, el('span', { className: 'face', textContent: [...user.username][0].toUpperCase() }), el('div', {}, el('b', { textContent: user.username, title: user.username }), `${RANKS[rankOf(user.elo)][0]}, ${user.elo}`)))
}
const PICTURES = {
    home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', practice: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14', battle: 'M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
    done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.7 2.7L16 9.5', todo: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', folder: 'M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', streak: 'M12 3c1 4 5 5.5 5 10.5A5 5 0 0 1 7 14c0-2 1-3.2 2-4 .3 1.4 1 2 1.700 2.200C10.500 9 10.500 6 12 3z'
}
function svg(name) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path')
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PICTURES[name]); s.append(p)
    return s
}
// Shows AI replies: `code` and **bold** are styled, everything else stays plain text.
function rich(text) {
    const box = el('div', { className: 'rich' })
    for (const part of String(text).replace(/```\w*\n?/g, '').split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
        if (/^`.+`$/.test(part)) box.append(el('code', { textContent: part.slice(1, -1) }))
        else if (/^\*\*.+\*\*$/.test(part)) box.append(el('b', { textContent: part.slice(2, -2) }))
        else box.append(part)
    }
    return box
}
async function showReview(box, details) {
    box.replaceChildren(el('p', { className: 'dim', textContent: 'Reading your code...' }))
    try {
        const r = await call('review', details), part = (head, body) => { const d = rich(body); d.prepend(el('b', { className: 'head', textContent: head })); return d }
        box.replaceChildren(part('What works', r.strength), part('What to try next', r.improvement), part('Speed and memory', `Time ${r.time}, memory ${r.memory}`))
    } catch (e) { box.replaceChildren(el('p', { className: 'dim', textContent: e.message })) }
}
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// A small pop-up form. onOk may throw to show an error and stay open.
function popup({ title, text, fields = [], ok = 'OK', onOk }) {
    const before = document.activeElement
    const inputs = fields.map(f => f.options
        ? el('select', {}, ...f.options.map(([value, label]) => el('option', { value, textContent: label })))
        : el('input', { type: f.type || 'text', placeholder: f.placeholder || '' }))
    const error = el('div', { className: 'bad' })
    const okBtn = el('button', { className: 'btn solid', textContent: ok })
    const cancel = el('button', { className: 'btn', textContent: 'Cancel' })
    const box = el('div', { className: 'modal' }, el('h2', { textContent: title }), ...(text ? [el('p', { textContent: text })] : []), ...inputs, error,
        el('div', { className: 'modal-buttons' }, cancel, okBtn))
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true')
    const overlay = el('div', { className: 'modal-overlay' }, box)
    const close = () => { overlay.remove(); before?.focus() }
    const submit = async () => {
        okBtn.disabled = true
        try { await onOk(...inputs.map(i => i.value)); close() } catch (e) { error.textContent = e.message }
        okBtn.disabled = false
    }
    okBtn.onclick = submit; cancel.onclick = close
    overlay.onkeydown = e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') submit() }
    document.body.append(overlay); (inputs[0] || okBtn).focus()
}

async function makeEditor(node, value, language, options = {}) {
    await document.fonts.load('14px JetBrains')
    require.config({ paths: { vs: new URL('../node_modules/monaco-editor/min/vs', location.href).href } })
    await new Promise(done => require(['vs/editor/editor.main'], done))
    const color = (token, foreground, fontStyle = '') => ({ token, foreground, fontStyle })
    const dark = matchMedia('(prefers-color-scheme: dark)')
    dark.onchange = () => { if (!document.body.classList.contains('ide-page')) monaco.editor.setTheme(dark.matches ? 'mat' : 'chalk') }
    monaco.editor.defineTheme('mat', {
        base: 'vs-dark', inherit: true,
        rules: [color('', 'E3EFEC'), color('comment', '86A8A3'), color('keyword', 'FFB31F'), color('string', '9BE3BE'), color('number', 'FF9CC0'), color('type', '8FD3E8'), color('delimiter', 'BCD3CF')],
        colors: { 'editor.background': '#101E1D', 'editor.foreground': '#E3EFEC', 'editorLineNumber.foreground': '#5F7D79', 'editorLineNumber.activeForeground': '#FFB31F', 'editor.lineHighlightBackground': '#172A28', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': '#285450', 'editorCursor.foreground': '#FFB31F', 'editorWidget.background': '#1A2C2A', 'editorSuggestWidget.background': '#1A2C2A' }
    })
    monaco.editor.defineTheme('chalk', {
        base: 'vs', inherit: true,
        rules: [color('', '0A3533'), color('comment', '5C7A77', 'italic'), color('keyword', 'B01D53', 'bold'), color('string', '0F7A4C'), color('number', '9A5B00'), color('type', '1B5E9B'), color('delimiter', '3E5F5C')],
        colors: { 'editor.background': '#FFFFFF', 'editor.foreground': '#0A3533', 'editorLineNumber.foreground': '#7F9A97', 'editorLineNumber.activeForeground': '#B01D53', 'editor.lineHighlightBackground': '#F1F6F4', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': '#FFE3A8', 'editorCursor.foreground': '#D42A68', 'editorWidget.background': '#F4F7F6' }
    })
    monaco.editor.defineTheme('ferrari-night', {
        base: 'vs-dark', inherit: true,
        rules: [color('', 'DBE2F0'), color('comment', '7886A3', 'italic'), color('keyword', 'FF6B72'), color('string', '8FD992'), color('string.escape', 'A8E0F7'), color('number', 'F28B3C'), color('type', 'F7CB2D'), color('identifier.function', '86ADFF'), color('tag', 'FF6B72'), color('attribute.name', 'F7CB2D'), color('attribute.value', '8FD992'), color('delimiter', 'A9B3C8'), color('metatag', 'DD9BEA')],
        colors: {
            'editor.background': '#0C0F18', 'editor.foreground': '#DBE2F0', 'editorCursor.foreground': '#F7CB2D', 'editorLineNumber.foreground': '#5D6780', 'editorLineNumber.activeForeground': '#F5F8FF',
            'editor.lineHighlightBackground': '#141927', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': '#2B3550', 'editor.inactiveSelectionBackground': '#2B355099', 'editor.wordHighlightBackground': '#2B355099', 'editor.findMatchBackground': '#F7CB2D66', 'editor.findMatchHighlightBackground': '#F7CB2D33',
            'editorIndentGuide.background1': '#1A2030', 'editorIndentGuide.activeBackground1': '#5D6780', 'editorBracketMatch.background': '#2B3550', 'editorBracketMatch.border': '#5D6780',
            'editorBracketHighlight.foreground1': '#F7CB2D', 'editorBracketHighlight.foreground2': '#C77AD8', 'editorBracketHighlight.foreground3': '#7FC8E8',
            'editorWidget.background': '#121623', 'editorWidget.border': '#2B3550', 'editorSuggestWidget.background': '#121623', 'editorSuggestWidget.selectedBackground': '#2B3550', 'editorSuggestWidget.highlightForeground': '#FF6B72', 'editorHoverWidget.background': '#121623', 'editorStickyScroll.background': '#0C0F18', 'editorStickyScrollHover.background': '#141927',
            'menu.background': '#121623', 'menu.foreground': '#DBE2F0', 'menu.selectionBackground': '#2B3550', 'input.background': '#090B12', 'input.border': '#2B3550', 'focusBorder': '#E5323B', 'list.hoverBackground': '#1A2030', 'widget.shadow': '#00000080',
            'editorError.foreground': '#FF6B72', 'editorWarning.foreground': '#F7CB2D', 'minimap.background': '#0C0F18', 'scrollbarSlider.background': '#5D678044', 'scrollbarSlider.hoverBackground': '#5D678077', 'scrollbarSlider.activeBackground': '#5D6780AA'
        }
    })
    return monaco.editor.create(node, { value, language, theme: dark.matches ? 'mat' : 'chalk', automaticLayout: true, fontFamily: 'JetBrains', fontSize: 15, lineHeight: 24, padding: { top: 14 }, minimap: { enabled: false }, scrollBeyondLastLine: false, overviewRulerLanes: 0, tabSize: 4, ...options })
}

function showReport(box, r) {
    box.replaceChildren()
    const line = (text, className = '') => box.append(el('div', { textContent: text, className }))
    if (r.timedOut) line('Your code took too long. Check for a loop that never ends.', 'bad')
    if (r.stderr) line(r.stderr, 'bad')
    if (r.results.some(t => t.ran)) {
        line(`${r.passed} of ${r.total} ${r.total === 1 ? 'test' : 'tests'} passed`, r.passed === r.total ? 'ok' : 'bad')
        const f = r.results.find(t => !t.pass && t.ran)
        const short = v => { const s = JSON.stringify(v) ?? 'nothing'; return s.length > 300 ? s.slice(0, 300) + '... (cut short)' : s }
        if (f) line(`Input: ${f.args.map(short).join(', ')}\nExpected: ${short(f.expected)}\n${f.error ? 'Error: ' + f.error : 'Your answer: ' + short(f.got)}`)
    }
    if (r.stdout) line('Printed:\n' + r.stdout, 'dim')
}

// Questions that contain code get a code font so indentation lines up.
function showQuestion(text) {
    $('questionText').textContent = text
    $('questionText').classList.toggle('code', text.includes('\n'))
}

// A recovery code is shown once, so this pop-up has a single button and does not close by accident.
function showRecovery(code, next) {
    const done = el('button', { className: 'btn solid', textContent: 'I have saved it' })
    const box = el('div', { className: 'modal' }, el('h2', { textContent: 'Save your recovery code' }),
        el('p', { textContent: 'It is the only way back in if you forget your password. Write it down or keep it somewhere safe. It will not be shown again.' }),
        el('p', { className: 'recovery', textContent: code }), el('div', { className: 'modal-buttons' }, done))
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true')
    const overlay = el('div', { className: 'modal-overlay' }, box)
    done.onclick = () => { overlay.remove(); next?.() }
    document.body.append(overlay); done.focus()
}

// Anything unexpected is shown to the player instead of failing silently.
if (!document.body.classList.contains('ide-page')) window.addEventListener('unhandledrejection', e => { if ($('feedback') && e.reason?.message) say(e.reason.message, 'error') })

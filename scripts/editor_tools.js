// The editor's tools: settings, split view, live checks, outline, search and replace, changes (Git) and the debugger.

// --- Settings ------------------------------------------------------------
const THEMES = { court: 'mat', night: 'ferrari-night', chalk: 'chalk' }
const prefs = { theme: 'auto', layout: 'side', fontSize: 15, tabSize: 4, wrap: false, minimap: false, autosave: true, tidy: true, relative: false }
const systemDark = matchMedia('(prefers-color-scheme: dark)')
const themeName = () => THEMES[prefs.theme] ? prefs.theme : systemDark.matches ? 'court' : 'chalk'
systemDark.onchange = () => applyPrefs()
const editorOptions = () => ({
    theme: THEMES[themeName()], fontSize: prefs.fontSize, lineHeight: Math.round(prefs.fontSize * 1.6), padding: { top: 12 }, minimap: { enabled: prefs.minimap }, wordWrap: prefs.wrap ? 'on' : 'off', lineNumbers: prefs.relative ? 'relative' : 'on',
    model: null, glyphMargin: true, overviewRulerLanes: 3, scrollBeyondLastLine: true, fontLigatures: true, stickyScroll: { enabled: true }, bracketPairColorization: { enabled: true }, guides: { bracketPairs: 'active', indentation: true }, smoothScrolling: true, fixedOverflowWidgets: true, renderWhitespace: 'selection', wordBasedSuggestions: 'allDocuments', linkedEditing: true, formatOnPaste: true, snippetSuggestions: 'top'
})
function applyPrefs() {
    document.body.dataset.theme = themeName()
    document.body.dataset.layout = prefs.layout
    const { model, theme, ...rest } = editorOptions()
    monaco.editor.setTheme(theme)
    for (const v of views) v.ed.updateOptions(rest)
    for (const t of tabs.values()) t.model.updateOptions({ tabSize: prefs.tabSize })
}
function setPref(name, value) { prefs[name] = value; applyPrefs(); attempt(call)('saveEditorPrefs', prefs) }
function openSettings() {
    if (document.querySelector('.modal')) return
    const pick = (name, label, options) => {
        const s = el('select', { onchange: () => setPref(name, typeof prefs[name] === 'number' ? Number(s.value) : s.value) }, ...options.map(([value, text]) => el('option', { value, textContent: text })))
        s.value = prefs[name]
        return el('label', {}, label, s)
    }
    const tick = (name, label) => { const c = el('input', { type: 'checkbox', checked: prefs[name], onchange: () => setPref(name, c.checked) }); return el('label', { className: 'check' }, c, label) }
    const done = el('button', { className: 'btn solid', textContent: 'Done' })
    const box = el('div', { className: 'modal fields' }, el('h2', { textContent: 'Editor settings' }),
        pick('theme', 'Colours', [['auto', 'Match the app'], ['court', 'Court (dark)'], ['chalk', 'Chalk (light)'], ['night', 'Ferrari Night']]), pick('layout', 'Results', [['side', 'Beside the code'], ['below', 'Below the code']]),
        pick('fontSize', 'Text size', [12, 13, 14, 15, 16, 18, 20, 24].map(n => [n, n])), pick('tabSize', 'Spaces for each tab', [2, 4, 8].map(n => [n, n])),
        tick('autosave', 'Save while I type'), tick('tidy', 'Tidy the file when I press Ctrl+S'), tick('wrap', 'Wrap long lines'), tick('minimap', 'Show the overview map'), tick('relative', 'Number lines by distance from the cursor'),
        el('div', { className: 'modal-buttons' }, done))
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true')
    const overlay = el('div', { className: 'modal-overlay' }, box), close = () => { overlay.remove(); editor.focus() }
    done.onclick = close; overlay.onkeydown = e => { if (e.key === 'Escape') close() }
    document.body.append(overlay); box.querySelector('select').focus()
}
const focusMode = () => document.body.classList.toggle('focus')

// Removes spaces at line ends and formats the languages Monaco knows, but only on a deliberate save.
async function saveTidy() {
    const t = tabs.get(current)
    if (!t) return
    if (prefs.tidy) {
        if (['javascript', 'json', 'css', 'html'].includes(t.model.getLanguageId())) await editor.getAction('editor.action.formatDocument')?.run()
        const edits = t.model.getLanguageId() === 'markdown' ? [] : t.model.getLinesContent().flatMap((l, i) => { const end = l.trimEnd().length; return end < l.length ? [{ range: new monaco.Range(i + 1, end + 1, i + 1, l.length + 1), text: '' }] : [] })
        if (edits.length) t.model.pushEditOperations([], edits, () => null)
    }
    await save()
}

// --- Split view ----------------------------------------------------------
const views = [{ ed: null, name: null }]
let active = 0
// Makes one of the two code areas the one that files open in.
function activate(v) {
    const i = views.indexOf(v)
    if (i < 0 || i === active) return
    if (tabs.has(current)) tabs.get(current).view = editor.saveViewState()
    active = i; editor = v.ed; current = v.name
    $('tabName').textContent = current || ''; $('statusLang').textContent = current ? langOf(current)[1] : ''
    showCursor(); drawTabs(); drawTree(); drawOutline()
}
function attach(v) {
    v.ed.onDidChangeCursorSelection(() => { if (v.ed === editor) { showCursor(); markOutline() } })
    v.ed.onDidFocusEditorWidget(() => activate(v))
    v.ed.onMouseDown(e => { if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) toggleBreak(v.name, e.target.position.lineNumber) })
}
function split() {
    if (views.length > 1) return closeSplit()
    if (!current) return
    const v = { ed: monaco.editor.create($('codeEditor2'), { ...editorOptions(), automaticLayout: true, fontFamily: 'JetBrains' }), name: current }
    $('codeEditor2').classList.remove('hidden')
    v.ed.setModel(tabs.get(current).model); views.push(v); attach(v); activate(v); v.ed.focus()
}
function closeSplit() {
    if (views.length < 2) return
    const v = views.pop()
    active = 0; editor = views[0].ed; current = views[0].name
    v.ed.dispose(); $('codeEditor2').classList.add('hidden')
    if (tabs.has(current)) { $('tabName').textContent = current; $('statusLang').textContent = langOf(current)[1] }
    drawTabs(); drawTree(); drawOutline(); editor.focus()
}

// --- Checks while typing -------------------------------------------------
const checks = new Map()
function checkSoon(name) {
    clearTimeout(checks.get(name))
    if (/\.(py|cpp|cc)$/i.test(name)) checks.set(name, setTimeout(() => check(name), 600))
}
async function check(name) {
    const t = tabs.get(name)
    if (!t) return
    const version = t.model.getVersionId(), found = await call('checkFile', { id, name, text: t.model.getValue() }).catch(() => [])
    if (t.model.isDisposed() || t.model.getVersionId() !== version) return
    monaco.editor.setModelMarkers(t.model, 'check', found.map(f => {
        const line = clamp(f.line, 1, t.model.getLineCount())
        return { startLineNumber: line, startColumn: Math.max(1, f.column), endLineNumber: line, endColumn: Math.max(f.column + 1, t.model.getLineMaxColumn(line)), message: f.message, severity: f.warning ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error }
    }))
}

// --- Outline and definitions ---------------------------------------------
function findSymbols(text, lang) {
    const rules = {
        python: [/^(\s*)(?:async\s+)?(?:def|class)\s+(\w+)/], javascript: [/^(\s*)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/, /^(\s*)(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[\w$]+\s*=>)/, /^(\s+)(?:static\s+|async\s+|get\s+|set\s+)*(?!if\b|for\b|while\b|switch\b|catch\b|function\b|return\b)([\w$]+)\s*\([^)]*\)\s*\{/],
        cpp: [/^(\s*)(?:class|struct|enum(?:\s+class)?|namespace)\s+(\w+)/, /^(\s*)(?!return\b|else\b|new\b)[\w:<>,&*~]+(?:\s+[\w:<>,&*~]+)*[\s&*]+([\w:~]+)\s*\([^;]*\)\s*(?:const\s*)?(?:\{|$)/], markdown: [/^(#{1,6})\s+(.+)/]
    }[lang] || []
    return text.split('\n').flatMap((l, i) => { if (l.length > 1000) return []; const m = rules.map(r => l.match(r)).find(Boolean); return m ? [{ name: m[2], line: i + 1, depth: lang === 'markdown' ? m[1].length - 1 : Math.floor(m[1].replace(/\t/g, '    ').length / prefs.tabSize) }] : [] })
}
const symbolsOf = name => tabs.has(name) ? findSymbols(tabs.get(name).model.getValue(), langOf(name)[0]) : []
let outlineTimer
function drawOutline() {
    clearTimeout(outlineTimer)
    outlineTimer = setTimeout(() => {
        const all = symbolsOf(current)
        $('outlineList').replaceChildren(...(all.length ? all.map(x => { const b = el('button', { className: 'file', onclick: () => openFile(current, x.line) }, el('span', { textContent: x.name })); b.dataset.line = x.line; b.style.setProperty('--depth', x.depth); return b })
            : [el('p', { className: 'dim', textContent: current ? 'Functions and classes in this file will be listed here.' : 'Open a file to see its functions and classes.' })]))
        markOutline()
    }, 120)
}
function markOutline() {
    const line = editor.getPosition()?.lineNumber || 0, rows = [...$('outlineList').querySelectorAll('.file')], at = rows.findLast(r => r.dataset.line <= line)
    rows.forEach(r => r.classList.toggle('active', r === at))
}
const goDefinition = attempt(async () => {
    const word = current && editor.getModel()?.getWordAtPosition(editor.getPosition())?.word
    if (!word) return
    if (langOf(current)[0] === 'javascript' && symbolsOf(current).every(x => x.name !== word)) { editor.focus(); editor.trigger('menu', 'editor.action.revealDefinition'); return }
    for (const name of [current, ...tabs.keys()]) { const x = symbolsOf(name).find(x => x.name.split('::').pop() === word); if (x) return openFile(name, x.line) }
    const kind = { python: 'def|class', javascript: 'function|class|const|let|var', cpp: 'class|struct|void|int|bool|auto|string|double' }[langOf(current)[0]]
    const hit = kind && (await call('searchFiles', { id, text: `\\b(${kind})\\s+${word}\\b`, regex: true, matchCase: true }))[0]
    if (hit) return openFile(hit.name, hit.line)
    const first = editor.getModel().findMatches(`\\b${word}\\s*=[^=]`, false, true, true, null, false)[0]
    first ? openFile(current, first.range.startLineNumber) : toast(`No definition of ${word} was found in this project.`)
})
// JavaScript knows which names belong together. For other languages, change every match in this file.
const renameSymbol = () => { editor.focus(); editor.trigger('menu', current && langOf(current)[0] === 'javascript' ? 'editor.action.rename' : 'editor.action.changeAll') }

// --- Suggestions ---------------------------------------------------------
const SNIPPETS = {
    python: [['for', 'for ${1:item} in ${2:items}:\n    $0', 'loop over items'], ['forr', 'for ${1:i} in range(${2:10}):\n    $0', 'loop over numbers'], ['while', 'while ${1:True}:\n    $0', 'loop while true'], ['if', 'if ${1:condition}:\n    $0', 'condition'], ['ife', 'if ${1:condition}:\n    $2\nelse:\n    $0', 'condition with else'], ['def', 'def ${1:name}($2):\n    $0', 'function'], ['class', 'class ${1:Name}:\n    def __init__(self$2):\n        $0', 'class'], ['try', 'try:\n    $1\nexcept ${2:Exception} as e:\n    $0', 'catch errors'], ['main', 'if __name__ == "__main__":\n    $0', 'run only as a program'], ['open', 'with open("${1:file.txt}") as f:\n    $0', 'read a file'], ['read', 'n = int(input())', 'read a number'], ['readlist', 'nums = list(map(int, input().split()))', 'read a list of numbers']],
    javascript: [['for', 'for (const ${1:item} of ${2:items}) {\n    $0\n}', 'loop over items'], ['fori', 'for (let ${1:i} = 0; $1 < ${2:n}; $1++) {\n    $0\n}', 'loop over numbers'], ['if', 'if (${1:condition}) {\n    $0\n}', 'condition'], ['fn', 'function ${1:name}($2) {\n    $0\n}', 'function'], ['class', 'class ${1:Name} {\n    constructor($2) {\n        $0\n    }\n}', 'class'], ['try', 'try {\n    $1\n} catch (e) {\n    $0\n}', 'catch errors'], ['log', 'console.log($0)', 'print'], ['lines', "const lines = require('fs').readFileSync(0, 'utf8').split('\\n')\n$0", 'read the input']],
    cpp: [['main', '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    $0\n}', 'program'], ['for', 'for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n    $0\n}', 'loop over numbers'], ['fore', 'for (auto& ${1:x} : ${2:items}) {\n    $0\n}', 'loop over items'], ['if', 'if (${1:condition}) {\n    $0\n}', 'condition'], ['vec', 'vector<${1:int}> ${2:v}($3);$0', 'list'], ['cout', 'cout << $1 << "\\n";$0', 'print'], ['cin', 'cin >> $1;$0', 'read'], ['struct', 'struct ${1:Name} {\n    $0\n};', 'struct']]
}
const PYTHON_WORDS = 'abs all any bin bool break bytes chr continue dict dir enumerate except False filter finally float format frozenset from getattr global hasattr hash help hex id import in input int is isinstance lambda len list map max min next None nonlocal not object oct open or ord pass pow print raise range repr return reversed round set setattr slice sorted str sum super tuple type True with yield zip append extend insert remove pop sort reverse index count split join strip replace startswith endswith upper lower find keys values items get update'.split(' ')
function setUpLanguages() {
    for (const lang in SNIPPETS) monaco.languages.registerCompletionItemProvider(lang, {
        provideCompletionItems(model, position) {
            const w = model.getWordUntilPosition(position), range = new monaco.Range(position.lineNumber, w.startColumn, position.lineNumber, w.endColumn), K = monaco.languages.CompletionItemKind
            const after = model.getLineContent(position.lineNumber)[w.startColumn - 2] === '.'
            return { suggestions: [
                ...(after ? [] : SNIPPETS[lang].map(([label, insertText, detail]) => ({ label, insertText, detail, range, kind: K.Snippet, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet }))),
                ...(lang === 'python' ? PYTHON_WORDS.map(label => ({ label, insertText: label, range, kind: K.Function })) : [])
            ] }
        }
    })
    monaco.languages.typescript?.javascriptDefaults.setCompilerOptions({ target: monaco.languages.typescript.ScriptTarget.ESNext, allowNonTsExtensions: true, allowJs: true, checkJs: false })
}

// --- Search and replace in every file ------------------------------------
const searchHow = () => ({ id, text: $('searchInput').value, regex: $('optRegex').checked, matchCase: $('optCase').checked, word: $('optWord').checked })
const search = attempt(async () => {
    const how = searchHow()
    if (!how.text) { $('searchNote').textContent = ''; return $('searchResults').replaceChildren() }
    await saveAll()
    const hits = await call('searchFiles', how), names = new Set(hits.map(h => h.name))
    $('searchNote').textContent = hits.length ? `${hits.length === 300 ? 'First 300' : hits.length} matching ${hits.length === 1 ? 'line' : 'lines'} in ${names.size} ${names.size === 1 ? 'file' : 'files'}` : 'Nothing found.'
    $('searchResults').replaceChildren(...hits.map(h => el('button', { className: 'search-hit', onclick: () => openFile(h.name, h.line, h.column) }, el('b', { textContent: `${h.name}:${h.line}` }), h.text)))
})
$('searchInput').onkeydown = e => { if (e.key === 'Enter') search() }
for (const o of ['optCase', 'optWord', 'optRegex']) $(o).onchange = search
$('replaceBtn').onclick = () => {
    const how = searchHow(), to = $('replaceInput').value
    if (!how.text) return $('searchInput').focus()
    popup({
        title: 'Replace in every file?', text: `Every "${how.text}" in this project becomes "${to}". This changes the files right away and Undo will not bring them back.`, ok: 'Replace all',
        onOk: async () => { await saveAll(); const r = await call('replaceFiles', { ...how, with: to }); await refresh(); await search(); $('searchNote').textContent = `Replaced ${r.changes} in ${r.files} ${r.files === 1 ? 'file' : 'files'}.` }
    })
}

// --- Changes (Git) -------------------------------------------------------
let gitNow = { repo: false }, gitBusy = false
const git = (action, more = {}) => call('git', { id, action, ...more })
const gitDo = (action, more) => attempt(async () => { if (gitBusy) return; gitBusy = true; try { await saveAll(); await git(action, more); closeCompare() } finally { gitBusy = false } await refresh() })()
async function drawGit() {
    let g; try { g = await git('status') } catch (e) { g = { repo: false, error: e.message } }
    gitNow = g
    const n = g.repo ? new Set([...g.staged, ...g.changed].map(f => f.name)).size : 0
    $('gitCount').textContent = n; $('gitCount').classList.toggle('hidden', !n)
    $('statusBranch').classList.toggle('hidden', !g.repo); $('statusBranch').textContent = g.repo ? 'Branch ' + g.branch : ''
    if (!g.repo) return $('gitPanel').replaceChildren(el('p', { textContent: g.error || 'Git keeps a history of your work, so you can see what changed and go back.' }), ...(g.error ? [] : [el('button', { className: 'btn', textContent: 'Start keeping history', onclick: () => gitDo('init') })]))
    const old = $('commitMessage'), typedText = old?.value || '', focused = old && document.activeElement === old
    const message = el('textarea', { id: 'commitMessage', rows: 2, placeholder: 'What did you change?', value: typedText }); message.setAttribute('aria-label', 'Commit message')
    const row = (f, staged) => el('div', { className: 'change' },
        el('button', { className: 'file', title: 'Compare ' + f.name, onclick: () => compare(f, staged) }, el('span', { textContent: f.name }), el('small', { textContent: f.state })),
        ...(!staged && ['changed', 'deleted'].includes(f.state) ? [el('button', { className: 'x', title: 'Throw this change away', textContent: 'Undo', onclick: () => discard(f.name) })] : []),
        el('button', { className: 'x', title: staged ? 'Leave out of the next commit' : 'Include in the next commit', textContent: staged ? 'Leave out' : 'Include', onclick: () => gitDo(staged ? 'unstage' : 'stage', { name: f.name }) }))
    const commit = attempt(async () => {
        if (!message.value.trim()) throw new Error('Write a short message about what you changed.')
        await saveAll()
        if (!gitNow.staged.length) await git('stage') // nothing chosen means everything
        await git('commit', { message: message.value }); message.value = ''; await refresh()
    })
    const group = (title, list, staged, all) => list.length ? [el('header', {}, el('h2', { textContent: title }), el('button', { className: 'x', textContent: all, onclick: () => gitDo(staged ? 'unstage' : 'stage') })), ...list.map(f => row(f, staged))] : []
    $('gitPanel').replaceChildren(message, el('button', { className: 'btn', id: 'commitBtn', textContent: g.staged.length ? 'Commit included files' : 'Commit everything', disabled: !n, onclick: commit }),
        el('div', { className: 'scroll' }, ...group('Included', g.staged, true, 'Leave all out'), ...group('Changed', g.changed, false, 'Include all'), ...(n ? [] : [el('p', { className: 'dim', textContent: 'Nothing has changed since your last commit.' })]),
            ...(g.log.length ? [el('header', {}, el('h2', { textContent: 'History' })), ...g.log.map(c => el('div', { className: 'commit', title: c.hash }, el('b', { textContent: c.subject }), el('small', { textContent: `${c.author}, ${c.when}` })))] : [])))
    if (focused) message.focus()
}
const discard = name => popup({ title: 'Throw this change away?', text: `${name} goes back to how it was. The change cannot be recovered.`, ok: 'Throw away', onOk: async () => { clearTimeout(tabs.get(name)?.timer); const t = tabs.get(name); if (t) t.saved = t.model.getAlternativeVersionId(); await git('discard', { name }); closeCompare(); await refresh() } })
$('statusBranch').onclick = () => popup({
    title: 'Switch branch', text: 'Pick a branch, or type a name to start a new one from here.', ok: 'Switch', fields: [{ options: gitNow.branches.length ? gitNow.branches.map(b => [b, b]) : [[gitNow.branch, gitNow.branch]] }, { placeholder: 'New branch name (optional)' }],
    onOk: async (branch, fresh) => { await saveAll(); await git('switch', fresh.trim() ? { branch: fresh, create: true } : { branch }); await refresh() }
})
let differ = null
const compare = attempt(async (f, staged) => {
    await saveAll()
    const before = f.state === 'new' && !staged ? '' : await git('before', { name: f.name, staged })
    const after = f.state === 'deleted' ? '' : staged ? await git('staged', { name: f.name }) : await call('readFile', { id, name: f.name })
    closeCompare()
    const lang = langOf(f.name)[0]
    $('compareName').textContent = f.name; $('compare').classList.remove('hidden')
    const { model, ...rest } = editorOptions()
    differ = monaco.editor.createDiffEditor($('compareEditor'), { ...rest, readOnly: true, automaticLayout: true, fontFamily: 'JetBrains', minimap: { enabled: false }, useInlineViewWhenSpaceIsLimited: true })
    differ.setModel({ original: monaco.editor.createModel(before, lang), modified: monaco.editor.createModel(after, lang) })
})
function closeCompare() {
    if (!differ) return
    const m = differ.getModel(); differ.dispose(); m?.original.dispose(); m?.modified.dispose(); differ = null
    $('compare').classList.add('hidden')
}
$('compareClose').onclick = closeCompare

// --- Debugger ------------------------------------------------------------
let debugging = false, paused = null, pauseMark = null
const breakLines = t => t.breaks.map(b => t.model.getDecorationRange(b)?.startLineNumber).filter(Boolean)
const allBreaks = () => Object.fromEntries([...tabs].map(([n, t]) => [n, [...new Set(breakLines(t))]]).filter(([, l]) => l.length))
function toggleBreak(name = current, line = editor.getPosition()?.lineNumber) {
    const t = tabs.get(name)
    if (!t || !/\.(py|js)$/.test(name)) return
    const old = t.breaks.filter(b => t.model.getDecorationRange(b)?.startLineNumber === line), keep = t.breaks.filter(b => !old.includes(b))
    if (old.length) { t.model.deltaDecorations(old, []); t.breaks = keep }
    else t.breaks = [...keep, ...t.model.deltaDecorations([], [{ range: new monaco.Range(line, 1, line, 1), options: { glyphMarginClassName: 'breakpoint', glyphMarginHoverMessage: { value: 'Breakpoint' }, stickiness: 1 } }])]
    if (debugging) call('debugDo', { cmd: 'breaks', breaks: allBreaks() })
    drawDebug()
}
function drawPause() {
    if (pauseMark && !pauseMark.model.isDisposed()) pauseMark.model.deltaDecorations(pauseMark.ids, [])
    pauseMark = null
    const model = paused && tabs.get(paused.file)?.model
    if (model && paused.line <= model.getLineCount()) pauseMark = { model, ids: model.deltaDecorations([], [{ range: new monaco.Range(paused.line, 1, paused.line, 1), options: { isWholeLine: true, className: 'paused-line', glyphMarginClassName: 'paused-here' } }]) }
}
function drawDebug() {
    $('dbgGo').textContent = !debugging ? 'Start' : 'Continue'
    $('dbgGo').disabled = debugging && !paused; $('dbgStop').disabled = !debugging
    for (const b of ['dbgOver', 'dbgInto', 'dbgOut']) $(b).disabled = !paused
    const n = Object.values(allBreaks()).flat().length
    $('dbgState').textContent = paused ? `Paused at line ${paused.line} of ${paused.file}, in ${paused.stack[0].name}.` : debugging ? 'Running...' : `Step through a Python or JavaScript file one line at a time. Click left of a line number, or press F9, to choose where to pause. ${n ? `${n} ${n === 1 ? 'breakpoint' : 'breakpoints'} set.` : 'With none set, it pauses on the first line.'}`
    $('dbgAsk').classList.toggle('hidden', !paused)
    $('dbgVars').replaceChildren(...(paused ? [el('h2', { textContent: 'Values' }), ...(paused.vars.length ? paused.vars.map(v => { const d = el('div', { className: 'value' }, el('b', { textContent: v.name }), el('span', { textContent: v.value })); d.classList.toggle('fresh', paused.old?.[v.name] !== undefined && paused.old[v.name] !== v.value); return d }) : [el('p', { className: 'dim', textContent: 'Nothing here yet.' })])] : []))
    $('dbgStack').replaceChildren(...(paused && paused.stack.length > 1 ? [el('h2', { textContent: 'How it got here' }), ...paused.stack.map(f => el('button', { className: 'trouble', onclick: () => openFile(f.file, f.line) }, el('span', { textContent: f.name }), el('span', { className: 'dim', textContent: `${f.file}, line ${f.line}` })))] : []))
}
const debugGo = attempt(async () => {
    if (debugging) return paused && debugDo('continue')
    if (!current) return
    if (!/\.(py|js)$/.test(current)) throw new Error('Only Python and JavaScript files can be debugged.')
    await saveAll()
    $('dbgOut_').replaceChildren(); $('dbgAnswers').replaceChildren(); showTab('debug')
    debugging = true; paused = null; drawDebug()
    try { await call('debugStart', { id, name: current, breaks: allBreaks(), input: $('inputContent').value }) } catch (e) { debugging = false; drawDebug(); throw e }
})
function debugDo(cmd) {
    if (!paused) return
    lastValues = Object.fromEntries(paused.vars.map(v => [v.name, v.value]))
    paused = null; drawPause(); drawDebug(); call('debugDo', { cmd })
}
let lastValues = null
window.arena.onDebug(async e => {
    if (e.type === 'out') { $('dbgOut_').append(el('span', { className: e.bad ? 'bad' : '', textContent: e.text })); $('debugContent').scrollTop = $('debugContent').scrollHeight }
    if (e.type === 'value') { $('dbgAnswers').append(el('div', { textContent: e.text })); while ($('dbgAnswers').children.length > 20) $('dbgAnswers').firstChild.remove() }
    if (e.type === 'stop') { paused = { ...e, old: lastValues }; await openFile(e.file, e.line); drawPause(); drawDebug() }
    if (e.type === 'end') { debugging = false; paused = null; lastValues = null; drawPause(); drawDebug(); $('dbgOut_').append(el('span', { className: 'dim', textContent: e.code === 0 ? 'Finished.\n' : e.code === null ? 'Stopped.\n' : 'Stopped with an error.\n' })) }
})
$('dbgGo').onclick = debugGo; $('dbgStop').onclick = () => call('debugStop')
$('dbgOver').onclick = () => debugDo('over'); $('dbgInto').onclick = () => debugDo('into'); $('dbgOut').onclick = () => debugDo('out')
$('dbgInput').onkeydown = e => { const text = e.target.value.trim(); if (e.key === 'Enter' && text && paused) { $('dbgAnswers').append(el('div', { className: 'dim', textContent: text })); call('debugDo', { cmd: 'eval', text }); e.target.value = '' } }

startEditor()

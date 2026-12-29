const id = Number(new URLSearchParams(location.search).get('id'))
const LANGS = { py: ['python', 'Python', 'PY'], js: ['javascript', 'JavaScript', 'JS'], cpp: ['cpp', 'C++', 'C+'], cc: ['cpp', 'C++', 'C+'], h: ['cpp', 'C++', 'C+'], hpp: ['cpp', 'C++', 'C+'], html: ['html', 'HTML', '<>'], css: ['css', 'CSS', '#'], json: ['json', 'JSON', '{}'], md: ['markdown', 'Markdown', 'MD'] }
const langOf = name => LANGS[name.split('.').pop().toLowerCase()] || ['plaintext', 'Plain Text', '≡']
const base = name => name.split('/').pop()
const GLYPHS = { close: '×', 'chevron-down': '▾', 'chevron-right': '▸', error: '!', warning: '?' }
const icon = name => { const i = el('i', { className: 'glyph ' + name, textContent: GLYPHS[name] }); i.setAttribute('aria-hidden', 'true'); return i }
const badge = name => { const b = el('i', { className: 'lang', textContent: langOf(name)[2] }); b.dataset.l = b.textContent; return b }
let editor, current = null, running = false, files = [], folders = []
const tabs = new Map() // file name -> { model, saved, timer, view }
const recent = [] // most recently used file first
const history = []

function toast(text) {
    const close = el('button', { className: 'icon-btn', title: 'Close', onclick: () => box.remove() }, icon('close'))
    const box = el('div', { className: 'toast' }, icon('error'), el('span', { textContent: text }), close)
    $('toasts').append(box); setTimeout(() => box.remove(), 8000)
}
const attempt = fn => async (...a) => { try { return await fn(...a) } catch (e) { toast(e.message) } }

// --- Open files ----------------------------------------------------------
const dirty = name => { const t = tabs.get(name); return !!t && t.model.getAlternativeVersionId() !== t.saved }
async function save(name = current) {
    const t = tabs.get(name)
    if (!t) return
    clearTimeout(t.timer)
    if (!dirty(name)) return
    checkSoon(name)
    const version = t.model.getAlternativeVersionId()
    await call('writeFile', { id, name, text: t.model.getValue() })
    t.saved = version; drawTabs()
}
const saveAll = () => Promise.all([...tabs.keys()].map(n => save(n)))

// Open files wear a number, like players. Alt and that number brings one up.
function drawTabs() {
    $('tabs').replaceChildren(...[...tabs.keys()].map((name, i) => {
        const close = el('button', { className: 'x', title: 'Close (Ctrl+W)', onclick: e => { e.stopPropagation(); closeTab(name) } }, icon('close'))
        close.setAttribute('aria-label', 'Close ' + name)
        const tab = el('div', { className: 'jersey', title: name + (i < 9 ? ` (Alt+${i + 1})` : ''), tabIndex: 0, onclick: () => openFile(name), onauxclick: e => { if (e.button === 1) closeTab(name) } }, el('b', { textContent: i + 1 }), el('span', { textContent: base(name) + (dirty(name) ? ' *' : '') }), close)
        tab.onkeydown = e => { if (e.key === 'Enter' && e.target === tab) openFile(name) }
        tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', name === current)
        tab.classList.toggle('active', name === current)
        return tab
    }))
    $('tabs').querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function show(name) {
    if (tabs.has(current)) tabs.get(current).view = editor.saveViewState()
    current = name
    views[active].name = name
    closeCompare()
    const t = tabs.get(name)
    $('welcome').classList.toggle('hidden', !!t)
    editor.setModel(t?.model || null)
    $('tabName').textContent = name ? name : ''
    $('statusLang').textContent = name ? langOf(name)[1] : ''
    if (!name) $('statusCursor').textContent = ''
    if (t) {
        if (t.view) editor.restoreViewState(t.view)
        recent.splice(0, recent.length, name, ...recent.filter(n => n !== name))
        const parts = name.split('/').slice(0, -1)
        parts.forEach((_, i) => openFolders.add(parts.slice(0, i + 1).join('/')))
        showCursor()
    }
    drawTabs(); drawTree(); drawOutline(); drawPause()
}
const openFile = attempt(async (name, line, column = 1) => {
    if (!tabs.has(name)) {
        const text = await call('readFile', { id, name })
        if (!tabs.has(name)) {
            const model = monaco.editor.createModel(text, langOf(name)[0], monaco.Uri.file('/' + name))
            const t = { model, saved: model.getAlternativeVersionId(), breaks: [] }
            model.onDidChangeContent(() => {
                drawTabs(); clearTimeout(t.timer); if (prefs.autosave) t.timer = setTimeout(() => attempt(save)(name), 1000)
                checkSoon(name); drawOutline()
                monaco.editor.setModelMarkers(model, 'run', [])
            })
            tabs.set(name, t); checkSoon(name)
        }
    }
    if (name !== current) show(name)
    if (line) { editor.setPosition({ lineNumber: line, column }); editor.revealLineInCenter(line) }
    editor.focus()
})
function forget(name) {
    const t = tabs.get(name)
    if (!t) return
    if (views.length > 1 && views.some(v => v.name === name)) closeSplit()
    clearTimeout(t.timer); tabs.delete(name)
    if (recent.includes(name)) recent.splice(recent.indexOf(name), 1)
    if (name === current) { current = null; show(recent[0] || null) } else drawTabs()
    t.model.dispose()
}
const closeTab = attempt(async (name = current) => { if (name) { await save(name); forget(name) } })

// --- Explorer ------------------------------------------------------------
const openFolders = new Set()
function drawTree() {
    const root = {}
    for (const f of files) f.split('/').reduce((at, part, i, all) => i === all.length - 1 ? (at[part] = f) : (at[part] ??= {}), root)
    for (const f of folders) f.split('/').reduce((at, part) => at[part] ??= {}, root)
    const rows = []
    const walk = (node, path, depth) => {
        const isDir = k => typeof node[k] === 'object'
        for (const key of Object.keys(node).sort((a, b) => isDir(b) - isDir(a) || a.localeCompare(b))) {
            let row
            if (isDir(key)) {
                const dir = path + key, open = openFolders.has(dir)
                row = el('button', { className: 'folder', onclick: () => { open ? openFolders.delete(dir) : openFolders.add(dir); drawTree() }, oncontextmenu: e => { e.preventDefault(); folderMenu(dir, e.clientX, e.clientY) } }, icon(open ? 'chevron-down' : 'chevron-right'), el('span', { textContent: key }))
                row.setAttribute('aria-expanded', open); rows.push(row)
                if (open) walk(node[key], dir + '/', depth + 1)
            } else {
                const name = node[key]
                row = el('button', { className: 'file', title: name, onclick: () => openFile(name), oncontextmenu: e => { e.preventDefault(); fileMenu(name, e.clientX, e.clientY) } }, badge(name), el('span', { textContent: key }))
                row.onkeydown = e => { if (e.key === 'F2') renameFile(name); if (e.key === 'Delete') deleteFile(name) }
                row.dataset.name = name; row.classList.toggle('active', name === current); rows.push(row)
            }
            row.style.setProperty('--depth', depth)
        }
    }
    walk(root, '', 1)
    $('folderContents').replaceChildren(...rows)
}
// Re-reads the folder, and any open file that changed on disk and has no unsaved edits.
const refresh = attempt(async () => {
    ;({ files, folders } = await call('openProject', id))
    drawGit()
    for (const [name, t] of [...tabs]) {
        if (dirty(name)) continue
        if (!files.includes(name)) { forget(name); continue }
        const text = await call('readFile', { id, name })
        if (!dirty(name) && text !== t.model.getValue()) { t.model.setValue(text); clearTimeout(t.timer); t.saved = t.model.getAlternativeVersionId() }
    }
    drawTabs(); drawTree()
})
const newFile = (folder = '') => popup({
    title: folder ? 'New file in ' + folder : 'New file', text: 'You can include a folder, as in tools/helper.py', fields: [{ placeholder: 'helper.py' }], ok: 'Create file',
    onOk: async name => { name = await call('newFile', { id, name: folder ? folder + '/' + name.trim() : name.trim() }); await refresh(); openFile(name) }
})
const newFolder = (folder = '') => popup({
    title: folder ? 'New folder in ' + folder : 'New folder', fields: [{ placeholder: 'tools' }], ok: 'Create folder',
    onOk: async name => { name = (folder ? folder + '/' : '') + name.trim(); await call('newFolder', { id, name }); openFolders.add(folder); openFolders.add(name); await refresh() }
})
// Closes a file, or every open file inside a folder.
const forgetAll = name => [...tabs.keys()].filter(n => n === name || n.startsWith(name + '/')).forEach(forget)
function renameFile(name) {
    popup({
        title: `Rename ${base(name)}`, fields: [{ placeholder: base(name) }], ok: 'Rename',
        onOk: async to => {
            await saveAll()
            const next = await call('renameFile', { id, name, to }), wasCurrent = name === current, wasOpen = tabs.has(name)
            forgetAll(name); await refresh()
            if (wasOpen && wasCurrent) openFile(next)
        }
    })
    const input = document.querySelector('.modal input'); input.value = base(name); input.setSelectionRange(0, base(name).lastIndexOf('.') > 0 ? base(name).lastIndexOf('.') : 99)
}
const deleteFile = name => popup({
    title: `Delete ${base(name)}?`, text: 'It goes to the trash, so you can still get it back.', ok: 'Move to trash',
    onOk: async () => { clearTimeout(tabs.get(name)?.timer); await call('deleteFile', { id, name }); forgetAll(name); await refresh() }
})
$('newFileBtn').onclick = () => newFile()
$('newFolderBtn').onclick = () => newFolder()

// --- Layout --------------------------------------------------------------
const PANELS = { iconFiles: 'filesPanel', iconSearch: 'searchPanel', iconGit: 'gitPanel', iconOutline: 'outlinePanel' }
const FOCUS = { iconSearch: 'searchInput' }
let view = 'iconFiles'
function showView(which, open = true) {
    view = which
    $('leftPanel').classList.toggle('collapsed', !open)
    for (const i in PANELS) { $(PANELS[i]).classList.toggle('hidden', i !== which); $(i).classList.toggle('active', i === which && open) }
    if (open && which === 'iconGit') drawGit()
    if (open && FOCUS[which]) $(FOCUS[which]).focus()
}
const sideOpen = () => !$('leftPanel').classList.contains('collapsed')
const toggleSide = () => showView(view, !sideOpen())
for (const i in PANELS) $(i).onclick = () => showView(i, !(sideOpen() && view === i))
const PANES = ['output', 'terminal', 'input', 'problems', 'debug', 'mentor']
let tab = 'output'
function showTab(name) {
    tab = name
    $('bottomPanel').classList.remove('collapsed')
    document.querySelectorAll('[data-tab]').forEach(t => t.classList.toggle('active', t.dataset.tab === name))
    for (const t of PANES) $(t + 'Content').classList.toggle('hidden', t !== name)
    $('clearPanel').classList.toggle('hidden', !['output', 'terminal', 'input'].includes(name))
    if (name === 'terminal') $('terminalInput').focus()
    if (name === 'mentor') $('chatInput').focus()
}
const togglePanel = () => $('bottomPanel').classList.toggle('collapsed')
function toggleTerminal() {
    if (tab === 'terminal' && !$('bottomPanel').classList.contains('collapsed')) { togglePanel(); editor.focus() } else showTab('terminal')
}
document.querySelectorAll('[data-tab]').forEach(t => { t.onclick = () => showTab(t.dataset.tab) })
$('closePanel').onclick = togglePanel
$('clearPanel').onclick = () => { if (tab === 'input') $('inputContent').value = ''; else $(tab === 'terminal' ? 'terminalLog' : 'outputContent').replaceChildren() }
$('statusProblems').onclick = () => showTab('problems')
function sash(node, move) {
    node.onpointerdown = e => {
        if (e.target !== node) return
        e.preventDefault(); node.setPointerCapture(e.pointerId); node.classList.add('on')
        node.onpointermove = move
        node.onpointerup = node.onpointercancel = () => { node.onpointermove = null; node.classList.remove('on') }
    }
}
const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
sash($('sideSash'), e => { $('leftPanel').style.width = clamp(e.clientX, 180, innerWidth * 0.45) + 'px' })
sash($('panelSash'), e => {
    const f = $('field').getBoundingClientRect(), below = getComputedStyle($('field')).flexDirection === 'column'
    $('field').style.setProperty('--share', clamp(below ? (f.bottom - e.clientY) / f.height : (f.right - e.clientX) / f.width, 0.2, 0.75) * 100 + '%')
})

// --- Problems ------------------------------------------------------------
function drawProblems() {
    const all = monaco.editor.getModelMarkers({}).filter(m => m.severity >= monaco.MarkerSeverity.Warning).sort((a, b) => b.severity - a.severity)
    const errors = all.filter(m => m.severity === monaco.MarkerSeverity.Error).length
    $('errorCount').textContent = errors; $('warningCount').textContent = all.length - errors
    $('problemCount').textContent = all.length; $('problemCount').classList.toggle('hidden', !all.length)
    $('problemsContent').replaceChildren(...(all.length ? all.map(m => {
        const name = m.resource.path.slice(1)
        return el('button', { className: 'trouble', onclick: () => openFile(name, m.startLineNumber, m.startColumn) }, icon(m.severity === monaco.MarkerSeverity.Error ? 'error' : 'warning'), el('span', { textContent: m.message }), el('span', { className: 'dim', textContent: `${name} line ${m.startLineNumber}` }))
    }) : [el('span', { className: 'dim', textContent: 'No errors in your open files.' })]))
}
// Turns an error message from Python, Node or g++ into [line, column, message, isWarning] for the file that ran.
function findErrors(name, stderr) {
    const file = base(name), found = [], lines = stderr.split('\n')
    const last = lines.filter(l => /^\w*(Error|Exception|Interrupt|Exit)\b/.test(l)).pop()
    if (name.endsWith('.py')) {
        const at = lines.map(l => l.match(/^\s*File "(.+)", line (\d+)/)).filter(m => m && m[1].split(/[\\/]/).pop() === file).pop()
        if (at) found.push([Number(at[2]), 1, last || 'Error'])
    } else if (name.endsWith('.js')) {
        const at = lines.map(l => l.match(/([^\\/(\s]+):(\d+)(?::(\d+))?\)?$/)).find(m => m && m[1] === file)
        if (at) found.push([Number(at[2]), Number(at[3]) || 1, last || 'Error'])
    } else for (const l of lines) {
        const m = l.match(/([^\\/]+):(\d+):(\d+): (?:fatal )?(error|warning): (.*)/)
        if (m && m[1] === file) found.push([Number(m[2]), Number(m[3]), m[5], m[4] === 'warning'])
    }
    return found
}

// --- Run -----------------------------------------------------------------
async function run() {
    if (running) return call('stopRun')
    if (!current) return
    const name = current, model = tabs.get(name).model
    const button = on => { running = on; $('runBtn').classList.toggle('running', on); $('runBtn').title = on ? 'Stop (F5)' : 'Run (F5 or Ctrl+Enter)'; $('runBtn').textContent = on ? 'Stop' : 'Run' }
    button(true); showTab('output'); $('outputContent').textContent = 'Running...'
    try {
        await saveAll()
        const r = await call('runFile', { id, name, input: $('inputContent').value })
        const note = r.timedOut ? 'Stopped after 30 seconds.' : r.tooMuch ? 'Stopped: too much output.' : r.code === 0 ? `Finished in ${(r.ms / 1000).toFixed(2)} s` : 'Stopped with an error.'
        $('outputContent').replaceChildren(r.stdout, el('div', { className: 'bad', textContent: r.stderr }), el('div', { className: 'dim', textContent: note }))
        if (!model.isDisposed()) monaco.editor.setModelMarkers(model, 'run', findErrors(name, r.stderr).map(([line, column, message, warning]) => {
            line = clamp(line, 1, model.getLineCount())
            return { startLineNumber: line, startColumn: column > 1 ? column : model.getLineFirstNonWhitespaceColumn(line) || 1, endLineNumber: line, endColumn: model.getLineMaxColumn(line), message, severity: warning ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error }
        }))
    } catch (e) { $('outputContent').replaceChildren(el('div', { className: 'bad', textContent: e.message })) }
    button(false)
}
$('runBtn').onclick = run

// --- Terminal ------------------------------------------------------------
let folder = '', busy = false, at = 0
const typed = []
function print(text, className = '') {
    const log = $('terminalLog'), pane = $('terminalContent')
    const clean = text.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, '').replace(/\r\n/g, '\n')
    log.append(el('span', { className, textContent: clean }))
    while (log.childNodes.length > 1500 || log.textContent.length > 300_000) log.firstChild.remove()
    pane.scrollTop = pane.scrollHeight
}
const prompt = () => { $('terminalPrompt').textContent = busy ? '' : folder + ' $' }
async function terminalRun(command) {
    const echo = el('div', { className: 'echo' }, folder + ' $ ', el('b', { textContent: command }))
    $('terminalLog').append(echo)
    if (!command.trim()) return
    typed.push(command); at = typed.length
    if (/^\s*(clear|cls)\s*$/.test(command)) return $('terminalLog').replaceChildren()
    busy = true; prompt()
    try {
        await saveAll()
        const r = await call('terminalRun', command)
        folder = r.folder
        if (r.code) print(`\n[exit code ${r.code}]\n`, 'bad')
    } catch (e) { print(e.message + '\n', 'bad') }
    busy = false; prompt(); refresh()
    $('terminalContent').scrollTop = $('terminalContent').scrollHeight
}
$('terminalInput').onkeydown = e => {
    const input = e.target
    if (e.key === 'Enter') {
        const text = input.value; input.value = ''
        if (busy) { print(text + '\n'); call('terminalInput', text + '\n') } else terminalRun(text)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault(); at = clamp(at + (e.key === 'ArrowUp' ? -1 : 1), 0, typed.length); input.value = typed[at] || ''
    } else if (e.ctrlKey && !e.shiftKey && e.key === 'c' && input.selectionStart === input.selectionEnd) {
        print('^C\n'); input.value = ''; if (busy) call('terminalStop')
    } else if (e.ctrlKey && e.key === 'l') { e.preventDefault(); $('terminalLog').replaceChildren() }
}
$('terminalContent').onclick = () => { if (!String(getSelection())) $('terminalInput').focus() }
window.arena.onTerminal(text => print(text))

// --- Commands, menus and quick open --------------------------------------
const act = name => () => { editor.focus(); editor.trigger('menu', name) }
const goHome = attempt(async () => { await saveAll(); await call('terminalStop'); go('home_page') })
const cycle = () => { if (recent[1]) openFile(recent[1]) }
const COMMANDS = {
    newFile: ['File: New File', 'Ctrl+N', () => newFile()], newFolder: ['File: New Folder', '', () => newFolder()], save: ['File: Save', 'Ctrl+S', attempt(() => saveTidy())], saveAll: ['File: Save All', '', attempt(saveAll)], rename: ['File: Rename', '', () => current && renameFile(current)], remove: ['File: Delete', '', () => current && deleteFile(current)], close: ['File: Close File', 'Ctrl+W', () => closeTab()], home: ['File: Back to CodeArena Home', '', goHome],
    undo: ['Edit: Undo', 'Ctrl+Z', act('undo')], redo: ['Edit: Redo', 'Ctrl+Y', act('redo')], find: ['Edit: Find', 'Ctrl+F', act('actions.find')], replace: ['Edit: Replace', 'Ctrl+H', act('editor.action.startFindReplaceAction')], findFiles: ['Edit: Find in Files', 'Ctrl+Shift+F', () => showView('iconSearch')], comment: ['Edit: Toggle Line Comment', 'Ctrl+/', act('editor.action.commentLine')], format: ['Edit: Format Document', 'Shift+Alt+F', act('editor.action.formatDocument')],
    selectAll: ['Selection: Select All', 'Ctrl+A', act('editor.action.selectAll')], copyDown: ['Selection: Copy Line Down', 'Shift+Alt+Down', act('editor.action.copyLinesDownAction')], moveUp: ['Selection: Move Line Up', 'Alt+Up', act('editor.action.moveLinesUpAction')], moveDown: ['Selection: Move Line Down', 'Alt+Down', act('editor.action.moveLinesDownAction')], cursorBelow: ['Selection: Add Cursor Below', '', act('editor.action.insertCursorBelow')], nextMatch: ['Selection: Add Next Occurrence', 'Ctrl+D', act('editor.action.addSelectionToNextFindMatch')],
    palette: ['View: All Actions', 'Ctrl+Shift+P', () => quick('>')], explorer: ['View: Files', 'Ctrl+Shift+E', () => showView('iconFiles')], mentor: ['View: Mentor', '', () => showTab('mentor')], problems: ['View: Errors', 'Ctrl+Shift+M', () => showTab('problems')], output: ['View: Output', '', () => showTab('output')], terminal: ['View: Terminal', 'Ctrl+`', toggleTerminal], side: ['View: Show or Hide Drawer', 'Ctrl+B', toggleSide], panel: ['View: Show or Hide Results', 'Ctrl+J', togglePanel],
    changes: ['View: Changes', 'Ctrl+Shift+G', () => showView('iconGit')], outline: ['View: Outline', 'Ctrl+Shift+O', () => showView('iconOutline')], split: ['View: Split the Code', 'Ctrl+\\', () => split()], focus: ['View: Focus Mode', 'Alt+F', () => focusMode()],
    minimap: ['View: Overview Map', '', () => setPref('minimap', !prefs.minimap)], wrap: ['View: Wrap Long Lines', 'Alt+Z', () => setPref('wrap', !prefs.wrap)], layout: ['View: Results Beside or Below', '', () => setPref('layout', prefs.layout === 'side' ? 'below' : 'side')], settings: ['View: Editor Settings', 'Ctrl+,', () => openSettings()],
    replaceFiles: ['Edit: Replace in Files', 'Ctrl+Shift+H', () => { showView('iconSearch'); $('replaceInput').focus() }], rename2: ['Edit: Rename Symbol', 'F2', () => renameSymbol()], fold: ['Edit: Fold All', '', act('editor.foldAll')], unfold: ['Edit: Unfold All', '', act('editor.unfoldAll')],
    symbol: ['Go: Go to Function or Class', 'Ctrl+Shift+.', () => quick('@')], definition: ['Go: Go to Definition', 'F12', () => goDefinition()], bracket: ['Go: Matching Bracket', 'Ctrl+Shift+\\', act('editor.action.jumpToBracket')],
    debug: ['Run: Debug or Continue', 'F6', () => debugGo()], breakpoint: ['Run: Add or Remove Breakpoint', 'F9', () => toggleBreak()], over: ['Run: Next Line', 'F10', () => debugDo('over')], into: ['Run: Step In', 'F11', () => debugDo('into')], out: ['Run: Step Out', 'Shift+F11', () => debugDo('out')], endDebug: ['Run: Stop Debugging', 'Shift+F5', () => call('debugStop')],
    goFile: ['Go: Go to File', 'Ctrl+P', () => quick('')], goLine: ['Go: Go to Line', 'Ctrl+G', () => quick(':')], lastFile: ['Go: Last Used File', 'Ctrl+Tab', cycle], nextProblem: ['Go: Next Problem', 'F8', act('editor.action.marker.nextInFiles')],
    run: ['Run: Run or Stop File', 'F5', run]
}
const MENUS = {
    File: ['newFile', 'newFolder', 'save', 'saveAll', 'rename', 'remove', 'close', 'home'],
    Edit: ['undo', 'redo', 'find', 'replace', 'findFiles', 'replaceFiles', 'comment', 'format', 'rename2', 'fold', 'unfold'],
    Selection: ['selectAll', 'copyDown', 'moveUp', 'moveDown', 'cursorBelow', 'nextMatch'],
    Go: ['goFile', 'symbol', 'definition', 'goLine', 'lastFile', 'bracket', 'nextProblem'],
    Run: ['run', 'debug', 'breakpoint', 'over', 'into', 'out', 'endDebug'],
    View: ['palette', 'split', 'focus', 'layout', 'explorer', 'changes', 'outline', 'output', 'terminal', 'problems', 'mentor', 'side', 'panel', 'minimap', 'wrap', 'settings']
}
let closeMenu = () => {}
function menu(items, x, y, owner) {
    closeMenu()
    const box = el('div', { className: 'menu' }, ...items.map(i => i ? el('button', { onclick: () => { closeMenu(); i[2]() } }, i[0].replace(/^\w+: /, ''), el('kbd', { textContent: i[1] || '' })) : el('hr')))
    box.setAttribute('role', 'menu'); document.body.append(box); owner?.classList.add('open')
    box.style.left = clamp(x, 0, innerWidth - box.offsetWidth - 4) + 'px'; box.style.top = clamp(y, 0, innerHeight - box.offsetHeight - 4) + 'px'
    closeMenu = () => { box.remove(); owner?.classList.remove('open'); closeMenu = () => {} }
    box.onkeydown = e => {
        const all = [...box.querySelectorAll('button')], n = all.indexOf(document.activeElement)
        if (e.key === 'Escape') { closeMenu(); editor.focus() }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(n + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus() }
    }
    box.querySelector('button').focus()
}
// One sheet with every action, grouped, instead of a row of menus.
function sheet() {
    if (document.querySelector('.sheet')) return closeMenu()
    closeMenu(); closeQuick()
    const box = el('div', { className: 'sheet' }, el('div', {}, ...Object.entries(MENUS).map(([name, keys]) => el('section', {}, el('h2', { textContent: name }),
        ...keys.map(k => el('button', { onclick: () => { closeMenu(); COMMANDS[k][2]() } }, COMMANDS[k][0].replace(/^\w+: /, ''), el('kbd', { textContent: COMMANDS[k][1] })))))))
    document.body.append(box); $('menuBtn').classList.add('active')
    closeMenu = () => { box.remove(); $('menuBtn').classList.remove('active'); closeMenu = () => {} }
    box.onkeydown = e => {
        const all = [...box.querySelectorAll('button')], n = all.indexOf(document.activeElement)
        if (e.key === 'Escape') { closeMenu(); editor.focus() }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(n + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus() }
    }
    box.querySelector('button').focus()
}
$('menuBtn').onclick = sheet
const fileMenu = (name, x, y) => menu([['Open', '', () => openFile(name)], 0, ['Rename', 'F2', () => renameFile(name)], ['Delete', 'Delete', () => deleteFile(name)]], x, y)
const folderMenu = (dir, x, y) => menu([['New file here', '', () => newFile(dir)], ['New folder here', '', () => newFolder(dir)], 0, ['Rename', '', () => renameFile(dir)], ['Delete', '', () => deleteFile(dir)]], x, y)
document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu, .sheet, #menuBtn')) closeMenu(); if (!e.target.closest('.quick, #commandCenter')) closeQuick() }, true)

// One box for files, actions (>), functions (@) and lines (:).
let closeQuick = () => {}
const fits = (text, q) => { let i = 0; for (const c of text.toLowerCase()) if (c === q[i]) i++; return i >= q.length }
function quick(start) {
    closeQuick(); closeMenu()
    let rows = [], on = 0
    const input = el('input', { value: start, placeholder: 'File name, or > for actions, @ for functions, : for a line' }), list = el('div', { className: 'quick-list' })
    const box = el('div', { className: 'quick' }, input, list)
    closeQuick = () => { box.remove(); closeQuick = () => {} }
    const pick = i => { const r = rows[i]; if (r) { closeQuick(); editor.focus(); r.go() } }
    const draw = () => {
        const v = input.value, q = v.replace(/^[>:@]/, '').trim().toLowerCase().replace(/\s+/g, '')
        const rank = r => (r.text.toLowerCase().includes(q) ? 0 : 1)
        if (v[0] === '>') rows = Object.values(COMMANDS).map(c => ({ text: c[0], key: c[1], go: c[2] })).filter(r => fits(r.text, q)).sort((a, b) => rank(a) - rank(b))
        else if (v[0] === '@') rows = symbolsOf(current).map(x => ({ text: x.name, key: `line ${x.line}`, go: () => openFile(current, x.line) })).filter(r => fits(r.text, q))
        else if (v[0] === ':') rows = Number(q) && current ? [{ text: `Go to line ${Number(q)}`, go: () => openFile(current, clamp(Number(q), 1, editor.getModel().getLineCount())) }] : []
        else rows = [...recent, ...files.filter(f => !recent.includes(f))].filter(f => fits(f, q)).slice(0, 60).map(f => ({ text: f, file: f, go: () => openFile(f) })).sort((a, b) => rank(a) - rank(b))
        if (v && !/^[>:@]/.test(v)) rows.push(...Object.values(COMMANDS).filter(c => c[0].toLowerCase().replace(/\s+/g, '').includes(q)).slice(0, 12).map(c => ({ text: c[0], key: c[1], go: c[2] })))
        on = 0
        list.replaceChildren(...(rows.length ? rows.map((r, i) => el('button', { onclick: () => pick(i), tabIndex: -1 }, ...(r.file ? [badge(r.file)] : []), el('span', { textContent: r.text }), el('kbd', { textContent: r.key || '' })))
            : [el('p', { textContent: v[0] === ':' ? 'Type a line number.' : 'No matching results.' })]))
        mark()
    }
    const mark = () => [...list.children].forEach((r, i) => { r.classList.toggle('on', i === on); if (i === on) r.scrollIntoView({ block: 'nearest' }) })
    input.oninput = draw
    input.onkeydown = e => {
        if (e.key === 'Escape') { closeQuick(); editor.focus() }
        if (e.key === 'Enter') { e.preventDefault(); pick(on) }
        if (rows.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark() }
    }
    document.body.append(box); draw(); input.focus()
}
$('commandCenter').onclick = () => quick('')
$('statusCursor').onclick = () => quick(':')

// Keys that work anywhere on the screen. Monaco handles the editing keys itself.
const KEYS = { 'ctrl+s': 'save', 'ctrl+n': 'newFile', 'ctrl+w': 'close', 'ctrl+p': 'goFile', 'ctrl+shift+p': 'palette', f1: 'palette', 'ctrl+g': 'goLine', 'ctrl+tab': 'lastFile', 'ctrl+b': 'side', 'ctrl+j': 'panel', 'ctrl+`': 'terminal', 'ctrl+shift+e': 'explorer', 'ctrl+shift+f': 'findFiles', 'ctrl+shift+m': 'problems', 'ctrl+enter': 'run', f5: 'run', 'alt+z': 'wrap', 'ctrl+shift+g': 'changes', 'ctrl+shift+o': 'outline', 'ctrl+\\': 'split', 'alt+f': 'focus', 'ctrl+,': 'settings', 'ctrl+shift+h': 'replaceFiles', 'ctrl+shift+>': 'symbol', 'ctrl+shift+.': 'symbol', f12: 'definition', f6: 'debug', f9: 'breakpoint', f10: 'over', f11: 'into', 'shift+f11': 'out', 'shift+f5': 'endDebug' }
document.addEventListener('keydown', e => {
    const key = (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.shiftKey ? 'shift+' : '') + (e.altKey ? 'alt+' : '') + (e.code === 'Backquote' ? '`' : e.key.toLowerCase())
    if (/^alt\+[1-9]$/.test(key) && !document.querySelector('.modal')) { const name = [...tabs.keys()][key.slice(-1) - 1]; e.preventDefault(); if (name) openFile(name); return }
    if (!Object.hasOwn(KEYS, key) || document.querySelector('.modal')) return
    e.preventDefault(); e.stopPropagation(); COMMANDS[KEYS[key]][2]()
}, true)

// --- Mentor --------------------------------------------------------------
const bubble = (text, me) => { const b = el('div', { textContent: text, className: me ? 'me' : '' }); $('chat').append(b); b.scrollIntoView(); return b }
async function ask() {
    const message = $('chatInput').value.trim()
    if (!message || $('chatSend').disabled) return
    $('chatInput').value = ''; $('chatSend').disabled = true
    bubble(message, true); const b = bubble('Thinking...')
    try {
        const reply = await call('mentor', { code: editor.getModel()?.getValue() || '', context: `File: ${current}\nLast output:\n${$('outputContent').textContent.slice(-1200)}`, history, message })
        b.replaceChildren(rich(reply)); history.push({ role: 'user', content: message }, { role: 'assistant', content: reply })
    } catch (e) { b.textContent = e.message }
    $('chatSend').disabled = false; b.scrollIntoView()
}
$('chatSend').onclick = ask
$('chatInput').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }
$('backBtn').onclick = goHome

function showCursor() {
    const p = editor.getPosition(), s = editor.getSelection(), n = s && editor.getModel() ? editor.getModel().getValueInRange(s).length : 0
    if (p) $('statusCursor').textContent = `Line ${p.lineNumber}, column ${p.column}` + (n ? ` (${n} selected)` : '')
}
$('welcome').append(el('h2', { textContent: 'No file on court' }), ...['goFile', 'newFile', 'palette', 'findFiles', 'terminal'].map(k => el('button', { onclick: () => COMMANDS[k][2]() }, COMMANDS[k][0].replace(/^\w+: /, ''), el('kbd', { textContent: COMMANDS[k][1] }))))

// Monaco cancels background work when a file closes. That is not an error.
window.addEventListener('unhandledrejection', e => { if (e.reason?.name === 'Canceled') e.preventDefault() })

// Called at the end of editor_tools.js, once everything is loaded.
const startEditor = () => guard().then(async () => {
    bubble('Stuck? Ask me about your code. I will guide you with questions and hints, not finished answers.')
    Object.assign(prefs, await call('editorPrefs'))
    editor = views[0].ed = await makeEditor($('codeEditor'), '', 'plaintext', editorOptions())
    attach(views[0]); setUpLanguages(); applyPrefs()
    monaco.editor.onDidChangeMarkers(drawProblems); drawProblems()
    const p = await call('openProject', id)
    document.title = p.name + ' - CodeArena'
    $('projectName').textContent = p.name; $('projectName').title = p.dir
    folder = await call('openTerminal', id); prompt()
    ;({ files, folders } = p); showView('iconFiles', innerWidth > 900); show(null); drawGit(); drawDebug()
    const first = files.find(f => /^main\.(py|js|cpp)$/.test(f)) || files.find(f => /\.(py|js|cpp)$/.test(f)) || files[0]
    if (first) await openFile(first)
    window.addEventListener('focus', refresh)
    document.body.dataset.ready = '1'
}).catch(e => { console.error(e.stack); toast(e.message) })

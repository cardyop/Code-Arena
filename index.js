const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, screen } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { openStore } = require('./core/store')
const runner = require('./core/runner')
const ai = require('./core/ai')
const config = require('./core/config')
const { problems, publicProblem, byId } = require('./core/problems')
const { startMatchServer } = require('./core/match-server')
const { Match } = require('./core/match')
const { startDebug } = require('./core/debug')
const git = require('./core/git')

// "npm run player2" opens a second, separate player on the same computer.
if (process.argv.includes('--player2')) app.setPath('userData', app.getPath('userData') + '-player2')
if (process.env.CODEARENA_DATA) app.setPath('userData', process.env.CODEARENA_DATA)
const PROJECTS_ROOT = process.env.CODEARENA_PROJECTS || path.join(os.homedir(), 'CodeArena')
const DEFAULT_SERVER = 'ws://127.0.0.1:4100'
const SKIP = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv'])
const PAGES = pathToFileURL(path.join(__dirname, 'pages')).href + '/'

let win, store, server, user = null, unlocked = false, question = null, match = null, terminal = null
let debug = null // the program being stepped through, if any

const need = () => { if (!user) throw new Error('Please log in first.'); return user }
const needOpen = () => { need(); if (!unlocked) throw new Error('Answer the GateKeeper question first.'); return user }

function signIn(u, remember) {
    user = u; unlocked = false
    store.setSetting('remember', remember ? u.id : null)
    return u
}

// --- Project files -------------------------------------------------------
function projectDir(id) {
    const p = store.project(needOpen().id, id)
    if (!p) throw new Error('Project not found.')
    if (!fs.existsSync(p.dir)) throw new Error(`The folder ${p.dir} no longer exists.`)
    return fs.realpathSync(p.dir)
}
// Keeps every read and write inside the project folder, including through links.
function inside(dir, name) {
    const full = path.resolve(dir, String(name))
    let real = full
    if (fs.existsSync(full)) real = fs.realpathSync(full)
    else real = path.join(fs.realpathSync(path.dirname(full)), path.basename(full))
    if (!real.startsWith(dir + path.sep)) throw new Error('That file is outside the project.')
    return real
}
function listFiles(dir, base = '', out = []) {
    for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
        if (out.length >= 500) break
        const rel = base ? base + '/' + e.name : e.name
        if (e.isDirectory()) { if (!SKIP.has(e.name) && rel.split('/').length < 5) listFiles(dir, rel, out) }
        else if (e.isFile()) out.push(rel)
    }
    return out.sort()
}
// Lists folders too, so empty ones are visible.
function listFolders(dir, base = '', out = []) {
    for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
        if (!e.isDirectory() || SKIP.has(e.name) || out.length >= 500) continue
        const rel = base ? base + '/' + e.name : e.name
        out.push(rel); if (rel.split('/').length < 4) listFolders(dir, rel, out)
    }
    return out
}
// Accepts names like tools/helper.py, and nothing that climbs out of the project.
function cleanName(name) {
    const parts = String(name || '').trim().replaceAll('\\', '/').split('/')
    if (parts.some(p => !p || p === '.' || p === '..' || p === '.git' || /[:*?"<>|\x00-\x1f]/.test(p))) throw new Error('Enter a file name such as helper.py or tools/helper.py')
    return parts.join('/')
}
function makeFolder(dir, rel) {
    let at = dir
    for (const part of rel.split('/').filter(Boolean)) { at = inside(dir, path.relative(dir, path.join(at, part))); if (!fs.existsSync(at)) fs.mkdirSync(at) }
}
function searcher({ text, regex, matchCase, word }) {
    let source = String(text || '')
    if (!source) return null
    if (!regex) source = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (word) source = `\\b(?:${source})\\b`
    try { return new RegExp(source, matchCase ? 'g' : 'gi') } catch { throw new Error('That search pattern is not valid.') }
}
function readText(file) {
    if (fs.statSync(file).size > 1_000_000) throw new Error('This file is too big to open here.')
    const buf = fs.readFileSync(file)
    if (buf.includes(0)) throw new Error('This is not a text file.')
    return buf.toString('utf8')
}
const STARTERS = {
    python: ['main.py', "# Welcome to CodeArena\n\ndef greet(name):\n    return f'Hello, {name}!'\n\nprint(greet('CodeArena'))\n"],
    javascript: ['main.js', "// Welcome to CodeArena\n\nfunction greet(name) {\n  return `Hello, ${name}!`\n}\n\nconsole.log(greet('CodeArena'))\n"],
    cpp: ['main.cpp', '// Welcome to CodeArena\n#include <iostream>\n\nint main() {\n    std::cout << "Hello, CodeArena!" << std::endl;\n}\n']
}

// --- Everything the screens can ask for ----------------------------------
const api = {
    session: () => ({ user: user && (user = store.user(user.id)), unlocked }),
    signup(d) { const u = signIn(store.signup(d), d.remember); return { recovery: store.newRecoveryCode(u.id) } },
    resetPassword(d) { const r = store.resetPassword(d); signIn(r.user); return { recovery: r.code } },
    recoveryCode(password) { store.checkPassword(need().id, password); return store.newRecoveryCode(user.id) },
    topics: () => store.topics(needOpen().id),
    login: d => signIn(store.login(d), d.remember),
    changePassword: d => store.changePassword(need().id, d),
    logout() { debug?.session.stop(); runner.stopShell(); terminal = null; match?.leave(); match = null; user = null; unlocked = false; store.setSetting('remember', null) },

    async question(level) {
        need()
        const uid = user.id
        // At the gate, topics this player missed come back first. The skill test asks for its own level.
        const due = !level && Math.random() < 0.75 ? store.dueTopic(uid) : null
        const asks = level || due?.level || user.level
        const q = await ai.question(config.ai(), asks, store.asked(uid), due?.topic)
        store.addAsked(uid, q.question)
        question = { correct: q.correct, explanation: q.explanation, topic: q.topic, level: asks }
        // Players just get a question. The reason is only for whoever runs the app.
        if (q.reason) console.error('AI question not available:', q.reason)
        const { correct, explanation, reason, ...shown } = q
        return { ...shown, again: !!due && q.topic === due.topic }
    },
    answer({ letter, gate }) {
        need()
        if (!question) throw new Error('Ask for a new question first.')
        const right = question.correct === letter, { correct, explanation, topic, level } = question
        store.recordTopic(user.id, topic, level, right)
        question = null
        if (gate && right) unlocked = true
        return { right, correct, explanation }
    },
    setLevel: level => store.setLevel(need().id, level),

    projects: () => store.projects(needOpen().id),
    createProject({ name, language }) {
        needOpen()
        name = String(name || '').trim()
        if (!name || name.length > 60) throw new Error('Enter a project name of up to 60 characters.')
        if (/[\\/:*?"<>|\x00-\x1f]/.test(name) || /^\.|\.$/.test(name)) throw new Error('Project names cannot start or end with a dot or contain \\ / : * ? " < > |')
        const starter = STARTERS[language]
        if (!starter) throw new Error('Choose a language.')
        const dir = path.join(PROJECTS_ROOT, String(user.id), name)
        if (fs.existsSync(dir)) throw new Error('A project folder with that name already exists. Use Open Folder to reopen it.')
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, starter[0]), starter[1])
        return store.addProject(user.id, { name, dir, language })
    },
    async openFolder() {
        needOpen()
        const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
        if (r.canceled) return null
        const dir = fs.realpathSync(r.filePaths[0])
        const main = listFiles(dir).map(f => runner.LANG_BY_EXT[path.extname(f)]).find(Boolean)
        return store.addProject(user.id, { name: path.basename(dir), dir, language: main || 'python' })
    },
    removeProject: id => { store.removeProject(needOpen().id, id) },
    openProject(id) {
        const dir = projectDir(id), p = store.project(user.id, id)
        store.touchProject(user.id, id)
        return { name: p.name, dir, language: p.language, files: listFiles(dir), folders: listFolders(dir) }
    },
    readFile: ({ id, name }) => readText(inside(projectDir(id), name)),
    writeFile({ id, name, text }) { fs.writeFileSync(inside(projectDir(id), name), String(text)); store.touchProject(user.id, id) },
    newFile({ id, name }) {
        name = cleanName(name)
        const dir = projectDir(id)
        makeFolder(dir, path.posix.dirname(name) === '.' ? '' : path.posix.dirname(name))
        fs.writeFileSync(inside(dir, name), '', { flag: 'wx' })
        return name
    },
    newFolder({ id, name }) { makeFolder(projectDir(id), cleanName(name)) },
    renameFile({ id, name, to }) {
        to = String(to || '').trim()
        if (!to || to === '.' || to === '..' || /[\\/:*?"<>|]/.test(to)) throw new Error('Enter a plain file name, such as helper.py')
        const dir = projectDir(id), from = inside(dir, name), target = path.join(path.dirname(from), to)
        if (fs.existsSync(target)) throw new Error('A file with that name already exists.')
        fs.renameSync(from, target)
        return path.relative(dir, target).split(path.sep).join('/')
    },
    deleteFile: ({ id, name }) => shell.trashItem(inside(projectDir(id), name)),
    searchFiles({ id, ...how }) {
        const dir = projectDir(id), hits = [], find = searcher(how)
        if (find) for (const name of listFiles(dir)) {
            let body; try { body = readText(inside(dir, name)) } catch { continue }
            body.split('\n').forEach((line, i) => {
                if (hits.length >= 300 || line.length > 5000) return
                find.lastIndex = 0
                const m = find.exec(line)
                if (m && m[0]) hits.push({ name, line: i + 1, column: m.index + 1, text: line.trim().slice(0, 120) })
            })
        }
        return hits
    },
    replaceFiles({ id, with: to, ...how }) {
        const dir = projectDir(id), find = searcher(how)
        let changes = 0, changed = 0
        if (find) for (const name of listFiles(dir)) {
            const file = inside(dir, name)
            let body; try { body = readText(file) } catch { continue }
            let n = 0
            // In a pattern search $1 means the first group. Otherwise the text is used exactly as typed.
            const next = body.split('\n').map(l => l.length > 5000 ? l : l.replace(find, (m, ...rest) => { if (!m) return m; n++; return how.regex ? String(to).replace(/\$(\d)/g, (_, d) => d === '0' ? m : typeof rest[d - 1] === 'string' ? rest[d - 1] : '') : String(to) })).join('\n')
            if (n) { fs.writeFileSync(file, next); changes += n; changed++ }
        }
        return { changes, files: changed }
    },
    checkFile: ({ id, name, text }) => runner.check(inside(projectDir(id), name), String(text).slice(0, 1_000_000)),

    async git({ id, action, ...rest }) {
        const dir = projectDir(id)
        if (!Object.hasOwn(git.actions, action)) throw new Error('Unknown request.')
        if (rest.name) inside(dir, fs.existsSync(path.join(dir, String(rest.name))) ? rest.name : path.basename(String(rest.name)))
        return git.actions[action](dir, rest)
    },

    debugStart({ id, name, breaks, input }) {
        const root = projectDir(id), here = {}
        debug?.session.stop()
        for (const [n, lines] of Object.entries(breaks || {})) here[inside(root, n)] = lines.map(Number)
        const mine = debug = { root }
        const local = f => path.relative(root, f).split(path.sep).join('/')
        mine.session = startDebug({
            file: inside(root, name), root, breaks: here, input: String(input || ''),
            onEvent(e) {
                if (debug !== mine || win.isDestroyed()) return
                if (e.type === 'stop') e = { ...e, file: local(e.file), stack: e.stack.map(f => ({ ...f, file: local(f.file) })) }
                if (e.type === 'end') debug = null
                win.webContents.send('debug', e)
            }
        })
    },
    debugDo({ cmd, text, breaks }) {
        needOpen()
        if (!debug) return
        const here = {}
        for (const [n, lines] of Object.entries(breaks || {})) here[inside(debug.root, n)] = lines.map(Number)
        debug.session.command({ cmd: String(cmd), text: String(text || ''), breaks: here })
    },
    debugStop: () => { debug?.session.stop() },

    editorPrefs: () => { needOpen(); try { return JSON.parse(store.getSetting('editor:' + user.id)) || {} } catch { return {} } },
    saveEditorPrefs(p) { needOpen(); const text = JSON.stringify(p); if (text.length < 4000) store.setSetting('editor:' + user.id, text) },
    runFile: ({ id, name, input }) => runner.runFile(inside(projectDir(id), name), String(input || ''), 30_000),
    stopRun: () => runner.stopAll(),

    openTerminal(id) { runner.stopShell(); terminal = { cwd: projectDir(id) }; return path.basename(terminal.cwd) },
    async terminalRun(command) {
        needOpen()
        if (!terminal) throw new Error('Open a project first.')
        const here = terminal
        command = String(command)
        // Each command is its own process, so changing folder is remembered here.
        const cd = command.trim().match(/^cd(?:\s+(.*))?$/)
        if (cd && !/[;&|]/.test(command)) {
            const to = path.resolve(here.cwd, (cd[1] || '~').replace(/^(["'])(.*)\1$/, '$2').replace(/^~(?=$|[\\/])/, os.homedir()))
            if (!fs.existsSync(to) || !fs.statSync(to).isDirectory()) throw new Error('cd: no such folder: ' + cd[1])
            here.cwd = to
            return { code: 0, folder: path.basename(to) || to }
        }
        const code = await runner.runShell(command, here.cwd, data => { if (terminal === here && !win.isDestroyed()) win.webContents.send('terminal', data) })
        return { code, folder: path.basename(here.cwd) || here.cwd }
    },
    terminalInput: text => { needOpen(); runner.shellInput(text) },
    terminalStop: () => runner.stopShell(),

    problems: () => { needOpen(); return { list: problems.map(publicProblem), solved: store.stats(user.id).solved } },
    async tryProblem({ id, code, language, submit }) {
        needOpen()
        const p = byId(id)
        const r = await runner.judge(p, code, language, submit ? undefined : p.tests.slice(0, 1))
        if (submit && r.passed === r.total) store.markSolved(user.id, id)
        return r
    },
    async hint({ id, n, code, language, output }) {
        needOpen()
        const p = byId(id), cfg = config.ai(), own = p.hints[Math.min(Number(n) || 0, p.hints.length - 1)]
        if (!cfg.key) return own
        return ai.hint(cfg, { problem: p, n, code, language, output }).catch(e => { console.error('AI hint:', e.message); return own })
    },
    review({ id, code, language, passed }) {
        needOpen()
        const cfg = config.ai(), sorry = 'The AI review is not available right now.'
        if (!cfg.key) throw new Error(sorry)
        return ai.review(cfg, { problem: byId(id), code, language, passed }).catch(e => { console.error('AI review:', e.message); throw new Error(sorry) })
    },
    mentor(d) {
        needOpen()
        const cfg = config.ai()
        if (!cfg.key) throw new Error('The AI mentor is not available right now.')
        return ai.mentor(cfg, d).catch(e => { console.error('AI mentor:', e.message); throw new Error('The AI mentor is not available right now. Please try again soon.') })
    },

    stats: () => store.stats(needOpen().id),
    progress: () => ({ ...store.progress(needOpen().id), topics: store.topics(user.id), guideHidden: !!store.getSetting('guide:' + user.id) }),
    hideGuide: () => store.setSetting('guide:' + needOpen().id, '1'),
    setTheme(theme) {
        if (!['system', 'light', 'dark'].includes(theme)) throw new Error('Unknown theme.')
        store.setSetting('theme', theme); nativeTheme.themeSource = theme
    },
    async exportData() {
        const u = store.user(need().id)
        const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'codearena-data.json'), filters: [{ name: 'JSON', extensions: ['json'] }] })
        if (r.canceled) return false
        const { days, ratings } = store.progress(u.id)
        fs.writeFileSync(r.filePath, JSON.stringify({ exported: new Date().toISOString(), account: u, ...store.stats(u.id), days, ratings, topics: store.topics(u.id), projects: store.projects(u.id) }, null, 2))
        return true
    },
    deleteAccount(password) {
        const { id } = need()
        store.checkPassword(id, password)
        api.logout(); store.deleteUser(id)
    },
    startMatch(mode) {
        needOpen()
        match?.leave()
        const m = match = new Match({
            user: store.user(user.id), mode: mode === 'bot' ? 'bot' : 'online', store,
            server: store.getSetting('server') || DEFAULT_SERVER,
            emit: e => { if (match === m && !win.isDestroyed()) win.webContents.send('match', e) }
        })
        m.start()
    },
    matchRun({ code, language, submit }) { if (!match) throw new Error('There is no match in progress.'); return match.run(code, language, submit) },
    leaveMatch() { match?.leave(); match = null },

    settings: () => { need(); return { server: store.getSetting('server') || DEFAULT_SERVER, theme: store.getSetting('theme') || 'system', version: require('./package.json').version } },
    saveServer(url) {
        need()
        let u; try { u = new URL(url) } catch { /* handled below */ }
        if (!u || !['ws:', 'wss:'].includes(u.protocol)) throw new Error('The address should look like ws://192.168.1.5:4100')
        store.setSetting('server', url)
    }
}

// Opens where it was last time, if that place is still on a screen.
function lastPlace() {
    try {
        const b = JSON.parse(store.getSetting('window')), a = screen.getDisplayMatching(b).workArea
        if (b.width >= 760 && b.height >= 560 && b.x < a.x + a.width - 100 && b.y < a.y + a.height - 100 && b.x + b.width > a.x + 100 && b.y >= a.y - 10) return b
    } catch { /* first time */ }
    return { width: 1280, height: 800 }
}
function createWindow() {
    win = new BrowserWindow({
        ...lastPlace(), show: !process.env.CODEARENA_HIDDEN, minWidth: 760, minHeight: 560, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0E1817' : '#F4F7F6', icon: path.join(__dirname, 'icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: !!process.env.CODEARENA_HIDDEN }
    })
    win.setMenu(null)
    win.on('close', () => { if (!process.env.CODEARENA_HIDDEN) store.setSetting('window', JSON.stringify(win.getNormalBounds())) })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(PAGES)) e.preventDefault() })
    win.loadFile(path.join(__dirname, 'pages', user ? 'gatekeeper.html' : 'auth.html'))
}

// Opening the app twice brings up the window that is already there.
if (!app.requestSingleInstanceLock()) app.exit(0)
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })

app.whenReady().then(async () => {
    fs.mkdirSync(app.getPath('userData'), { recursive: true })
    store = openStore(path.join(app.getPath('userData'), 'codearena.db'))
    nativeTheme.themeSource = store.getSetting('theme') || 'system'
    user = store.user(Number(store.getSetting('remember')) || 0) || null
    ipcMain.handle('api', async (event, name, arg) => {
        if (!event.senderFrame?.url.startsWith(PAGES)) return { error: 'Not allowed.' }
        try {
            if (!Object.hasOwn(api, name)) throw new Error('Unknown request.')
            return { value: await api[name](arg) }
        } catch (e) { return { error: e.code === 'EEXIST' ? 'A file with that name already exists.' : e.message } }
    })
    // Lets two windows on this computer play each other. A second window finds the port in use and shares it.
    if (!process.env.CODEARENA_NO_SERVER) server = await startMatchServer().catch(() => null)
    createWindow()
})
app.on('window-all-closed', () => { debug?.session.stop(); match?.leave(); runner.stopAll(); runner.stopShell(); server?.close(); app.quit() })

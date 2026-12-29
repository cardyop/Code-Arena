// Runs the player's own code as a separate process, with a time limit and an output limit.
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')

const MAX_OUTPUT = 200_000
const LANG_BY_EXT = { '.py': 'python', '.js': 'javascript', '.cpp': 'cpp', '.cc': 'cpp' }
const PYTHON = process.platform === 'win32' ? 'python' : 'python3'
const children = new Set()

function killTree(child) {
    try {
        if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'])
        else process.kill(-child.pid, 'SIGKILL')
    } catch { /* already gone */ }
}

function exec(cmd, args, { cwd, input = '', timeout = 10_000, env = {} }) {
    return new Promise(resolve => {
        const started = performance.now()
        const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, detached: process.platform !== 'win32' })
        children.add(child)
        let stdout = '', stderr = '', timedOut = false, tooMuch = false, done = false
        const timer = setTimeout(() => { timedOut = true; killTree(child) }, timeout)
        const add = (old, chunk) => {
            if (old.length + chunk.length > MAX_OUTPUT) { tooMuch = true; killTree(child) }
            return (old + chunk).slice(0, MAX_OUTPUT)
        }
        const finish = r => {
            if (done) return
            done = true; clearTimeout(timer); children.delete(child)
            resolve({ stdout, stderr, timedOut, tooMuch, ms: Math.round(performance.now() - started), ...r })
        }
        child.stdout.setEncoding('utf8').on('data', d => { stdout = add(stdout, d) })
        child.stderr.setEncoding('utf8').on('data', d => { stderr = add(stderr, d) })
        child.stdin.on('error', () => {})
        child.on('error', e => {
            stderr = e.code === 'ENOENT' ? `"${cmd}" is not installed on this computer.` : e.message
            finish({ code: -1 })
        })
        child.on('close', code => finish({ code }))
        child.stdin.end(input)
    })
}

const jsEnv = { ELECTRON_RUN_AS_NODE: '1' }

async function runFile(file, input, timeout = 10_000) {
    const lang = LANG_BY_EXT[path.extname(file).toLowerCase()]
    const cwd = path.dirname(file)
    if (lang === 'python') return exec(PYTHON, ['-u', file], { cwd, input, timeout, env: { PYTHONIOENCODING: 'utf-8' } })
    if (lang === 'javascript') return exec(process.execPath, [file], { cwd, input, timeout, env: jsEnv })
    if (lang === 'cpp') {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codearena-'))
        try {
            const bin = path.join(tmp, 'program.exe')
            const build = await exec('g++', ['-std=c++17', '-O2', '-o', bin, file], { cwd, timeout: 30_000 })
            if (build.code !== 0) return build
            return await exec(bin, [], { cwd, input, timeout })
        } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
    }
    throw new Error('Only .py, .js and .cpp files can be run.')
}

// Finds mistakes without running the program. Returns [{ line, column, message, warning }].
const PY_CHECK = `
import json, sys, warnings
warnings.simplefilter("ignore")
found = []
try: compile(sys.stdin.read(), "file", "exec")
except (SyntaxError, ValueError) as e: found.append({"line": getattr(e, "lineno", 1) or 1, "column": getattr(e, "offset", 1) or 1, "message": getattr(e, "msg", str(e))})
print(json.dumps(found))
`
async function check(file, text) {
    const lang = LANG_BY_EXT[path.extname(file).toLowerCase()], cwd = path.dirname(file)
    if (lang === 'python') { const r = await exec(PYTHON, ['-c', PY_CHECK], { cwd, input: text, timeout: 5000, env: { PYTHONIOENCODING: 'utf-8' } }); try { return JSON.parse(r.stdout) } catch { return [] } }
    if (lang !== 'cpp') return []
    const r = await exec('g++', ['-std=c++17', '-Wall', '-fsyntax-only', '-x', 'c++', '-'], { cwd, input: text, timeout: 15_000 })
    return r.stderr.split('\n').map(l => l.match(/^<stdin>:(\d+):(\d+): (?:fatal )?(error|warning): (.*)/)).filter(Boolean).slice(0, 50).map(m => ({ line: +m[1], column: +m[2], message: m[4], warning: m[3] === 'warning' }))
}

const PY_HARNESS = `
import sys, json
data = json.load(sys.stdin)
ns = {"__name__": "solution"}
exec(compile(data["code"], "solution.py", "exec"), ns)
fn = ns.get("solution")
if not callable(fn):
    sys.exit("Your code must define a function called solution.")
for args in data["tests"]:
    try:
        line = json.dumps({"value": fn(*args)})
    except Exception as e:
        line = json.dumps({"error": type(e).__name__ + ": " + str(e)})
    print("\\n" + data["mark"] + line, flush=True)
`
const JS_HARNESS = `
const data = JSON.parse(require('fs').readFileSync(0, 'utf8'))
const fn = new Function('require', data.code + '\\n;return typeof solution === "function" ? solution : null')(require)
if (!fn) { console.error('Your code must define a function called solution.'); process.exit(1) }
for (const args of data.tests) {
    let line
    try { const v = fn(...args); line = JSON.stringify({ value: v === undefined ? null : v }) }
    catch (e) { line = JSON.stringify({ error: String(e) }) }
    require('fs').writeSync(1, '\\n' + data.mark + line + '\\n')
}
`

// Runs solution(...) on every test and compares the answers here, outside the player's process.
async function judge(problem, code, language, tests = problem.tests) {
    const mark = 'R' + crypto.randomBytes(12).toString('hex')
    const input = JSON.stringify({ code: String(code), mark, tests: tests.map(t => t.args) })
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'codearena-'))
    let r
    try {
        r = language === 'javascript'
            ? await exec(process.execPath, ['-e', JS_HARNESS], { cwd, input, timeout: 6000, env: jsEnv })
            : await exec(PYTHON, ['-c', PY_HARNESS], { cwd, input, timeout: 6000 })
    } finally { fs.rmSync(cwd, { recursive: true, force: true }) }
    const lines = r.stdout.split('\n')
    const got = lines.filter(l => l.startsWith(mark)).map(l => JSON.parse(l.slice(mark.length)))
    const canon = v => JSON.stringify(problem.anyOrder && Array.isArray(v) ? [...v].sort((a, b) => a - b) : v)
    const results = tests.map((t, i) => ({
        args: t.args, expected: t.expected, got: got[i]?.value, error: got[i]?.error,
        ran: !!got[i], pass: !!got[i] && !got[i].error && canon(got[i].value) === canon(t.expected)
    }))
    return {
        passed: results.filter(x => x.pass).length, total: tests.length, results, ms: r.ms, timedOut: r.timedOut,
        stdout: lines.filter(l => !l.startsWith(mark)).join('\n').trim().slice(0, 5000),
        stderr: r.stderr.trim().slice(-3000)
    }
}

const stopAll = () => children.forEach(killTree)

// The editor's terminal: one command at a time, with live output and typed input.
let shell = null
function runShell(command, cwd, onData) {
    if (shell) throw new Error('A command is already running.')
    return new Promise(resolve => {
        const windows = process.platform === 'win32'
        const child = shell = spawn(command, { cwd, detached: !windows, shell: windows ? true : process.env.SHELL || '/bin/sh', env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8', TERM: 'dumb' } })
        // Output is sent in batches, and only the newest part of a flood is kept.
        let waiting = '', timer = null
        const flush = () => { clearTimeout(timer); timer = null; if (waiting) onData(waiting); waiting = '' }
        const add = d => { waiting = (waiting + d).slice(-MAX_OUTPUT); timer ??= setTimeout(flush, 50) }
        const finish = code => { if (shell !== child) return; shell = null; flush(); resolve(code) }
        child.stdout.setEncoding('utf8').on('data', add)
        child.stderr.setEncoding('utf8').on('data', add)
        child.stdin.on('error', () => {})
        child.on('error', e => { add(e.message + '\n'); finish(-1) })
        child.on('close', code => finish(code ?? 130))
    })
}
const shellInput = text => { shell?.stdin.write(String(text)) }
const stopShell = () => { if (shell) killTree(shell) }
module.exports = { runFile, check, judge, stopAll, runShell, shellInput, stopShell, LANG_BY_EXT }

// Runs a Python or JavaScript file step by step. Both report the same events:
// { type: 'out', text, bad } | { type: 'stop', file, line, stack, vars } | { type: 'value', text } | { type: 'end', code }
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const net = require('node:net')
const path = require('node:path')
const { pathToFileURL, fileURLToPath } = require('node:url')
const WebSocket = require('ws')

const PYTHON = process.platform === 'win32' ? 'python' : 'python3'
const PY = `
import bdb, json, os, socket, sys, traceback, types
port, token, path, root = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
link = socket.create_connection(("127.0.0.1", port)).makefile("rw", encoding="utf-8", newline="\\n")
def send(**o):
    link.write(json.dumps(o) + "\\n"); link.flush()
send(token=token)
def show(v):
    try: text = repr(v)
    except Exception as e: text = "<" + type(e).__name__ + " while showing this value>"
    return text if len(text) <= 300 else text[:300] + "..."
hidden = (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)
class Debugger(bdb.Bdb):
    started = False
    def mine(self, frame):
        name = self.canonic(frame.f_code.co_filename)
        return name.startswith(root + os.sep) and "site-packages" not in name
    def load(self, breaks):
        self.clear_all_breaks()
        for name, lines in breaks.items():
            for line in lines: self.set_break(name, line)
    def user_line(self, frame):
        if not self.mine(frame): return self.set_return(frame)
        if not self.started:
            self.started = True
            if self.breaks and not self.break_here(frame): return self.set_continue()
        stack, f = [], frame
        while f:
            if self.mine(f): stack.append({"name": f.f_code.co_name.replace("<module>", "main program"), "file": self.canonic(f.f_code.co_filename), "line": f.f_lineno})
            f = f.f_back
        values = [{"name": k, "value": show(v)} for k, v in list(frame.f_locals.items()) if not k.startswith("__") and not isinstance(v, hidden)]
        send(type="stop", file=stack[0]["file"], line=frame.f_lineno, stack=stack[:30], vars=values[:100])
        while True:
            text = link.readline()
            if not text: os._exit(1)
            m = json.loads(text)
            c = m["cmd"]
            if c == "eval":
                try: out = show(eval(m["text"], frame.f_globals, frame.f_locals))
                except Exception as e: out = type(e).__name__ + ": " + str(e)
                send(type="value", text=out)
            elif c == "breaks": self.load(m["breaks"])
            elif c == "over": return self.set_next(frame)
            elif c == "into": return self.set_step()
            elif c == "out": return self.set_return(frame)
            else: return self.set_continue()
d = Debugger()
d.load(json.loads(link.readline())["breaks"])
sys.argv = [path]
sys.path[0] = os.path.dirname(path)
main = types.ModuleType("__main__")
main.__file__ = path
sys.modules["__main__"] = main
try:
    with open(path, encoding="utf-8") as f: code = compile(f.read(), path, "exec")
    d.run(code, main.__dict__)
except SystemExit as e:
    sys.exit(e.code)
except BaseException as e:
    tb = e.__traceback__
    while tb and not d.mine(tb.tb_frame): tb = tb.tb_next
    traceback.print_exception(type(e), e, tb)
    sys.exit(1)
`

function startDebug({ file, root, breaks, input = '', onEvent }) {
    const python = file.endsWith('.py')
    if (!python && !file.endsWith('.js')) throw new Error('Only .py and .js files can be debugged.')
    let child, over = false, server = null, socket = null, command = () => {}
    const kill = () => { try { if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']); else process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ } }
    const end = code => { if (over) return; over = true; server?.close(); socket?.close?.(); socket?.destroy?.(); onEvent({ type: 'end', code }) }
    const launch = (cmd, args, env, keep = () => true) => {
        child = spawn(cmd, args, { cwd: path.dirname(file), detached: process.platform !== 'win32', env: { ...process.env, ...env } })
        let sent = 0
        const out = (text, bad) => { sent += text.length; if (sent < 500_000) onEvent({ type: 'out', text, bad }) }
        child.stdout.setEncoding('utf8').on('data', d => out(d, false))
        let rest = ''
        child.stderr.setEncoding('utf8').on('data', d => {
            const lines = (rest + d).split('\n'); rest = lines.pop()
            const text = lines.filter(keep).map(l => l + '\n').join('')
            if (text) out(text, true)
        })
        child.stdin.on('error', () => {})
        child.on('error', e => { out(e.code === 'ENOENT' ? `"${cmd}" is not installed on this computer.\n` : e.message + '\n', true); end(-1) })
        child.on('close', code => { if (rest && keep(rest)) out(rest, true); end(code) })
        child.stdin.end(input && !input.endsWith('\n') ? input + '\n' : input)
    }

    if (python) {
        const token = crypto.randomBytes(16).toString('hex')
        server = net.createServer(s => {
            let known = false, rest = ''
            s.setEncoding('utf8').on('error', () => {})
            s.on('data', d => {
                const lines = (rest + d).split('\n'); rest = lines.pop()
                for (const l of lines) {
                    const m = JSON.parse(l)
                    if (known) onEvent(m)
                    else if (m.token === token) { known = true; socket = s; command = o => s.write(JSON.stringify(o) + '\n'); command({ breaks }) }
                    else return s.destroy()
                }
            })
        })
        server.listen(0, '127.0.0.1', () => { if (!over) launch(PYTHON, ['-u', '-c', PY, String(server.address().port), token, file, root], { PYTHONIOENCODING: 'utf-8' }) })
    } else {
        const noise = /^(Debugger listening on|For help, see|Debugger attached|Debugger ending on|Waiting for the debugger)/
        const connect = url => {
            const ws = socket = new WebSocket(url)
            let n = 0, frame = null, started = false
            const waiting = new Map(), ids = [], scripts = new Map()
            const send = (method, params = {}) => new Promise(done => { if (ws.readyState !== 1) return done({}); waiting.set(++n, done); ws.send(JSON.stringify({ id: n, method, params })) })
            const show = v => v.type === 'string' ? JSON.stringify(v.value) : v.unserializableValue ?? (v.type === 'object' && v.preview ? preview(v) : 'value' in v ? String(v.value) : v.description?.split('\n')[0] ?? v.type)
            const preview = v => {
                const p = v.preview, list = p.properties.map(x => (p.subtype === 'array' ? '' : x.name + ': ') + (x.type === 'string' ? JSON.stringify(x.value) : x.value)).join(', ') + (p.overflow ? ', ...' : '')
                return p.subtype === 'array' ? `[${list}]` : p.subtype && p.subtype !== 'null' ? p.description : `{${list}}`
            }
            const local = u => { try { return fileURLToPath(u) } catch { return u } }
            const load = async b => {
                await Promise.all(ids.splice(0).map(breakpointId => send('Debugger.removeBreakpoint', { breakpointId })))
                for (const [name, lines] of Object.entries(b)) for (const line of lines) { const r = await send('Debugger.setBreakpointByUrl', { url: pathToFileURL(name).href, lineNumber: line - 1 }); if (r.breakpointId) ids.push(r.breakpointId) }
            }
            command = async o => {
                if (o.cmd === 'breaks') return load(o.breaks)
                if (o.cmd !== 'eval') return send('Debugger.' + ({ over: 'stepOver', into: 'stepInto', out: 'stepOut' }[o.cmd] || 'resume'))
                const r = await send('Debugger.evaluateOnCallFrame', { callFrameId: frame?.callFrameId, expression: o.text, generatePreview: true })
                onEvent({ type: 'value', text: r.exceptionDetails ? r.exceptionDetails.exception?.description?.split('\n')[0] || 'Error' : r.result ? show(r.result) : 'Not paused.' })
            }
            ws.on('open', async () => {
                await send('Runtime.enable'); await send('Debugger.enable')
                await send('Debugger.setBlackboxPatterns', { patterns: ['^node:', '/node_modules/'] })
                await load(breaks); send('Runtime.runIfWaitingForDebugger')
            })
            ws.on('error', () => {})
            ws.on('message', async raw => {
                const m = JSON.parse(raw)
                if (m.id) { waiting.get(m.id)?.(m.result || {}); return waiting.delete(m.id) }
                if (m.method === 'Runtime.executionContextDestroyed') ws.close() // lets the finished program exit
                if (m.method === 'Debugger.scriptParsed') scripts.set(m.params.scriptId, m.params.url)
                if (m.method !== 'Debugger.paused') return
                const frames = m.params.callFrames.map(f => ({ ...f, file: local(f.url || scripts.get(f.location.scriptId) || '') })).filter(f => f.file.startsWith(root + path.sep))
                if (!started) { started = true; if (Object.values(breaks).some(l => l.length) && !m.params.hitBreakpoints?.length) return send('Debugger.resume') }
                if (!frames.length) return send('Debugger.stepOut')
                frame = frames[0]
                const vars = []
                for (const s of frame.scopeChain.filter(s => ['local', 'block', 'catch'].includes(s.type))) {
                    const r = await send('Runtime.getProperties', { objectId: s.object.objectId, ownProperties: true, generatePreview: true })
                    for (const p of r.result || []) if (!['exports', 'require', 'module', '__filename', '__dirname', 'arguments'].includes(p.name) && p.value?.type !== 'function') vars.push({ name: p.name, value: p.value ? show(p.value).slice(0, 300) : 'not set yet' })
                }
                onEvent({ type: 'stop', file: frame.file, line: frame.location.lineNumber + 1, vars: vars.slice(0, 100), stack: frames.slice(0, 30).map(f => ({ name: f.functionName || 'main program', file: f.file, line: f.location.lineNumber + 1 })) })
            })
        }
        launch(process.execPath, ['--inspect-brk=127.0.0.1:0', file], { ELECTRON_RUN_AS_NODE: '1' }, line => {
            const url = line.match(/^Debugger listening on (ws:\S+)/)?.[1]
            if (url && !socket) connect(url)
            return !noise.test(line)
        })
    }
    return { command: o => command(o), stop: () => { if (child) kill(); else end(null) } }
}
module.exports = { startDebug }

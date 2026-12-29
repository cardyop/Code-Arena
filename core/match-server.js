// Pairs up players and decides who solved the problem first.
// Each player's app checks its own code, so this server never runs anyone's program.
const { WebSocketServer } = require('ws')
const { pick } = require('./problems')
const crypto = require('node:crypto')
const MATCH_SECONDS = 30 * 60
const GRACE_SECONDS = 30 // how long a player who loses connection has to come back

function startMatchServer({ port = 4100, host = '127.0.0.1', seconds = MATCH_SECONDS, widen = 40, grace = GRACE_SECONDS, beatMs = 5000 } = {}) {
    return new Promise((resolve, reject) => {
        const wss = new WebSocketServer({ port, host, maxPayload: 4096 })
        let queue = []
        const sessions = new Map() // token -> player, so a player can return on a new connection
        const send = (p, msg) => p.ws?.readyState === 1 && p.ws.send(JSON.stringify(msg))
        const end = (match, winner, reason) => {
            if (match.over) return
            match.over = true; clearTimeout(match.timer)
            for (const p of match.players) {
                clearTimeout(p.timer); p.match = null
                // Kept for a while, for a player who is offline when the match ends.
                p.result = { type: 'result', result: !winner ? 'draw' : p === winner ? 'win' : 'loss', reason }
                p.timer = setTimeout(() => sessions.delete(p.token), Math.max(60, grace * 2) * 1000)
                p.timer.unref()
                send(p, p.result)
            }
        }
        const other = p => p.match.players.find(o => o !== p)
        const quit = p => {
            queue = queue.filter(o => o !== p)
            if (p.match) end(p.match, other(p), 'left')
        }
        // The connection went without the player choosing to leave.
        const dropped = ws => {
            const p = ws.player
            if (!p || p.ws !== ws) return
            p.ws = null
            if (!p.match) return quit(p)
            send(other(p), { type: 'away' })
            p.timer = setTimeout(() => { if (p.match) end(p.match, other(p), 'lost') }, grace * 1000)
        }
        const resume = (ws, token) => {
            const p = sessions.get(String(token))
            if (!p) return ws.send(JSON.stringify({ type: 'gone' }))
            const old = p.ws
            p.ws = ws; ws.player = p
            if (old && old !== ws) old.terminate()
            if (p.result) return send(p, p.result)
            clearTimeout(p.timer)
            send(p, { type: 'resumed' }); send(p, { type: other(p).ws ? 'back' : 'away' })
            send(other(p), { type: 'back' })
        }
        const begin = (a, b) => {
            const match = { players: [a, b], over: false }
            queue = queue.filter(p => p !== a && p !== b)
            // The problem suits the lower-rated player.
            const problem = pick((a.elo <= b.elo ? a : b).level).id
            match.timer = setTimeout(() => end(match, null, 'time'), seconds * 1000)
            for (const p of match.players) { p.match = match; p.token = crypto.randomUUID(); sessions.set(p.token, p) }
            for (const p of match.players) send(p, { type: 'found', opponent: { name: other(p).name, elo: other(p).elo }, problem, seconds, token: p.token })
        }
        // Everyone accepts opponents within 100 points, and further away the longer they wait.
        const range = p => 100 + (Date.now() - p.since) / 1000 * widen
        function pairUp() {
            for (const a of [...queue]) {
                if (a.match) continue
                const near = queue.filter(b => b !== a).map(b => [Math.abs(a.elo - b.elo), b])
                    .filter(([gap, b]) => gap <= Math.max(range(a), range(b))).sort((x, y) => x[0] - y[0])[0]
                if (near) begin(a, near[1])
            }
        }
        const looking = setInterval(pairUp, 500)
        wss.on('connection', ws => {
            ws.alive = true
            ws.on('pong', () => { ws.alive = true })
            ws.on('error', () => {})
            ws.on('close', () => dropped(ws))
            ws.on('message', raw => {
                let m; try { m = JSON.parse(raw) } catch { return }
                if (!m || typeof m !== 'object') return
                const p = ws.player
                if (m.type === 'join' && !p?.match && !queue.includes(p)) {
                    ws.player = {
                        ws, since: Date.now(), match: null,
                        name: String(m.name || 'Player').slice(0, 30),
                        elo: Math.min(4000, Math.max(100, Math.round(Number(m.elo)) || 1200)),
                        level: String(m.level)
                    }
                    queue.push(ws.player); pairUp()
                } else if (m.type === 'resume' && !p) resume(ws, m.token)
                else if (!p || p.ws !== ws) return
                else if (m.type === 'progress' && p.match) {
                    send(other(p), { type: 'opponent', passed: Number(m.passed) || 0, total: Number(m.total) || 0 })
                } else if (m.type === 'solved' && p.match) end(p.match, p, 'solved')
                else if (m.type === 'leave') quit(p)
            })
        })
        const beat = setInterval(() => wss.clients.forEach(ws => {
            if (!ws.alive) return ws.terminate()
            ws.alive = false; ws.ping()
        }), beatMs)
        const stop = () => {
            clearInterval(beat); clearInterval(looking)
            for (const p of sessions.values()) { clearTimeout(p.timer); clearTimeout(p.match?.timer); p.match = null }
        }
        wss.on('close', stop)
        wss.once('error', e => { stop(); reject(e) })
        wss.once('listening', () => resolve({ port: wss.address().port, close: () => { stop(); wss.clients.forEach(c => c.terminate()); wss.close() } }))
    })
}

if (require.main === module) {
    const port = Number(process.env.PORT) || 4100
    startMatchServer({ port, host: process.env.HOST || '0.0.0.0' })
        .then(() => console.log(`CodeArena match server is running on port ${port}`))
        .catch(e => { console.error(e.message); process.exit(1) })
}
module.exports = { startMatchServer, GRACE_SECONDS }

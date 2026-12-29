// Pairs up players and decides who solved the problem first.
// Each player's app checks its own code, so this server never runs anyone's program.
const { WebSocketServer } = require('ws')
const { pick } = require('./problems')
const MATCH_SECONDS = 30 * 60

function startMatchServer({ port = 4100, host = '127.0.0.1', seconds = MATCH_SECONDS, widen = 40 } = {}) {
    return new Promise((resolve, reject) => {
        const wss = new WebSocketServer({ port, host, maxPayload: 4096 })
        let queue = []
        const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg))
        const end = (match, winner, reason) => {
            if (match.over) return
            match.over = true; clearTimeout(match.timer)
            for (const p of match.players) {
                p.match = null
                send(p, { type: 'result', result: !winner ? 'draw' : p === winner ? 'win' : 'loss', reason })
            }
        }
        const other = ws => ws.match.players.find(p => p !== ws)
        const quit = ws => {
            queue = queue.filter(p => p !== ws)
            if (ws.match) end(ws.match, other(ws), 'left')
        }
        const begin = (a, b) => {
            const match = { players: [a, b], over: false }
            queue = queue.filter(p => p !== a && p !== b)
            // The problem suits the lower-rated player.
            const problem = pick((a.player.elo <= b.player.elo ? a : b).player.level).id
            match.timer = setTimeout(() => end(match, null, 'time'), seconds * 1000)
            for (const p of match.players) p.match = match
            for (const p of match.players) send(p, { type: 'found', opponent: { name: other(p).player.name, elo: other(p).player.elo }, problem, seconds })
        }
        // Everyone accepts opponents within 100 points, and further away the longer they wait.
        const range = p => 100 + (Date.now() - p.since) / 1000 * widen
        function pairUp() {
            for (const a of [...queue]) {
                if (a.match) continue
                const near = queue.filter(b => b !== a).map(b => [Math.abs(a.player.elo - b.player.elo), b])
                    .filter(([gap, b]) => gap <= Math.max(range(a), range(b))).sort((x, y) => x[0] - y[0])[0]
                if (near) begin(a, near[1])
            }
        }
        const looking = setInterval(pairUp, 500)
        wss.on('connection', ws => {
            ws.alive = true
            ws.on('pong', () => { ws.alive = true })
            ws.on('error', () => {})
            ws.on('close', () => quit(ws))
            ws.on('message', raw => {
                let m; try { m = JSON.parse(raw) } catch { return }
                if (!m || typeof m !== 'object') return
                if (m.type === 'join' && !ws.match && !queue.includes(ws)) {
                    ws.player = {
                        name: String(m.name || 'Player').slice(0, 30),
                        elo: Math.min(4000, Math.max(100, Math.round(Number(m.elo)) || 1200)),
                        level: String(m.level)
                    }
                    ws.since = Date.now(); queue.push(ws); pairUp()
                } else if (m.type === 'progress' && ws.match) {
                    send(other(ws), { type: 'opponent', passed: Number(m.passed) || 0, total: Number(m.total) || 0 })
                } else if (m.type === 'solved' && ws.match) end(ws.match, ws, 'solved')
                else if (m.type === 'leave') quit(ws)
            })
        })
        const beat = setInterval(() => wss.clients.forEach(ws => {
            if (!ws.alive) return ws.terminate()
            ws.alive = false; ws.ping()
        }), 15_000)
        wss.on('close', () => { clearInterval(beat); clearInterval(looking) })
        wss.once('error', e => { clearInterval(beat); clearInterval(looking); reject(e) })
        wss.once('listening', () => resolve({ port: wss.address().port, close: () => { wss.clients.forEach(c => c.terminate()); wss.close() } }))
    })
}

if (require.main === module) {
    const port = Number(process.env.PORT) || 4100
    startMatchServer({ port, host: process.env.HOST || '0.0.0.0' })
        .then(() => console.log(`CodeArena match server is running on port ${port}`))
        .catch(e => { console.error(e.message); process.exit(1) })
}
module.exports = { startMatchServer }

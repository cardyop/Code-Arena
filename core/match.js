// One player's side of a battle, against the practice bot or a real player.
const WebSocket = require('ws')
const { eloChange } = require('./store')
const { problems, byId, pick, publicProblem } = require('./problems')
const { judge } = require('./runner')

const BOT_MINUTES = { Easy: [4, 10], Medium: [9, 20], Hard: [15, 28] }

// The bot aims to finish around the player's own usual time, and eases off after losses.
function botSeconds(problem, history) {
    const [lo, hi] = BOT_MINUTES[problem.difficulty]
    const level = title => problems.find(p => p.title === title)?.difficulty
    const times = history.filter(m => m.solved && level(m.problem) === problem.difficulty).slice(0, 7).map(m => m.seconds).sort((a, b) => a - b)
    const bot = history.filter(m => m.is_bot), lastWin = bot.findIndex(m => m.result !== 'loss')
    const losses = Math.min(4, lastWin === -1 ? bot.length : lastWin)
    const usual = times.length ? times[times.length >> 1] * (0.9 + Math.random() * 0.35) : (lo + Math.random() * (hi - lo)) * 60
    return Math.min(1740, Math.max(45, usual * 1.25 ** losses))
}

class Match {
    constructor({ user, mode, server, store, emit, botDelay }) {
        Object.assign(this, { user, mode, server, store, emit, botDelay, timers: [], state: 'searching' })
    }
    start() {
        if (this.mode === 'bot') {
            const offset = Math.round((Math.random() - 0.5) * 120)
            this.timers.push(setTimeout(() => {
                const problem = pick(this.user.level)
                this.begin({ opponent: { name: 'Practice Bot', elo: this.user.elo + offset }, problem: problem.id, seconds: 1800 })
                const secs = this.botDelay ?? botSeconds(problem, this.store.stats(this.user.id).history)
                const total = problem.tests.length
                for (let k = 1; k < total; k++) this.timers.push(setTimeout(() => this.emit({ type: 'opponent', passed: k, total }), secs * (0.4 + 0.5 * k / total) * 1000))
                this.timers.push(setTimeout(() => this.finish('loss', 'solved'), secs * 1000))
                this.timers.push(setTimeout(() => this.finish('draw', 'time'), 1800_000))
            }, 1200))
            return
        }
        let ws
        try { ws = this.ws = new WebSocket(this.server, { handshakeTimeout: 6000 }) }
        catch { return this.fail('That server address is not valid.') }
        ws.on('open', () => this.send({ type: 'join', name: this.user.username, elo: this.user.elo, level: this.user.level }))
        ws.on('message', raw => {
            let m; try { m = JSON.parse(raw) } catch { return }
            if (m.type === 'found' && this.state === 'searching' && byId(m.problem)) this.begin(m)
            else if (m.type === 'opponent') this.emit({ type: 'opponent', passed: Number(m.passed), total: Number(m.total) })
            else if (m.type === 'result' && ['win', 'loss', 'draw'].includes(m.result)) this.finish(m.result, m.reason)
        })
        ws.on('error', () => this.fail('Could not reach the match server.'))
        ws.on('close', () => this.fail('The connection to the match server was lost. This match was not counted.'))
    }
    send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)) }
    begin({ opponent, problem, seconds }) {
        this.state = 'playing'; this.startedAt = Date.now(); this.problem = byId(problem)
        this.opponent = { name: String(opponent.name).slice(0, 30), elo: Number(opponent.elo) || 1200 }
        this.emit({ type: 'found', opponent: this.opponent, isBot: this.mode === 'bot', seconds: Number(seconds), problem: publicProblem(this.problem) })
    }
    async run(code, language, submit) {
        if (this.state !== 'playing') throw new Error('There is no match in progress.')
        const report = await judge(this.problem, code, language, submit ? undefined : this.problem.tests.slice(0, 1))
        if (submit && this.state === 'playing') {
            this.last = report
            this.send({ type: 'progress', passed: report.passed, total: report.total })
            if (report.passed === report.total) {
                this.store.markSolved(this.user.id, this.problem.id)
                if (this.mode === 'bot') this.finish('win', 'solved'); else this.send({ type: 'solved' })
            }
        }
        return report
    }
    finish(result, reason) {
        if (this.state !== 'playing') return
        this.state = 'over'
        const change = eloChange(this.user.elo, this.opponent.elo, { win: 1, draw: 0.5, loss: 0 }[result])
        const seconds = Math.round((Date.now() - this.startedAt) / 1000)
        this.store.recordMatch(this.user.id, { opponent: this.opponent.name, isBot: this.mode === 'bot', problem: this.problem.title, result, eloChange: change, seconds, solved: result === 'win' && reason === 'solved' })
        this.emit({ type: 'result', result, reason, eloChange: change, seconds, passed: this.last?.passed ?? 0, total: this.problem.tests.length, ms: this.last?.ms ?? null })
        this.cleanup()
    }
    fail(message) {
        if (this.state === 'over') return
        this.state = 'over'; this.cleanup(); this.emit({ type: 'error', message })
    }
    leave() {
        if (this.state === 'playing') this.finish('loss', 'left')
        this.state = 'over'; this.cleanup()
    }
    cleanup() { this.timers.forEach(clearTimeout); this.send({ type: 'leave' }); this.ws?.close() }
}
module.exports = { Match, botSeconds }

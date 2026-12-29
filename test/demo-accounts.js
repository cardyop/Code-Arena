// Adds one demo player for trying the app on this computer. Safe to run again.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { openStore } = require('../core/store')
const demo = { username: 'Player', email: 'player@example.com', password: 'player123' }
const dir = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'codearena')
fs.mkdirSync(dir, { recursive: true })
const store = openStore(path.join(dir, 'codearena.db'))
try { store.setLevel(store.signup(demo).id, 'beginner') } catch (e) { if (!/already registered/.test(e.message)) throw e }
const u = store.login(demo)
console.log(`Log in with ${u.email} / ${demo.password} (${u.level}, ${u.elo} ELO, skill test done: ${u.assessmentDone})`)
store.close()

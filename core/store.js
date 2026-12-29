// Accounts, projects and match history, kept in a private SQLite file on this computer.
const { DatabaseSync } = require('node:sqlite')
const crypto = require('node:crypto')

const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert']

const REVIEW_DAYS = [0, 1, 3, 7, 16] // after a miss, then after each right answer in a row
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0, O, 1 or I, which look alike

function hashPassword(password, salt = crypto.randomBytes(16)) {
    return salt.toString('hex') + ':' + crypto.scryptSync(password, salt, 64).toString('hex')
}
function checkPassword(password, stored) {
    const [salt, hash] = stored.split(':')
    return crypto.timingSafeEqual(crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'))
}

function openStore(file) {
    const db = new DatabaseSync(file)
    db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            username TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password TEXT NOT NULL,
            level TEXT NOT NULL DEFAULT 'beginner',
            assessment_done INTEGER NOT NULL DEFAULT 0,
            elo INTEGER NOT NULL DEFAULT 1200,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            name TEXT NOT NULL,
            dir TEXT NOT NULL,
            language TEXT NOT NULL,
            edited_at INTEGER NOT NULL,
            UNIQUE (user_id, dir)
        );
        CREATE TABLE IF NOT EXISTS matches (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            opponent TEXT NOT NULL,
            is_bot INTEGER NOT NULL,
            problem TEXT NOT NULL,
            result TEXT NOT NULL CHECK (result IN ('win','loss','draw')),
            elo_change INTEGER NOT NULL,
            seconds INTEGER NOT NULL,
            solved INTEGER NOT NULL,
            played_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS solved (
            user_id INTEGER NOT NULL REFERENCES users(id),
            problem TEXT NOT NULL,
            PRIMARY KEY (user_id, problem)
        );
        CREATE TABLE IF NOT EXISTS asked (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            question TEXT NOT NULL,
            asked_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS asked_by_user ON asked (user_id, id);
        -- Topics a player got wrong. Each right answer moves one to a longer wait.
        CREATE TABLE IF NOT EXISTS topics (
            user_id INTEGER NOT NULL REFERENCES users(id),
            topic TEXT NOT NULL,
            level TEXT NOT NULL,
            step INTEGER NOT NULL,
            due_at INTEGER NOT NULL,
            PRIMARY KEY (user_id, topic)
        );
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    // Added after the first version, so older databases need the column.
    if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'recovery')) db.exec('ALTER TABLE users ADD COLUMN recovery TEXT')
    if (!db.prepare('PRAGMA table_info(solved)').all().some(c => c.name === 'solved_at')) db.exec('ALTER TABLE solved ADD COLUMN solved_at INTEGER')
    const publicUser = u => u && {
        id: u.id, username: u.username, email: u.email, level: u.level,
        assessmentDone: !!u.assessment_done, elo: u.elo
    }
    const store = {
        signup({ username, email, password }) {
            username = String(username || '').trim(); email = String(email || '').trim(); password = String(password || '')
            if (!username || username.length > 30) throw new Error('Choose a username of up to 30 characters.')
            if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.')
            if (password.length < 8) throw new Error('Use a password of at least 8 characters.')
            if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new Error('That email is already registered.')
            const r = db.prepare('INSERT INTO users (username, email, password, created_at) VALUES (?, ?, ?, ?)')
                .run(username, email, hashPassword(password), Date.now())
            return store.user(Number(r.lastInsertRowid))
        },
        login({ email, password }) {
            const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim())
            if (!u || !checkPassword(String(password || ''), u.password)) throw new Error('Wrong email or password.')
            return publicUser(u)
        },
        changePassword(id, { oldPassword, newPassword }) {
            if (!checkPassword(String(oldPassword || ''), db.prepare('SELECT password FROM users WHERE id = ?').get(id).password)) throw new Error('The current password is not right.')
            if (String(newPassword || '').length < 8) throw new Error('Use a password of at least 8 characters.')
            db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(String(newPassword)), id)
        },
        // Shown once, so only its hash is kept.
        newRecoveryCode(id) {
            const code = [...crypto.randomBytes(16)].map(b => CODE_LETTERS[b % 32]).join('')
            db.prepare('UPDATE users SET recovery = ? WHERE id = ?').run(hashPassword(code), id)
            return code.match(/.{4}/g).join('-')
        },
        resetPassword({ email, code, newPassword }) {
            const u = db.prepare('SELECT id, recovery FROM users WHERE email = ?').get(String(email || '').trim())
            const typed = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
            if (!u?.recovery || !checkPassword(typed, u.recovery)) throw new Error('That email and recovery code do not match.')
            if (String(newPassword || '').length < 8) throw new Error('Use a password of at least 8 characters.')
            db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(String(newPassword)), u.id)
            return { user: store.user(u.id), code: store.newRecoveryCode(u.id) }
        },
        checkPassword(id, password) {
            if (!checkPassword(String(password || ''), db.prepare('SELECT password FROM users WHERE id = ?').get(id).password)) throw new Error('That password is not right.')
        },
        recordTopic(uid, topic, level, right, now = Date.now()) {
            const row = db.prepare('SELECT step FROM topics WHERE user_id = ? AND topic = ?').get(uid, topic)
            if (right && !row) return
            const step = right ? row.step + 1 : 0
            if (step >= REVIEW_DAYS.length) db.prepare('DELETE FROM topics WHERE user_id = ? AND topic = ?').run(uid, topic)
            else db.prepare(`INSERT INTO topics VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (user_id, topic) DO UPDATE SET level = excluded.level, step = excluded.step, due_at = excluded.due_at`).run(uid, topic, level, step, now + REVIEW_DAYS[step] * 86_400_000)
        },
        dueTopic: (uid, now = Date.now()) => db.prepare('SELECT topic, level FROM topics WHERE user_id = ? AND due_at <= ? ORDER BY due_at LIMIT 1').get(uid, now) ?? null,
        topics: uid => db.prepare('SELECT topic FROM topics WHERE user_id = ? ORDER BY step, due_at').all(uid).map(r => r.topic),
        user: id => publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)),
        setLevel(id, level) {
            if (!LEVELS.includes(level)) throw new Error('Unknown level.')
            db.prepare('UPDATE users SET level = ?, assessment_done = 1 WHERE id = ?').run(level, id)
        },
        projects: uid => db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY edited_at DESC').all(uid).map(p => ({ ...p })),
        project: (uid, id) => db.prepare('SELECT * FROM projects WHERE user_id = ? AND id = ?').get(uid, id),
        addProject(uid, { name, dir, language }) {
            db.prepare(`INSERT INTO projects (user_id, name, dir, language, edited_at) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (user_id, dir) DO UPDATE SET edited_at = excluded.edited_at`).run(uid, name, dir, language, Date.now())
            return db.prepare('SELECT id FROM projects WHERE user_id = ? AND dir = ?').get(uid, dir).id
        },
        touchProject: (uid, id) => db.prepare('UPDATE projects SET edited_at = ? WHERE user_id = ? AND id = ?').run(Date.now(), uid, id),
        // Only takes the project off the list. The files stay on disk.
        removeProject: (uid, id) => db.prepare('DELETE FROM projects WHERE user_id = ? AND id = ?').run(uid, id),
        recordMatch(uid, m) {
            db.exec('BEGIN')
            try {
                db.prepare(`INSERT INTO matches (user_id, opponent, is_bot, problem, result, elo_change, seconds, solved, played_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(uid, m.opponent, m.isBot ? 1 : 0, m.problem, m.result, m.eloChange, m.seconds, m.solved ? 1 : 0, Date.now())
                db.prepare('UPDATE users SET elo = MAX(100, elo + ?) WHERE id = ?').run(m.eloChange, uid)
                db.exec('COMMIT')
            } catch (e) { db.exec('ROLLBACK'); throw e }
        },
        // Every question a player has been shown, newest first, so none is asked twice.
        asked: uid => db.prepare('SELECT question FROM asked WHERE user_id = ? ORDER BY id DESC').all(uid).map(r => r.question),
        addAsked: (uid, question) => db.prepare('INSERT INTO asked (user_id, question, asked_at) VALUES (?, ?, ?)').run(uid, question, Date.now()),
        markSolved: (uid, problem) => db.prepare('INSERT OR IGNORE INTO solved (user_id, problem, solved_at) VALUES (?, ?, ?)').run(uid, problem, Date.now()),
        // What the home page shows: activity for each local day, days in a row, and how the rating moved.
        progress(uid, now = new Date()) {
            const days = {}
            for (const [table, column] of [['asked', 'asked_at'], ['matches', 'played_at'], ['solved', 'solved_at']]) {
                for (const r of db.prepare(`SELECT date(${column} / 1000, 'unixepoch', 'localtime') AS day, COUNT(*) AS n FROM ${table} WHERE user_id = ? AND ${column} IS NOT NULL GROUP BY day`).all(uid)) days[r.day] = (days[r.day] || 0) + r.n
            }
            const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
            if (!days[key(d)]) d.setDate(d.getDate() - 1) // today still counts until it is over
            let streak = 0
            while (days[key(d)]) { streak++; d.setDate(d.getDate() - 1) }
            let elo = store.user(uid).elo
            const ratings = [elo]
            for (const m of db.prepare('SELECT elo_change FROM matches WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(uid)) ratings.unshift(elo -= m.elo_change)
            return { days, streak, ratings }
        },
        deleteUser(uid) {
            db.exec('BEGIN')
            try {
                for (const table of ['projects', 'matches', 'solved', 'asked', 'topics']) db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(uid)
                db.prepare("DELETE FROM settings WHERE key IN ('editor:' || ?, 'guide:' || ?)").run(String(uid), String(uid))
                db.prepare('DELETE FROM users WHERE id = ?').run(uid)
                db.exec('COMMIT')
            } catch (e) { db.exec('ROLLBACK'); throw e }
        },
        stats(uid) {
            const matches = db.prepare('SELECT * FROM matches WHERE user_id = ? ORDER BY id DESC').all(uid).map(m => ({ ...m }))
            const wins = matches.filter(m => m.result === 'win')
            return {
                elo: store.user(uid).elo, history: matches.slice(0, 30), wins: wins.length,
                losses: matches.filter(m => m.result === 'loss').length,
                bestSeconds: wins.some(m => m.solved) ? Math.min(...wins.filter(m => m.solved).map(m => m.seconds)) : null,
                solved: db.prepare('SELECT problem FROM solved WHERE user_id = ?').all(uid).map(r => r.problem)
            }
        },
        getSetting: k => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? null,
        setSetting(k, v) {
            if (v === null) db.prepare('DELETE FROM settings WHERE key = ?').run(k)
            else db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(k, String(v))
        },
        close: () => db.close()
    }
    return store
}

// Standard ELO with K = 32. score: 1 win, 0.5 draw, 0 loss.
const eloChange = (mine, theirs, score) => Math.round(32 * (score - 1 / (1 + 10 ** ((theirs - mine) / 400))))

module.exports = { openStore, eloChange, LEVELS }

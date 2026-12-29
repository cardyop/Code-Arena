// Everyday Git for one project folder. Pushing and pulling are left to the terminal, where Git can ask for a login.
const { execFile } = require('node:child_process')

function git(cwd, args, { ok = [0] } = {}) {
    return new Promise((resolve, reject) => {
        // Turned off because a downloaded project could use them to run programs just by being looked at.
        const safe = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'color.ui=false']
        execFile('git', [...safe, ...args], { cwd, maxBuffer: 20_000_000, timeout: 20_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', LC_ALL: 'C.UTF-8' } }, (e, out, err) => {
            if (e?.code === 'ENOENT') return reject(new Error('Git is not installed on this computer.'))
            if (e && !ok.includes(e.code)) return reject(new Error(err.trim().split('\n').slice(0, 4).join('\n') || e.message))
            resolve(out)
        })
    })
}
const WORDS = { M: 'changed', A: 'new', D: 'deleted', R: 'renamed', C: 'copied', T: 'changed', U: 'conflict', '?': 'new' }

async function status(cwd) {
    const prefix = await git(cwd, ['rev-parse', '--show-prefix']).then(s => s.trim(), e => { if (/not installed/.test(e.message)) throw e; return null })
    if (prefix === null) return { repo: false }
    const [raw, branch, log, branches] = await Promise.all([
        git(cwd, ['status', '--porcelain=v1', '-z', '-uall', '--', '.']), git(cwd, ['symbolic-ref', '--short', '-q', 'HEAD'], { ok: [0, 1] }),
        git(cwd, ['log', '-15', '--format=%h%x1f%s%x1f%an%x1f%ar'], { ok: [0, 128] }), git(cwd, ['branch', '--format=%(refname:short)'])
    ])
    const staged = [], changed = [], parts = raw.split('\0')
    for (let i = 0; i < parts.length; i++) {
        if (!parts[i]) continue
        const [x, y] = parts[i], full = parts[i].slice(3), name = full.startsWith(prefix) ? full.slice(prefix.length) : full
        if (x === 'R' || x === 'C') i++ // the old name follows
        const conflict = x === 'U' || y === 'U' || (x === y && 'AD'.includes(x))
        if (conflict) changed.push({ name, state: 'conflict' })
        else {
            if (x !== ' ' && x !== '?') staged.push({ name, state: WORDS[x] })
            if (y !== ' ') changed.push({ name, state: WORDS[y] })
        }
    }
    return {
        repo: true, branch: branch.trim() || 'no branch', branches: branches.split('\n').filter(b => b && !b.startsWith('(')), staged, changed,
        log: log.split('\n').filter(Boolean).map(l => { const [hash, subject, author, when] = l.split('\x1f'); return { hash, subject, author, when } })
    }
}
const hasCommits = cwd => git(cwd, ['rev-parse', '-q', '--verify', 'HEAD']).then(() => true, () => false)
const actions = {
    status,
    init: cwd => git(cwd, ['init', '-b', 'main']),
    stage: (cwd, { name }) => git(cwd, ['add', '-A', '--', name || '.']),
    unstage: async (cwd, { name }) => await hasCommits(cwd) ? git(cwd, ['reset', '-q', 'HEAD', '--', name || '.']) : git(cwd, ['rm', '-r', '-q', '--cached', '--', name || '.']),
    commit(cwd, { message }) {
        if (!String(message || '').trim()) throw new Error('Write a short message about what you changed.')
        return git(cwd, ['commit', '-m', String(message).trim()]).catch(e => { throw /tell me who you are|empty ident/i.test(e.message) ? new Error('Git needs your name first. In the terminal, run: git config --global user.name "Your Name" and git config --global user.email "you@example.com"') : e })
    },
    discard: (cwd, { name }) => git(cwd, ['checkout', '--', name]),
    before: (cwd, { name, staged }) => git(cwd, ['show', (staged ? 'HEAD' : '') + ':./' + name], { ok: [0, 128] }),
    staged: (cwd, { name }) => git(cwd, ['show', ':./' + name], { ok: [0, 128] }),
    async switch(cwd, { branch, create }) {
        branch = String(branch || '').trim()
        await git(cwd, ['check-ref-format', '--branch', branch]).catch(() => { throw new Error('That is not a valid branch name.') })
        return git(cwd, ['switch', ...(create ? ['-c'] : []), branch])
    }
}
module.exports = { actions }

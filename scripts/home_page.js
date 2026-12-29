const LANG = { python: 'Python', javascript: 'JavaScript', cpp: 'C++' }
const openProject = id => { window.location.href = 'editor_main.html?id=' + id }
function ago(t) {
    const m = Math.floor((Date.now() - t) / 60000), f = (n, w) => `${n} ${w}${n === 1 ? '' : 's'} ago`
    return m < 1 ? 'just now' : m < 60 ? f(m, 'minute') : m < 1440 ? f(Math.floor(m / 60), 'hour') : f(Math.floor(m / 1440), 'day')
}
async function loadProjects() {
    const projects = await call('projects')
    $('projectList').replaceChildren(...projects.map(p => {
        const remove = el('button', { className: 'btn quiet', textContent: 'Remove' })
        remove.onclick = () => popup({ title: 'Remove this project?', text: `"${p.name}" will leave this list. Its files stay in ${p.dir}`, ok: 'Remove', onOk: async () => { await call('removeProject', p.id); loadProjects() } })
        return el('div', {}, el('button', { className: 'open', onclick: () => openProject(p.id) }, svg('folder'), el('b', { textContent: p.name }), el('span', { className: 'dim', textContent: `${LANG[p.language] || p.language}, edited ${ago(p.edited_at)}` })), remove)
    }))
    if (!projects.length) $('projectList').append(el('p', { className: 'empty', textContent: 'No projects yet. Start a new project to write and run your own programs.' }))
}
const newProject = () => popup({
    title: 'New project', ok: 'Create project', fields: [{ placeholder: 'Project name' }, { options: Object.entries(LANG) }],
    onOk: async (name, language) => openProject(await call('createProject', { name, language }))
})
$('new-project-btn').onclick = newProject
$('openFolderBtn').onclick = async () => { try { const id = await call('openFolder'); if (id) openProject(id) } catch (e) { say(e.message, 'error') } }
$('pvpBtn').onclick = () => { window.location.href = 'pvp.html?mode=online' }
$('botBtn').onclick = () => { window.location.href = 'pvp.html?mode=bot' }
$('allProblems').onclick = () => go('practice')

// One square for each day, oldest week first, ending today.
function drawDays(days) {
    const today = new Date(), start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - 15 * 7), boxes = []
    let active = 0
    for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, n = days[key] || 0
        if (n) active++
        const box = el('i', { title: `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: ${n ? n + (n === 1 ? ' activity' : ' activities') : 'nothing yet'}` })
        box.dataset.n = n === 0 ? 0 : n < 5 ? 1 : n < 15 ? 2 : 3; boxes.push(box)
    }
    $('days').replaceChildren(...boxes); $('days').setAttribute('aria-label', `Active on ${active} of the last ${boxes.length} days`)
}
function drawSpark(ratings) {
    const all = ratings.length > 1 ? ratings : [ratings[0], ratings[0]], low = Math.min(...all), span = Math.max(40, Math.max(...all) - low)
    const at = all.map((r, i) => [4 + i / (all.length - 1) * 120, 38 - (r - low) / span * 32]), NS = 'http://www.w3.org/2000/svg', line = document.createElementNS(NS, 'path'), dot = document.createElementNS(NS, 'circle')
    line.setAttribute('d', 'M' + at.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L')); dot.setAttribute('cx', at.at(-1)[0]); dot.setAttribute('cy', at.at(-1)[1]); dot.setAttribute('r', 3.5)
    $('spark').replaceChildren(line, dot)
}
guard().then(async user => {
    const h = new Date().getHours(), rank = rankOf(user.elo), next = RANKS[rank + 1]
    $('welcome').textContent = `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${user.username}`
    $('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    $('homeElo').textContent = user.elo
    $('homeRank').textContent = next ? `${RANKS[rank][0]}. ${next[1] - user.elo} points to ${next[0]}.` : 'Grandmaster. The top rank.'
    const [{ list, solved }, p, projects] = await Promise.all([call('problems'), call('progress'), call('projects')]), todo = list.find(x => !solved.includes(x.id))
    $('streak').replaceChildren(...(p.streak ? [svg('streak'), `${p.streak}-day streak`] : []))
    $('nextProblem').textContent = todo ? todo.title : 'Every problem solved'
    $('nextDesc').textContent = todo ? `${todo.difficulty}. ${todo.desc}` : 'Go back to any problem and try to solve it a faster way.'
    if (!todo) $('practiceBtn').textContent = 'Practise again'
    $('practiceBtn').onclick = () => { window.location.href = 'practice.html' + (todo ? '?id=' + todo.id : '') }
    drawSpark(p.ratings); drawDays(p.days)
    $('solvedText').textContent = `${solved.length} of ${list.length} problems solved`
    $('solvedBy').replaceChildren(...['Easy', 'Medium', 'Hard'].map(level => {
        const all = list.filter(x => x.difficulty === level), n = all.filter(x => solved.includes(x.id)).length, fill = el('i')
        fill.style.width = n / all.length * 100 + '%'
        return el('div', {}, el('span', { textContent: level }), el('div', { className: 'bar' }, fill), el('span', { className: 'num dim', textContent: `${n}/${all.length}` }))
    }))
    $('topics').classList.toggle('hidden', !p.topics.length)
    $('topics').textContent = `Topics that will come back until you know them: ${p.topics.slice(0, 5).join(', ')}${p.topics.length > 5 ? ` and ${p.topics.length - 5} more` : ''}.`
    const steps = [['Solve your first problem', solved.length > 0, () => $('practiceBtn').click()], ['Play a match against the bot', p.ratings.length > 1, () => $('botBtn').click()], ['Start a project of your own', projects.length > 0, newProject]]
    $('guide').classList.toggle('hidden', p.guideHidden || steps.every(s => s[1]))
    $('guideList').replaceChildren(...steps.map(([text, done, act]) => el('li', {}, el('button', { className: done ? 'done' : '', onclick: act }, svg(done ? 'done' : 'todo'), text))))
    loadProjects()
    document.body.dataset.ready = '1'
})
$('guideClose').onclick = async () => { await call('hideGuide'); $('guide').classList.add('hidden') }

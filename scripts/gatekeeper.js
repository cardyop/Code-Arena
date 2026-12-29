const options = [...document.querySelectorAll('.option')]
let selected = null, busy = true, answered = false

async function load() {
    busy = true; selected = null; answered = false
    $('submitBtn').disabled = $('hintBtn').disabled = true
    options.forEach(o => { o.className = 'option'; o.querySelector('.option-text').textContent = '' })
    showQuestion('Writing a new question for you'); $('source').textContent = ''; say('')
    try {
        const q = await call('question')
        showQuestion(q.question)
        $('source').textContent = q.again ? `You missed ${q.topic} before, so it is back.` : q.source === 'AI' ? 'Written for you by AI' : ''
        options.forEach((o, i) => { o.querySelector('.option-text').textContent = q.options[i] })
        $('submitText').textContent = 'Open the gate'
        busy = false
    } catch (e) { say(e.message, 'error'); $('submitText').textContent = 'Try again'; answered = true; busy = false }
    $('submitBtn').disabled = $('hintBtn').disabled = false
}
options.forEach(o => {
    o.onclick = () => {
        if (busy || answered) return
        options.forEach(x => x.classList.remove('selected'))
        o.classList.add('selected'); selected = o
    }
})
$('submitBtn').onclick = async () => {
    if (busy) return
    if (answered) return load()
    if (!selected) return say('Choose an answer first.', 'error')
    busy = true
    const r = await call('answer', { letter: selected.dataset.option, gate: true })
    selected.classList.add(r.right ? 'correct' : 'wrong')
    if (r.right) {
        say('Correct.', 'success')
        setTimeout(() => document.body.classList.add('open'), 350)
        return setTimeout(() => go('home_page'), 1050)
    }
    options.find(o => o.dataset.option === r.correct).classList.add('correct')
    say(`The right answer was ${r.correct}. ${r.explanation}`, 'error')
    $('submitText').textContent = 'Next question'
    answered = true; busy = false
}
$('hintBtn').onclick = () => { if (!busy) load() }

guard(false).then(async user => {
    if (!user.assessmentDone) return go('assessment')
    const h = new Date().getHours()
    $('greetingText').textContent = `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${user.username}. Answer this to get in.`
    $('difficulty').textContent = user.level
    load()
})

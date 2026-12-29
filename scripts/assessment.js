const TOTAL = 10
const LEVELS = {
    beginner: { count: 3, desc: 'We will build up from the basics.' },
    intermediate: { count: 3, desc: 'You know the basics well.' },
    advanced: { count: 3, desc: 'You have strong coding skills.' },
    expert: { count: 1, desc: 'You will face the hardest problems.' }
}
const levelAt = i => i < 3 ? 'beginner' : i < 6 ? 'intermediate' : i < 9 ? 'advanced' : 'expert'
const scores = { beginner: 0, intermediate: 0, advanced: 0, expert: 0 }
const options = [...document.querySelectorAll('.option')]
let index = 0, answered = true

const show = id => ['introScreen', 'loadingScreen', 'questionScreen', 'resultScreen'].forEach(s => $(s).classList.toggle('hidden', s !== id))

async function load() {
    show('loadingScreen')
    $('levelIndicator').textContent = levelAt(index)
    $('progressFill').style.width = index / TOTAL * 100 + '%'
    $('progressText').textContent = `Question ${index + 1} of ${TOTAL}`
    const q = await call('question', levelAt(index))
    $('topicBadge').textContent = q.source === 'AI' ? 'Written for you by AI' : ''
    showQuestion(q.question)
    options.forEach((o, i) => { o.className = 'option'; o.querySelector('.option-text').textContent = q.options[i] })
    say(''); $('nextBtn').classList.add('hidden')
    answered = false
    show('questionScreen')
}
options.forEach(o => {
    o.onclick = async () => {
        if (answered) return
        answered = true
        const r = await call('answer', { letter: o.dataset.option })
        o.classList.add(r.right ? 'correct' : 'wrong')
        if (r.right) scores[levelAt(index)]++
        else options.find(x => x.dataset.option === r.correct).classList.add('correct')
        say((r.right ? 'Correct. ' : `The right answer was ${r.correct}. `) + r.explanation, r.right ? 'success' : 'error')
        $('nextBtn').classList.remove('hidden')
    }
})
$('nextBtn').onclick = () => { index++; index < TOTAL ? load() : finish() }

async function finish() {
    const level = scores.expert && scores.advanced >= 2 ? 'expert' : scores.advanced >= 2 ? 'advanced' : scores.intermediate >= 2 ? 'intermediate' : 'beginner'
    $('progressFill').style.width = '100%'
    $('resultLevel').textContent = level
    $('resultDesc').textContent = LEVELS[level].desc
    $('scoreNumber').textContent = Object.values(scores).reduce((a, b) => a + b) + '/' + TOTAL
    for (const k in scores) $(k + 'Score').textContent = `${scores[k]}/${LEVELS[k].count}`
    await call('setLevel', level)
    show('resultScreen')
}
$('startBtn').onclick = () => go('gatekeeper')
guard(false).then(() => { $('beginBtn').onclick = load; $('skipBtn').onclick = async () => { await call('setLevel', 'beginner'); go('gatekeeper') } })

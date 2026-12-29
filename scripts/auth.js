const tab = login => {
    $('loginTab').classList.toggle('active', login); $('signupTab').classList.toggle('active', !login)
    $('resetForm').classList.add('hidden'); $('loginForm').classList.toggle('hidden', !login); $('signupForm').classList.toggle('hidden', login)
    say('')
}
$('loginTab').onclick = () => tab(true)
$('signupTab').onclick = () => tab(false)

async function login() {
    try {
        const u = await call('login', { email: $('loginEmail').value, password: $('loginPassword').value, remember: $('rememberMe').checked })
        go(u.assessmentDone ? 'gatekeeper' : 'assessment')
    } catch (e) { say(e.message, 'error') }
}
async function signup() {
    try {
        say('')
        const { recovery } = await call('signup', { username: $('signupUsername').value, email: $('signupEmail').value, password: $('signupPassword').value })
        showRecovery(recovery, () => go('assessment'))
    } catch (e) { say(e.message, 'error') }
}
$('loginBtn').onclick = login
$('signupBtn').onclick = signup
$('loginForm').onkeydown = e => { if (e.key === 'Enter' && e.target.type !== 'checkbox') login() }
$('signupForm').onkeydown = e => { if (e.key === 'Enter') signup() }
$('forgotBtn').onclick = () => { $('loginForm').classList.add('hidden'); $('resetForm').classList.remove('hidden'); $('resetEmail').value = $('loginEmail').value; say(''); $('resetEmail').focus() }
$('resetBtn').onclick = async () => {
    try {
        const { recovery } = await call('resetPassword', { email: $('resetEmail').value, code: $('resetCode').value, newPassword: $('resetPassword').value })
        showRecovery(recovery, () => go('gatekeeper'))
    } catch (e) { say(e.message, 'error') }
}
$('resetForm').onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') $('resetBtn').click() }

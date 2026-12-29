$('logoutBtn').onclick = async () => { await call('logout'); go('auth') }
$('retakeBtn').onclick = () => go('assessment')
async function load() {
    const s = await call('settings')
    $('serverUrl').value = s.server; $('about').textContent = `CodeArena ${s.version}`
    for (const b of $('themePick').children) b.setAttribute('aria-pressed', b.dataset.theme === s.theme)
}
const doing = (btn, fn, done) => {
    $(btn).onclick = async () => {
        $(btn).disabled = true; say('Working...')
        try { await fn(); await load(); say(done, 'success') } catch (e) { say(e.message, 'error') }
        $(btn).disabled = false
    }
}
doing('saveServer', () => call('saveServer', $('serverUrl').value.trim()), 'Address saved.')
doing('savePassword', async () => { await call('changePassword', { oldPassword: $('oldPassword').value, newPassword: $('newPassword').value }); $('oldPassword').value = $('newPassword').value = '' }, 'Password changed.')
guard().then(u => { $('account').textContent = `${u.username}, ${u.email}. Level: ${u.level}. Rating: ${u.elo}.`; load() })
$('recoveryBtn').onclick = () => popup({
    title: 'Make a new recovery code', fields: [{ type: 'password', placeholder: 'Your password' }], ok: 'Make code',
    onOk: async password => { const code = await call('recoveryCode', password); setTimeout(() => showRecovery(code)) }
})
for (const b of $('themePick').children) b.onclick = async () => { await call('setTheme', b.dataset.theme); load() }
$('exportBtn').onclick = async () => { try { if (await call('exportData')) say('A copy of your data was saved.', 'success') } catch (e) { say(e.message, 'error') } }
$('deleteBtn').onclick = () => popup({
    title: 'Delete your account?', text: 'Your rating, matches and progress are erased and cannot be brought back. Your project files stay on this computer.', fields: [{ type: 'password', placeholder: 'Your password' }], ok: 'Delete my account',
    onOk: async password => { await call('deleteAccount', password); go('auth') }
})

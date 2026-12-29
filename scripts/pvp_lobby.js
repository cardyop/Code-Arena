$('startPvpBtn').onclick = () => { window.location.href = 'pvp.html?mode=online' }
$('startBotBtn').onclick = () => { window.location.href = 'pvp.html?mode=bot' }

guard().then(async () => {
    const s = await call('stats'), played = s.wins + s.losses
    $('totalWins').textContent = s.wins; $('totalLosses').textContent = s.losses
    $('winsLabel').textContent = s.wins === 1 ? 'win' : 'wins'; $('lossesLabel').textContent = s.losses === 1 ? 'loss' : 'losses'
    // The line sits where your record puts it.
    const share = played ? s.wins / played * 100 : 50
    document.querySelector('.record .you').style.setProperty('--share', share); document.querySelector('.record .rival').style.setProperty('--share', 100 - share)
    const i = rankOf(s.elo), next = RANKS[i + 1], from = i ? RANKS[i][1] : 1000
    $('eloNumber').textContent = s.elo; $('rankBadge').textContent = RANKS[i][0]
    $('rankTo').textContent = next ? `${next[1] - s.elo} points to ${next[0]}` : 'The top rank'
    const part = next ? Math.max(4, Math.min(100, (s.elo - from) / (next[1] - from) * 100)) : 100
    $('ladder').replaceChildren(...RANKS.map((r, n) => { const step = el('i', { title: r[0] }); step.style.setProperty('--fill', (n < i ? 100 : n === i ? part : 0) + '%'); return step }))
    $('bestTime').textContent = s.bestSeconds === null ? 'None yet' : mmss(s.bestSeconds)
    $('solvedCount').textContent = s.solved.length
    if (s.history.length) $('historyList').replaceChildren(...s.history.map(h => el('div', {},
        el('span', { className: 'tag ' + h.result, textContent: { win: 'Win', loss: 'Loss', draw: 'Draw' }[h.result] }),
        el('span', { className: 'grow' }, el('b', { textContent: h.opponent }), ` on ${h.problem}`),
        el('span', { className: 'num', textContent: h.is_bot && !h.elo_change ? 'Unrated' : (h.elo_change >= 0 ? '+' : '') + h.elo_change }))))
    else $('historyList').append(el('p', { className: 'dim', textContent: 'No matches yet. Play the bot to warm up.' }))
})

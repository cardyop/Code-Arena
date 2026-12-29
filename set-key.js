// For the owner: checks a Groq key and saves it in .env. Run with: npm run set-key
const fs = require('node:fs'), readline = require('node:readline')
const { FILE } = require('./core/config'), { chat, question } = require('./core/ai')
function askHidden(prompt) {
    return new Promise(resolve => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
        process.stdout.write(prompt)
        rl._writeToOutput = () => {} // the key is not shown while it is typed or pasted
        rl.on('SIGINT', () => process.exit(1))
        rl.question('', a => { rl.close(); process.stdout.write('\n'); resolve(a.trim()) })
    })
}
async function main() {
    console.log('\n  CodeArena: connect the Groq AI\n\n  1. Open https://console.groq.com/keys and sign in\n  2. Click "Create API Key" and copy the key (it starts with gsk_)\n  3. Paste it here with Ctrl+Shift+V and press Enter. It stays hidden.\n')
    for (;;) {
        const key = await askHidden('  Groq key: ')
        if (!key) continue
        if (key.startsWith('xai-')) { console.log('  That is a Grok key from x.ai. You need one from console.groq.com\n'); continue }
        console.log('  Checking...')
        try { await chat({ key }, [{ role: 'user', content: 'Reply with OK' }], { maxTokens: 500 }) } catch (e) { console.log(`  ❌ ${e.message}\n`); continue }
        const old = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8').split('\n').filter(l => l.trim() && !/^\s*GROQ_API_KEY\s*=/.test(l)) : []
        fs.writeFileSync(FILE, [...old, `GROQ_API_KEY=${key}`, ''].join('\n'), { mode: 0o600 }); fs.chmodSync(FILE, 0o600)
        console.log('  ✅ The key works and is saved. Asking for a first question...\n')
        const q = await question({ key }, 'beginner')
        console.log(q.source === 'AI' ? `  🤖 ${q.question}\n${q.options.map((o, i) => `     ${'ABCD'[i]}) ${o}`).join('\n')}\n\n  Done. CodeArena now writes a new question every time.` : `  The key is saved, but no question came back: ${q.reason}`)
        return
    }
}
main()

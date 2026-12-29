// The owner's private settings, read from the .env file, which is never uploaded to GitHub.
const fs = require('node:fs'), path = require('node:path'), { parseEnv } = require('node:util')
const FILE = process.env.CODEARENA_ENV || path.join(__dirname, '..', '.env')
function ai() {
    let file = {}
    try { file = parseEnv(fs.readFileSync(FILE, 'utf8')) } catch { /* no file yet */ }
    return { key: process.env.GROQ_API_KEY || file.GROQ_API_KEY || null, model: file.GROQ_MODEL || undefined }
}
module.exports = { ai, FILE }

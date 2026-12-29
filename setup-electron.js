// Electron's own installer can leave its folder half empty on very new Node versions.
// This unpacks the same download, after checking it against Electron's published checksum.
const { execFileSync } = require('node:child_process'), crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path')
const dir = path.dirname(require.resolve('electron/package.json')), exe = process.platform === 'linux' && 'electron'
if (!exe || fs.existsSync(path.join(dir, 'dist', exe))) process.exit(0)
const { version } = require('electron/package.json'), name = `electron-v${version}-linux-${process.arch}.zip`
const cache = path.join(process.env.XDG_CACHE_HOME || path.join(require('node:os').homedir(), '.cache'), 'electron')
const zip = fs.existsSync(cache) && fs.readdirSync(cache, { recursive: true }).map(f => path.join(cache, f)).find(f => path.basename(f) === name)
if (!zip) { console.error(`${name} has not been downloaded yet. Run: node node_modules/electron/install.js`); process.exit(1) }
const sum = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
if (require('electron/checksums.json')[name] !== sum) { console.error('The Electron download is damaged.'); process.exit(1) }
execFileSync('unzip', ['-q', '-o', zip, '-d', path.join(dir, 'dist')])
fs.writeFileSync(path.join(dir, 'path.txt'), exe)

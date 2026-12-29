# CodeArena

A desktop app for learning to code by competing. Two players get the same problem and the same clock, and the first to pass every test wins.

## What it does

- **GateKeeper**: answer a coding question to get in. AI writes a new one each time, checks its own answer, and never repeats a question to the same player. Topics you miss come back until you know them.
- **Skill test**: ten questions that set your starting level.
- **Battle**: 1v1 against another player, with ELO ratings from Bronze to Grandmaster, or an unrated match against a practice bot. A player who loses connection has 30 seconds to come back before it counts as a loss.
- **Practice**: 40 problems in Python or JavaScript, with hints based on your own code and a review when you solve one.
- **Editor**: your code on one side, the program's answer on the other. Python, JavaScript and C++, with a step-by-step debugger (Python and JavaScript), terminal, Git changes and history, split view, search and replace in every file, live error checks, outline, snippets, three colour themes and an AI mentor that guides you without handing over the answer.
- **Progress**: a daily streak, an activity calendar, your rating over time and problems solved by difficulty.
- **Light and dark mode**, and full control of your data: save a copy or delete your account at any time.

## Run it

You need Node.js 24 or newer, Python 3, and g++ for C++ projects.

```bash
npm install
node node_modules/electron/install.js
npm start
```

| Command | What it does |
|---|---|
| `npm run set-key` | Checks and saves your Groq key in `.env` (never uploaded) |
| `npm run demo` | Adds a player to test with |
| `npm run player2` | Opens a second player on the same computer |
| `npm run server` | Runs a match server other computers on your network can join |
| `npm test` | Tests the core features |
| `npm run test:app` | Clicks through the whole app in a hidden window |

Without a Groq key the app still works: it uses built-in questions and hints, and the mentor and reviews are off.

`npm run dist` builds the Linux app into `release/`, and `npm run dist:win` builds a Windows zip. It never includes your `.env`.

## How it is built

| Folder | Contents |
|---|---|
| `index.js`, `preload.js` | The app window and the only actions screens may ask for |
| `core/` | Accounts, running code, problems, matches and AI |
| `pages/`, `scripts/`, `styles/` | The screens |
| `test/` | Tests |
| `backend/` | The first version's login server. The app no longer uses it |

Electron, Monaco Editor, SQLite, WebSockets and Groq (`openai/gpt-oss-120b`).

## Known limits

- Accounts and ratings live on each computer. There is no online account server yet.
- The match server trusts each player's app to report its result, so it is not cheat-proof.
- Do not share a copy of the app with your `.env` file inside it. The AI calls need to move to a server first.

# 🚀 CodeArena

**CodeArena** is a desktop coding platform built with **Electron** that combines a **VS Code-inspired editor**, **AI-powered learning**, and **competitive 1v1 coding battles** into one experience.

Its goal is simple:

> **Help developers learn deeply, practice consistently, and never forget what they learn.**

---

# ✨ Features

## 🔐 GateKeeper

Every coding session begins with a challenge.

Before accessing the editor, users must answer an **AI-generated coding question** correctly. Questions are generated dynamically using **Groq AI (Llama 3.1)**, ensuring every session starts by engaging your problem-solving skills.

---

## 🧠 Smart Skill Assessment

On first signup, CodeArena evaluates your coding knowledge with **10 AI-generated multiple-choice questions**.

The assessment gradually increases in difficulty to accurately determine your skill level:

* 🟢 Beginner
* 🔵 Intermediate
* 🟣 Advanced
* 🔴 Expert

This allows the platform to personalize future learning and challenges.

---

## 🏠 Home Dashboard

A clean dashboard providing quick access to:

* Recent projects
* Continue coding
* Battle history
* Quick actions
* Navigation across the platform

---

## 💻 Code Editor

A lightweight editor inspired by **Visual Studio Code**, featuring:

* 📂 File Explorer
* 📝 Multiple file support
* ▶️ Output panel
* 🌐 Language selector
* 📁 Project management
* 🎨 Familiar VS Code-style interface

---

## ⚔️ Real-Time 1v1 Coding Battles

Compete against other programmers in head-to-head coding matches.

Features include:

* Real-time battles
* ELO rating system
* Match history
* Performance statistics
* Local player profiles

Win matches to climb the leaderboard and prove your coding skills.

---

## 🏆 Competitive Ranking System

Progress through competitive ranks:

🥉 Bronze → 🥈 Silver → 🥇 Gold → 💎 Diamond → 👑 Grandmaster

Every victory increases your ELO. Every defeat costs ELO, making each battle meaningful.

---

## 🤖 AI-Powered Learning

CodeArena isn't just a code editor—it acts as your personal mentor.

Future AI features include:

* Socratic teaching
* Personalized hints
* Concept explanations
* Adaptive coding exercises
* AI-generated challenges

---

## 🔐 Authentication

Secure authentication options include:

* Email & Password
* Google OAuth
* GitHub OAuth
* Remember Me functionality

---

# 🛠️ Tech Stack

| Layer               | Technology                   |
| ------------------- | ---------------------------- |
| Desktop Application | Electron                     |
| Frontend            | HTML, CSS, JavaScript        |
| AI Engine           | Groq API (Llama 3.1)         |
| Authentication      | Express.js + Passport.js     |
| OAuth               | Google OAuth2, GitHub OAuth2 |
| Database            | SQLite (better-sqlite3)      |
| Backend             | Node.js + Express            |
| Local Storage       | SQLite + localStorage        |
| Future Compiler     | Python Integration           |

---

# 📂 Project Structure

```text
codearena/
│
├── backend/          # Express server, OAuth, SQLite
├── pages/            # HTML pages
├── scripts/          # JavaScript modules
├── styles/           # CSS files
├── index.js          # Electron main process
├── package.json
└── README.md
```

---

# 🗺️ Roadmap

### ✅ Completed

* Authentication System
* Email Login / Signup
* Google OAuth
* GitHub OAuth
* Remember Me
* Home Dashboard
* Code Editor UI

### 🚧 In Progress

* GateKeeper AI
* Smart Skill Assessment
* SQLite Integration
* Python Compiler
* Monaco Editor
* AI Teaching System

### 🔮 Planned

* AI Socratic Mentor
* Pop-up Coding Challenges
* Real-Time Multiplayer (WebSockets)
* Global ELO Leaderboard
* Matchmaking
* Friends System
* Team Battles
* Daily Coding Streaks
* Achievement System
* Community Profiles

---

# 🚀 Getting Started

## 1. Clone the Repository

```bash
git clone https://github.com/cardyop/Code-Arena.git
cd Code-Arena
```

---

## 2. Install Dependencies

```bash
npm install

cd backend
npm install
cd ..
```

---

## 3. Configure Environment Variables

Create:

```text
backend/.env
```

Add:

```env
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

SESSION_SECRET=your-session-secret
JWT_SECRET=your-jwt-secret

PORT=3000
```

---

## 4. Configure Groq AI

Create:

```text
scripts/groq-ai.js
```

Add your Groq API implementation with your API key.

---

## 5. Start the Backend

```bash
cd backend
node server.js
```

---

## 6. Launch CodeArena

```bash
npx electron .
```

---

# ⚠️ Important Notes

* `backend/.env` is **not included** in this repository.
* `scripts/groq-ai.js` is intentionally excluded because it contains your private Groq API key.
* The Express backend must be running for authentication to function.
* OAuth requires valid Google and GitHub developer credentials.
* Never commit API keys or secrets to GitHub.

---

# 🎯 Vision

Most coding platforms focus on **solving problems**.

CodeArena focuses on **making sure you remember how to solve them.**

By combining:

* AI-powered learning
* Active recall
* Competitive coding
* Spaced practice
* Real-world coding

CodeArena aims to become a platform where developers don't just practice—they build lasting knowledge.

---

# 🤝 Contributing

Contributions, feature requests, and bug reports are welcome.

If you'd like to improve CodeArena:

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Open a Pull Request

---

# 📄 License

This project is licensed under the **MIT License**.

---

# 👨‍💻 Author

Built with ❤️ by **@cardyop**

---

# ⭐ Support

If you found this project interesting, consider giving it a **⭐ Star** on GitHub.

It helps others discover the project and motivates future development.

---

# 💙 CodeArena

**Learn. Compete. Remember.**

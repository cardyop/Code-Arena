#  Scripts

This directory contains the core JavaScript modules that power the frontend logic of **CodeArena**. Each script is responsible for a specific feature, keeping the application modular, maintainable, and easy to extend.

---

#  Purpose

The `scripts/` folder separates application logic from presentation, making it easier to:

* Maintain the codebase
* Debug features independently
* Reuse shared functionality
* Scale the project as new features are added

Each module should have a single responsibility and communicate with other modules only when necessary.

---

#  Folder Structure

```text
scripts/
├── auth.js
├── dashboard.js
├── editor.js
├── gatekeeper.js
├── assessment.js
├── battle.js
├── leaderboard.js
├── compiler.js
├── groq-ai.js
├── db.js
└── utils.js
```

> **Note:** The exact files may differ depending on the current development stage.

---

#  Module Overview

| Module           | Responsibility                                                                        |
| ---------------- | ------------------------------------------------------------------------------------- |
| `auth.js`        | Handles user authentication, login, signup, and session management.                   |
| `dashboard.js`   | Controls dashboard interactions and navigation.                                       |
| `editor.js`      | Powers the VS Code-inspired editor interface.                                         |
| `gatekeeper.js`  | Manages the AI GateKeeper challenge before entering the application.                  |
| `assessment.js`  | Generates and evaluates the Smart Assessment questions.                               |
| `battle.js`      | Handles the 1v1 battle system, matchmaking, and ELO updates.                          |
| `leaderboard.js` | Displays rankings and player statistics.                                              |
| `compiler.js`    | Interfaces with the code execution engine.                                            |
| `groq-ai.js`     | Communicates with the Groq API to generate AI-powered questions and learning content. |
| `db.js`          | Provides helper functions for local storage and SQLite interactions.                  |
| `utils.js`       | Contains reusable helper functions shared across the application.                     |

---

#  AI Integration

The application uses **Groq API (Llama 3.1)** to power several intelligent features, including:

* GateKeeper questions
* Smart Assessment
* AI teaching
* Personalized coding explanations
* Future adaptive learning systems

> **Security Notice:** `groq-ai.js` is intentionally excluded from the public repository because it contains private API credentials. Create the file locally using your own Groq API key.

---

#  Development Guidelines

When adding new scripts:

* Keep each file focused on a single feature.
* Use descriptive filenames.
* Avoid duplicating logic across modules.
* Place reusable functions in `utils.js`.
* Keep API requests isolated from UI logic whenever possible.
* Write clear comments for complex functionality.

---

#  Naming Conventions

* File names use **kebab-case**.
* Function names use **camelCase**.
* Constants use **UPPER_SNAKE_CASE**.
* Classes use **PascalCase**.

Example:

```javascript
function generateQuestion() {}

const API_URL = "...";

class BattleManager {}
```

---

#  Module Communication

Scripts should remain loosely coupled.

Recommended flow:

```text
UI
 │
 ▼
Feature Module
 │
 ▼
Utility / Database / AI Service
 │
 ▼
Response
```

This architecture keeps the codebase scalable and easier to maintain.

---

#  Security

Never commit:

* API keys
* OAuth credentials
* JWT secrets
* Session secrets
* Environment variables

Sensitive configuration should always be stored in:

```text
backend/.env
```

or in local configuration files excluded via `.gitignore`.

---

#  Future Improvements

Planned additions to this directory include:

* Monaco Editor integration
* WebSocket client
* AI Socratic mentor
* Achievement system
* Daily challenge engine
* Multiplayer synchronization
* Offline caching
* Plugin support

---

#  Documentation

Every major script should begin with a short description explaining:

* Its purpose
* Main responsibilities
* Dependencies
* Exported functions or classes

Consistent documentation makes the project easier to understand and encourages community contributions.

---

**The `scripts/` directory is the functional core of CodeArena, connecting the user interface, backend services, AI systems, and gameplay into a unified coding experience.**

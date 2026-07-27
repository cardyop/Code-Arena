# Pages

This directory contains all HTML pages that make up the **CodeArena** desktop application. Each page represents a distinct feature or screen within the user experience and is designed to work seamlessly with the application's JavaScript modules and styling.

---

# Purpose

The `pages/` directory serves as the foundation of the application's user interface.

Each page is responsible for presenting a specific feature while keeping the HTML structure clean, semantic, and easy to maintain.

Application logic is handled by the corresponding JavaScript modules in the `scripts/` directory, while styling is managed through the `styles/` directory.

---

# Folder Structure

```text
pages/
├── login.html
├── signup.html
├── dashboard.html
├── editor.html
├── gatekeeper.html
├── assessment.html
├── battle.html
├── leaderboard.html
├── profile.html
└── settings.html
```

> **Note:** The available pages may change as the project evolves.

---

# Page Overview

| Page               | Description                                                     |
| ------------------ | --------------------------------------------------------------- |
| `login.html`       | User authentication and login interface.                        |
| `signup.html`      | New account registration and onboarding.                        |
| `dashboard.html`   | Main application dashboard with navigation and recent activity. |
| `editor.html`      | VS Code-inspired coding workspace.                              |
| `gatekeeper.html`  | AI-powered entry challenge before accessing the editor.         |
| `assessment.html`  | Initial coding skill assessment.                                |
| `battle.html`      | Real-time 1v1 coding battle interface.                          |
| `leaderboard.html` | Displays player rankings and ELO standings.                     |
| `profile.html`     | User profile, statistics, and achievements.                     |
| `settings.html`    | Application preferences and account settings.                   |

---

# Design Principles

All pages follow a consistent design philosophy:

* Clean and responsive layouts
* Dark-first interface
* Minimal visual clutter
* Accessibility-focused structure
* Reusable UI components
* Fast navigation between features

The overall experience is inspired by modern developer tools while remaining simple and intuitive.

---

# Page Architecture

Each HTML page is connected to its corresponding stylesheet and JavaScript module.

Example:

```text
pages/editor.html
        │
        ├── styles/editor.css
        └── scripts/editor.js
```

This separation keeps presentation, styling, and functionality independent and easier to maintain.

---

# Development Guidelines

When creating a new page:

* Use semantic HTML elements.
* Keep the markup clean and readable.
* Avoid inline CSS and JavaScript.
* Link only the required stylesheet and script.
* Follow the existing folder structure and naming conventions.
* Ensure the page works well across different screen sizes.

---

# Naming Conventions

* HTML filenames use **kebab-case**.
* One feature per page whenever possible.
* Shared layouts and reusable elements should be managed separately rather than duplicated.

Example:

```text
battle-lobby.html
code-editor.html
forgot-password.html
```

---

# Future Pages

As CodeArena continues to grow, additional pages may include:

* Friends & Social Hub
* Match History
* AI Learning Center
* Daily Challenges
* Achievement Gallery
* Notifications
* Tournament Dashboard
* Plugin Marketplace
* Community Profiles

---

# Best Practices

Every page should:

* Have a clear, single responsibility.
* Load only the resources it needs.
* Be easy to understand for new contributors.
* Follow the project's UI and UX standards.
* Remain modular and scalable.

---

The `pages/` directory defines the visual foundation of CodeArena, providing a structured and consistent interface that connects users with learning, coding, and competitive programming features.

# Activity Planner

A modern, lightweight PWA application for planning activities with integrated todo lists.

## Features

- **Monthly Timeline View**
- **Integrated Todo Lists**
- **Two-Click Delete Protection**
- **Offline Support (PWA)**
- **Local Storage** - Also support images storage
- **Responsive Design**

## Live Demo

[**https://rduvql.github.io**](https://rduvql.github.io)

## Built With

- Vue 3
- TypeScript
- Vite
- Tailwind CSS
- Vite PWA Plugin

## Installation

Use Node.js 20.19+ (20.x) or 22.12+ and pnpm 10.33.2. Dependency versions are pinned; use the committed lockfile for reproducible installs.

```bash
# Install dependencies
pnpm install --frozen-lockfile

# Run development server
pnpm run dev

# Check app and Vite configuration types
pnpm run typecheck

# Build for production (includes type checking)
pnpm run build

# Preview the production build
pnpm run preview
```

`pnpm run dev:w` is an alias for `pnpm run dev`. App TypeScript settings live in `tsconfig.json`; `tsconfig.node.json` checks only `vite.config.ts`.

## Data Storage

All data is stored locally in your browser's localStorage. No server required, all data stay on device

## Offline use

Open `/planner/` online once and allow the service worker to cache the app. Later visits and reloads use the cached app shell when offline. Event search still requires a connection; saved activities and backups remain available locally.

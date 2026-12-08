<div align="center">

# CodePulse TMA

**Mobile-First Interactive Coding Platform for Telegram Mini Apps (and Web PWA).**  
Learn **Python 3.11+**, **JavaScript ES2023+**, **C++20**, and **Rust 1.75+** from scratch through a 5-step Duolingo-inspired coding pedagogy (`theory` + `code_breakdown` → `quiz` → `tap_to_fill` → `bug_fix` → `code_slot`), CodeMirror 6 scaffolded editor, hybrid WASM/Worker/Piston sandbox execution, hearts, XP, gems, and timezone-aware streaks.

![TypeScript](https://img.shields.io/badge/stack-TypeScript%20%2B%20Fastify%20%2B%20React-3178c6?style=flat-square)
![PostgreSQL](https://img.shields.io/badge/db-PostgreSQL%2016%20%2B%20Valkey%2FRedis-336791?style=flat-square)
![Languages](https://img.shields.io/badge/curriculum-Python%20%7C%20JS%20%7C%20C%2B%2B20%20%7C%20Rust-f59e0b?style=flat-square)
![Telegram](https://img.shields.io/badge/platform-Telegram%20Mini%20App%20%2B%20PWA-26A5E4?style=flat-square)

</div>

---

## Screenshots

<p align="center">
  <img src="e2e/screenshots_v2/01_curriculum_4langs.png" width="180" alt="Curriculum Map" />
  <img src="e2e/screenshots_v2/02_theory_breakdown.png" width="180" alt="Theory Breakdown" />
  <img src="e2e/screenshots_v2/03_bug_fix_step.png" width="180" alt="Bug Fix Step" />
  <img src="e2e/screenshots_v2/05_rust_theory_boilerplate.png" width="180" alt="Rust Lesson" />
  <img src="e2e/screenshots_v2/06_profile_v2.png" width="180" alt="Profile & Streaks" />
</p>

---

## Architecture & Implemented Modules

- **Database & Curriculum (`db/`, `backend/src/db/`)**
  - [`001_init.sql`](db/migrations/001_init.sql): PostgreSQL 16 schema (`users`, `languages`, `lessons`, `user_progress`, `lesson_sessions`, `user_mistakes`).
  - [`lesson.schema.json`](db/lesson.schema.json): JSON Schema v2 for the 5-step lesson pipeline.
  - [`seed.ts`](backend/src/db/seed.ts): Seeds all 4 languages and **20 full lessons** (5 lessons × 4 languages: Python, JavaScript, C++20, Rust).
- **Backend API (`backend/src/`)**
  - [`auth.ts`](backend/src/routes/auth.ts): `POST /api/v1/auth/telegram` (HMAC-SHA256 + 24h freshness), `/api/v1/auth/dev`, `/api/v1/auth/pwa`, `/api/v1/health`.
  - [`lessons.ts`](backend/src/routes/lessons.ts): `/api/v1/curriculum`, `/api/v1/lessons/:lessonId`, `/start` (`403 HEARTS_DEPLETED`), `/check-step`, `/mistake`, `/complete`, `/api/v1/practice/mistakes`.
  - [`sandbox.ts`](backend/src/routes/sandbox.ts) & [`codeValidator.ts`](backend/src/services/codeValidator.ts): `POST /api/v1/code/execute` for server-side C++20 & Rust 1.75+ execution via Piston API + `required_tokens` / AST constraint validation.
  - [`profile.ts`](backend/src/routes/profile.ts) & [`gamification.ts`](backend/src/services/gamification.ts): `/api/v1/languages`, `/api/v1/profile`, `/api/v1/profile/timezone` (24h cooldown), `/api/v1/shop/buy` (`streak_freeze` 50 gems, `refill_hearts` 100 gems), `/api/v1/leaderboard` (Redis).
- **Frontend Core & Mobile IDE (`frontend/src/`)**
  - [`CodeScaffoldEditor.tsx`](frontend/src/components/editor/CodeScaffoldEditor.tsx), [`scaffoldExtension.ts`](frontend/src/components/editor/scaffoldExtension.ts), and [`MobileAccessoryBar.tsx`](frontend/src/components/editor/MobileAccessoryBar.tsx) (16 coding keys + auto-pairing `()`, `{}`, `[]`, `""`, `''`).
  - [`executionEngine.ts`](frontend/src/execution/executionEngine.ts), [`jsRunner.worker.ts`](frontend/src/execution/jsRunner.worker.ts), [`pyRunner.worker.ts`](frontend/src/execution/pyRunner.worker.ts) (3000 ms TLE termination + Pyodide WASM Python execution).
  - [`TheoryCard.tsx`](frontend/src/components/lesson/TheoryCard.tsx), [`LessonRunnerScreen.tsx`](frontend/src/screens/LessonRunnerScreen.tsx), [`MistakePracticeScreen.tsx`](frontend/src/screens/MistakePracticeScreen.tsx), [`OutOfHeartsModal.tsx`](frontend/src/components/modals/OutOfHeartsModal.tsx), [`ProfileScreen.tsx`](frontend/src/screens/ProfileScreen.tsx).

---

## Local Development & Verification

```bash
# 1. Start PostgreSQL (port 5434) and Valkey/Redis (port 6381)
docker compose up -d

# 2. Configure backend env & seed 4 languages / 20 lessons
cd backend
cp .env.example .env
npm install
npm run seed

# 3. Run backend tests & start API (port 4000)
npm test && npm run build && npm run dev

# 4. Copy local Pyodide WASM runtime, run frontend tests & start Vite (port 5173)
cd ../frontend
npm install
mkdir -p public/pyodide
cp node_modules/pyodide/pyodide.* node_modules/pyodide/pyodide-lock.json node_modules/pyodide/python_stdlib.zip public/pyodide/
npm test && npm run build && npm run dev

# 5. Run headless mobile Chromium E2E suite (optional)
cd ../e2e
npm install
node verify.mjs
```

# CommunityPilot ✈️

CommunityPilot is a production-grade, full-stack AI Community Manager SaaS application. It deploys custom multi-agent LangGraph workflows to answer questions (RAG), welcome new users (Onboarding), and audit chat policies (Moderation) in online communities like Discord, sync'ing logs with a sleek, premium Next.js dashboard.

---

## 🏗️ System Architecture

```mermaid
graph TD
    User([User / Admin]) <-->|HTTPS/WSS| WebApp[Next.js Frontend - apps/web]
    Discord[Discord Guilds / Threads] <-->|Gateway Events| DiscordBot[Discord Bot - apps/api]
    WebApp <-->|REST API / WebSockets| FastAPI[FastAPI Backend - apps/api]
    FastAPI <-->|Prisma Client Python| NeonDB[(Neon PostgreSQL)]
    FastAPI <-->|Qdrant Client| Qdrant[(Qdrant Vector DB)]
    FastAPI <-->|LangGraph / LLM APIs| OpenAI[OpenAI API]
    WebApp <-->|JWT Auth| Clerk[Clerk Authentication]
```

---

## 🛠️ Tech Stack
* **Frontend**: Next.js 15 (App Router) + TypeScript + Tailwind CSS
* **Backend**: FastAPI (Python 3.11+) + WebSockets + discord.py
* **AI Orchestration**: LangChain + LangGraph
* **Database**: PostgreSQL ( Neon ) with Prisma ORM (JS/Python Client)
* **Vector DB**: Qdrant Vector Search
* **Authentication**: Clerk

---

## 📂 Monorepo Structure
* `apps/web` — Next.js 15 App Dashboard.
* `apps/api` — FastAPI Backend API & Discord Bot logic.
* `packages/db` — Shared Prisma Schema and Database connection settings.
* `packages/ui` — Design system configurations.
* `packages/ai` — Shared Python package containing LangGraph agent flow and Qdrant RAG pipeline.

---

## 🚀 Quick Start Setup

### 1. Prerequisites
Ensure you have the following installed:
* [Node.js (v18+)](https://nodejs.org/)
* [Python (v3.11+)](https://www.python.org/)
* [Docker Desktop](https://www.docker.com/)

### 2. Initial Setup
Clone this repository and run `npm install` at the root directory:
```bash
# Clone the repository
cd community-pilot

# Install root workspaces dependencies
npm install
```

### 3. Environment Variables
Copy `.env.example` to a new file named `.env` at the root of the workspace:
```bash
cp .env.example .env
```
Fill in the values in `.env` (including your `DATABASE_URL` and `OPENAI_API_KEY`).

### 4. Database Sync & Generation
Sync your schema to Neon PostgreSQL and generate TS + Python clients:
```bash
# Sync schema and generate TS client
npm run db:push

# Generate Python client inside venv
cd apps/api
$env:PATH = "$(Resolve-Path venv\Scripts);$env:PATH" # Windows
# For Unix: export PATH="$(pwd)/venv/bin:$PATH"
venv/Scripts/prisma generate --schema=../../packages/db/prisma/schema.prisma
```

### 5. Running Local Services
Start the local Qdrant Vector database via Docker Compose:
```bash
docker-compose up -d
```

### 6. Development Run

#### Start Next.js Frontend
```bash
npm run dev:web
# Server starts on http://localhost:3000
```

#### Start FastAPI Backend & Discord Bot
```bash
npm run dev:api
# API starts on http://localhost:8000
```

---

## 🤖 Discord Slash Commands
* `/ask <question>` — Ask the community pilot AI agent anything based on uploaded knowledge bases.
* `/summary` — Generates a bulleted AI summary of the last 50 messages in the channel.
* `/onboard` — Welcome new members with rules, instructions, and guidance.
* `/help` — Lists available commands and capabilities.

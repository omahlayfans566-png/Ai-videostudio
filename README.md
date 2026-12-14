# AI Story Video Generator

An AI-powered application that generates illustrated storytelling videos from written stories.
Characters are illustrated consistently across scenes using reference profiles and reference images.

---

## Tech Stack

| Layer    | Technology |
|---|---|
| Frontend | React 18 · Vite · TypeScript · Tailwind CSS |
| Backend  | Node.js 24 · Express · TypeScript |
| Database | SQLite via better-sqlite3 |
| Video    | FFmpeg / FFprobe |

---

## Project Structure

```
Ai-studio-assitant/
├── client/              # React / Vite / TypeScript frontend
│   ├── src/
│   │   ├── api/         # Axios API helpers
│   │   ├── components/  # Shared UI components
│   │   ├── pages/       # Route-level pages
│   │   └── types/       # TypeScript types (mirror of server types)
│   └── package.json
├── server/              # Express / TypeScript backend
│   ├── src/
│   │   ├── db/          # SQLite connection, schema, migrations
│   │   ├── middleware/  # Error handling
│   │   ├── routes/      # REST API route handlers
│   │   ├── services/    # Business logic (AI, FFmpeg — future)
│   │   └── types/       # Shared TypeScript types
│   └── package.json
├── scripts/             # Maintenance scripts (postinstall hooks)
│   ├── patch-rollup.js          # Patches rollup to use WASM parser
│   └── install-sqlite-prebuilt.js  # Downloads prebuilt better-sqlite3 binary
├── uploads/
│   ├── characters/      # Character reference images
│   ├── scenes/          # Generated scene images
│   └── videos/          # Generated output videos
├── data/                # SQLite database files (not committed)
├── start-server.js      # Backend launcher (works with spaces in path)
├── start-client.js      # Frontend launcher
├── Start-Dev.ps1        # PowerShell / Windows Terminal launcher
└── start-dev.bat        # cmd.exe launcher
```

---

## First-Time Setup

> The workspace is on OneDrive. npm install must run in a plain cmd or PowerShell
> window, not via the IDE's built-in terminal spawner.

```bat
cd server
npm install
cd ..
```

The `postinstall` hook in `server/package.json` automatically downloads the
prebuilt `better-sqlite3` binary (bypassing node-gyp compilation).

The `postinstall` hook in `client/package.json` automatically applies the
rollup WASM patch required by Windows AppControl.

---

## Starting the Application

**PowerShell / Windows Terminal (recommended):**
```powershell
.\Start-Dev.ps1
# or run inline in the current terminal:
.\Start-Dev.ps1 -Inline
```

**cmd.exe:**
```bat
start-dev.bat
```

**Manual (any terminal):**
```
node start-server.js    # backend  → http://localhost:3001
node start-client.js    # frontend → http://localhost:5173
```

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| GET | /api/health | Health check |
| GET | /api/dashboard | Dashboard stats |
| GET/POST | /api/projects | List / create projects |
| GET/PATCH/DELETE | /api/projects/:id | Read / update / delete |
| GET/POST | /api/characters | List / create characters (+ image upload) |
| GET/PATCH/DELETE | /api/characters/:id | Read / update / delete |
| GET/POST | /api/scenes | List / create scenes |
| GET/PATCH/DELETE | /api/scenes/:id | Read / update / delete |

---

## Database Schema

| Table | Purpose |
|---|---|
| `projects` | Story projects |
| `characters` | Per-project character profiles and reference image paths |
| `scenes` | Ordered scenes with narration, image prompts, generation status |
| `video_jobs` | FFmpeg job tracking |

---

## Environment Variables (`server/.env`)

```
NODE_ENV=development
PORT=3001
DB_PATH=../data/story_generator.db
UPLOADS_DIR=../uploads
FFMPEG_PATH=ffmpeg
FFPROBE_PATH=ffprobe
```

---

## System Requirements

- Windows 11
- Node.js v18 or later (project developed on v24)
- FFmpeg in PATH
- 8 GB RAM (SQLite cache tuned to ~16 MB)

# LifeFlow — MERN Blood Donation Platform

A role-based blood donation coordination platform built with React, Vite, Express, MongoDB/Mongoose, Socket.IO, Recharts, and Framer Motion.

## Features & Role Workflows
- **Authentication & Security**:
  - Registration, login, refresh-token rotation (`lf_access` + `lf_refresh` httpOnly cookies + Bearer memory fallback), profile updates (`PATCH /api/auth/profile`), email verification OTP, and forgot/reset password OTP flows.
- **Role-Locked Workspaces**:
  - **Donor**: Live eligibility & 90-day cooldown tracker, availability toggle, appointment booking at partner blood banks, completed donation history, and pledging/marking en route on compatible requests.
  - **Patient / Seeker**: Create blood requests (auto-matching eligible donors on urgent/critical), step-by-step live request tracker, and cancel option.
  - **Hospital / Blood Bank**: Manage hospital stock across all 8 blood groups, manage incoming donor appointments (check in & complete donation to auto-increment stock by +1 unit), update request statuses, and trigger live emergency broadcasts.
  - **Admin**: Full user management (role assignment, verify/unverify, suspend/restore), network analytics, and oversight across all requests & stock.
- **Real-time Socket.IO Sync**: Live updates for critical broadcasts, request status transitions, appointment changes, and aggregated multi-hospital inventory totals.

## Run Locally
1. Install Node.js 20+ and MongoDB (local or MongoDB Atlas).
2. Copy `server/.env.example` to `server/.env` and set `MONGO_URI`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`.
3. Install dependencies:
   ```bash
   npm run install:all
   ```
4. Seed demo data (optional):
   ```bash
   npm run seed
   ```
   Demo login password: `LifeFlow#2026!` (`admin@lifeflow.org`, `hospital@lifeflow.org`, `donor@lifeflow.org`, `seeker@lifeflow.org`).
5. Start backend & frontend in separate terminals:
   ```bash
   cd server && npm run dev
   cd client && npm run dev
   ```
6. Open `http://localhost:5173`.

## Deployment Options
### Option A: Single-Service Deploy on Render (included `render.yaml`)
- Connect the repo on Render using `render.yaml`.
- Set `MONGO_URI` (MongoDB Atlas connection string) and `CLIENT_URL` (your Render URL).
- Express serves the built `client/dist` SPA and `/api/*` + Socket.IO from the same origin.

### Option B: Split Deploy (Vercel Frontend + Render/Railway Backend)
1. Deploy `server/` as a Node web service with:
   - `NODE_ENV=production`
   - `COOKIE_SAMESITE=none`
   - `CLIENT_URL=https://your-app.vercel.app`
   - `MONGO_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
2. Deploy `client/` to Vercel (`client/vercel.json` handles SPA rewrites) with:
   - `VITE_API_URL=https://your-api.onrender.com/api`
   - `VITE_SOCKET_URL=https://your-api.onrender.com`

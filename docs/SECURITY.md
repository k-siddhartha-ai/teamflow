# TeamFlow — Security Checklist & Threat Model

## Controls implemented

| Area | Control |
|---|---|
| Passwords | bcrypt (10 rounds), minimum 8 chars with uppercase + lowercase + digit |
| Sessions | Short-lived JWT access token (15m) + rotating refresh token in httpOnly, SameSite=Lax cookie |
| Token theft | Refresh token family revocation on replay/reuse detection |
| Authorization | Workspace & project role hierarchy (`OWNER > ADMIN > MEMBER > VIEWER`) enforced server-side on every route and Socket.IO room join |
| Tenant isolation | Cross-workspace tests explicitly assert 403 on IDOR attempts (tasks, projects, members, chat, files, analytics, AI) |
| CSRF | SameSite cookie + `Origin` allowlist on state-changing requests |
| Headers | Helmet (`nosniff`, `frameguard: deny`, `referrer-policy`, HSTS), strict CORS allowlist |
| Input validation | Zod schemas on every request payload; 1 MB JSON body limit |
| Uploads | 10 MB cap, MIME whitelist, UUID storage names, path-containment check, auth-gated downloads; short-lived (10m) signed preview URLs for inline `<img>` rendering without exposing a permanent public link |
| AI safety | Project-scoped data only, Zod-validated structured output, per-user rate limit, deterministic fallback, no secrets in logs |
| Logging | Pino redacts `authorization`, `cookie`, `password`, and `token` fields |
| Dependencies | `npm audit` → **0 vulnerabilities** (Zod 4, React Router 7, pinned Prisma 6.5.0 CLI) |

## Observability
- `/health` — liveness + PostgreSQL connectivity check (`200 ok` / `503 degraded`).
- `/metrics` — request totals, status-class breakdown, average latency, active Socket.IO clients, uptime, memory RSS.
- Structured request logs (method, path, status, duration, request ID) with `X-Request-Id` propagated to clients.

## Threat model notes (interview prep)
- **Why not store JWT in localStorage?** XSS could steal it. We keep refresh tokens in httpOnly cookies and access tokens in memory, so a script cannot read the session token; XSS still poses a risk while the app is open, hence CSP/Helmet and strict input handling.
- **How is a dragged card protected from concurrent edits?** `version` optimistic concurrency + serializable transaction for position computation → stale clients receive `409` instead of corrupting board order.
- **How do we prevent tenant data leaks over WebSockets?** Handshake verifies JWT, and `project:join` checks project membership before joining the room. Personal notification rooms are scoped to the authenticated user ID.
- **Production TODOs:** move in-memory cache & rate-limit windows to Redis for multi-instance deployments, add email verification / password reset flow, configure a CDN + WAF, and add runtime CSP for the web app.

## Verification
```powershell
npm run test:coverage
npm audit
```

# Deployment: own repo, TIH relay + deploy token, everyone else re-uploads

**Status: built, not yet live.** The TIH side — generic party relay
plus per-app deploy-token upload API — is built in the TIH dev repo
and goes live only when Chris promotes TIH dev to live. This game
(v0.3) is updated to match: `relay.js` speaks the TIH relay,
`server.py` enforces the same rules locally, and
`.github/workflows/release.yml` pushes releases to TIH. What remains
is Chris's launch steps below (GitHub repo + secret + first tag);
until then local couch play works exactly as before.

The model Chris asked about on Dec 13, 2026 — *"TIH gets some key
that knows to refresh the game's repo? And that's only for games I
upload myself, like TIH Originals? A regular user would have to
reupload their game for each update?"* — is what got built, with one
correction to the mental model: **TIH never reaches into the repo
and never polls it.** The key lives in the *game repo* (as a CI
secret), and the repo **pushes** each release to TIH. TIH just
receives, validates, and stores it.

## Chris's launch steps (exact)

1. **Promote TIH dev to live** when ready (that ships the party relay
   + deploy API), and **issue a deploy token for the
   `property-party` app** in TIH. The token is scoped to that one
   app slug, revocable/rotatable, and can do exactly one thing:
   upload a new build of this game. It is not an account password.
2. **Create an empty GitHub repo** — e.g. `Smittyblack/property-party`
   on github.com. Empty means no README/.gitignore/license, so the
   first push is clean. (This has to be done by Chris on github.com:
   the Muse GitHub connector cannot create repos, and it also cannot
   push `.github/workflows/*` files — so this folder goes up via real
   git, workflows included.)
3. **Push this folder via git:**

   ```bash
   cd party-monopoly
   git init -b main          # skip if already a repo
   git add -A                # dist/ and __pycache__/ are gitignored
   git commit -m "Property Party v0.3"
   git remote add origin https://github.com/Smittyblack/property-party.git
   git push -u origin main
   ```

   CI (`.github/workflows/ci.yml`) runs on the push: Node tests +
   static zip build, no deploy.
4. **Add the deploy token as a repo secret:** repo → Settings →
   Secrets and variables → Actions → New repository secret, name
   `TIH_DEPLOY_TOKEN`, value = the token from step 1. It never
   appears in code.
5. **Tag the release:**

   ```bash
   git tag v0.3.0
   git push origin v0.3.0
   ```

   That triggers `.github/workflows/release.yml`: checkout → Node
   tests → `python3 make_tih_zip.py` → `curl -f` POST of the zip +
   `version=v0.3.0` to
   `https://internethub.co/api/apps/property-party/builds` with
   `Authorization: Bearer $TIH_DEPLOY_TOKEN`. (Manual alternative:
   Actions → "Release to TIH" → Run workflow, optionally typing a
   version label; without one it sends the commit SHA.)
6. **Verify live:** open `https://internethub.co/app/property-party/`
   on the TV/laptop, scan the QR with a phone (it encodes
   `https://internethub.co/join/?room=XXXX`, which redirects into
   this game's player page), join, and start a game.

Every later release is just step 5 with a new tag.

## The TIH relay contract (what relay.js speaks)

- `POST /api/party/rooms` with `{"app_slug": "property-party"}` →
  `{"room": "ABCD", "host_secret": "...", "app_slug": "property-party",
  "join_url": "/join/?room=ABCD"}`. `relay.js` derives the slug from
  the `/app/<slug>/` path (fallback `property-party`) and keeps the
  `host_secret` in the host tab only (module + sessionStorage).
- `GET /api/party/rooms/<code>/events?client=<id>&role=host|player`
  — SSE stream. `role=host` additionally requires
  `&host_secret=<secret>` (EventSource cannot set headers).
- `POST /api/party/rooms/<code>/messages` with `{from, to, type, ...}`,
  `to` = `"host"`, `"all"`, or a client id. Host-originated messages
  (`from == "host"` or `to == "all"`/a client id) require the
  `X-Party-Host-Secret` header; player messages must be `from` their
  client token and `to == "host"`. So a player can't spoof the host,
  broadcast fake state, or message other players directly.
- `GET /join/?room=CODE` → redirect to `/app/<slug>/play.html?room=CODE`
  (the host QR encodes this URL on TIH; locally the QR goes straight
  to `play.html?room=CODE` with the LAN-IP correction).
- `GET /api/party/health` — relay health check (local equivalent:
  `GET /api/health`, which also returns `lanIp` for the QR).

`server.py` emulates the same contract at `/api` for couch play —
same host-secret enforcement, same caps — so local testing exercises
the real rules. It stays LAN-only and is excluded from the TIH zip.

## Usage bounds (what TIH does and doesn't do)

- **Event-driven only.** TIH never polls, scans, or downloads from
  this repo (no GitHub App, no webhook, no repo access at all).
  Uploads happen only when CI pushes on a tag/manual run.
- **Deploy API:** per-token rate limit; retained builds are pruned
  server-side so storage stays bounded; the token is scoped to the
  `property-party` slug only and can be revoked/rotated in TIH.
  TIH validates each upload (zip structure, `index.html`, size caps,
  zip-slip) and copies it into TIH storage — the live game is served
  from TIH, never from GitHub, so deleting the repo can't strand
  players (custody, same as manual upload).
- **Relay:** 128 KB max per message, max 16 clients per room, rooms
  expire after 2 h idle, rate limits on room creation/messages.
  The relay forwards JSON only; TIH never executes game code — the
  host browser is authoritative.
- **Regular users: manual re-upload (unchanged).** Per TIH's upload-
  only model, regular creators upload their zip through the normal
  Edit flow and re-upload for each update. No tokens, no CI, no repo
  access. Deploy tokens are for TIH Originals / trusted devs; if
  they ever become a creator perk, token uploads from non-Originals
  should land in draft/review instead of going live immediately, so
  a compromised token can't silently replace a popular game.

## Why push-token instead of pull (GitHub App + webhook)

The alternative is a GitHub App: creator installs it on their repo,
TIH gets a webhook on release, then TIH fetches the release asset
itself. Push-token won because:

- **TIH needs no repo access at all** — no GitHub App installation,
  no read permissions on anyone's code, no webhook signature
  handling, no polling. The trust boundary is one scoped, revocable
  token.
- **It works with any host/CI**, not just GitHub: GitLab, a build
  script on a laptop (`curl` with the token), whatever. The API is
  just "POST a zip with a token."
- **Custody is identical either way** — both models end with TIH
  storing its own copy; pull only adds moving parts before that
  point.
- **Revocation is trivial**: kill the token and that repo can never
  deploy again.

Pull's one advantage — creators don't handle a secret — matters for
non-technical users, who are exactly the people manual re-upload
already serves.

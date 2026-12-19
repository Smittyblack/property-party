# Property Party (v0.3.1)

A Monopoly-style party game built Jackbox-style: a TV/host screen shows
the board, phones are private controllers (cash, deeds, big action
buttons, trade builder), and the same join link on a desktop gives a
full board + sidebar view for Discord/remote play. Working title,
invented street names and card text — no Monopoly branding.

v0.3.1 is the TIH-hosting release (v0.3 plus a localhost-QR warning for local TIH dev testing): same game as v0.2.1, plus a relay
client that speaks TIH's generic party relay, a local server that
enforces the same host-secret rules, and CI that pushes releases to
TIH with a per-game deploy token. v0.2 ports the full feature set of Chris's C# Monopoly game (the one
Gemini named — that name is not used here): both boards, the whole
House Rules menu, trading with rent immunity and futures, auctions,
and the CPU AI. Mechanics, prices, and rent ladders match the C# data;
names and card text are fresh.

This is its **own app/repo**. No game code goes into the TIH repo;
TIH provides only the generic party relay + deploy-token upload API
(built in TIH dev — **not live until Chris promotes TIH dev to live**,
and this game isn't on TIH until the steps in **DEPLOYMENT.md** are
done: create the GitHub repo, push via git, add the
`TIH_DEPLOY_TOKEN` secret, tag `v0.3.0`). See **DEPLOYMENT.md** for
the full model.

## Play it on TIH (once deployed)

Open `https://internethub.co/app/property-party/` on the TV/laptop —
that's the host screen. Phones scan the QR code, which points at TIH's
generic join page (`/join/?room=XXXX`); TIH resolves the room to this
game and redirects to the player page. Same lobby, house rules, and
2–6 players as local play, and remote/Discord players just open the
join link on a computer. The host tab still holds the game state —
keep it open.

## Play it on the couch (local, today)

1. On a laptop: double-click **`start.bat`** on Windows, or run
   `python3 server.py` (Python 3, standard library only — nothing to
   install; on Windows without the launcher it's `py -3 server.py`).
2. Open the printed LAN URL (e.g. `http://192.168.1.50:8123/`) on the TV
   or laptop. That's the host screen: board, room code, and a QR code.
   (Opening `localhost` instead also works — the host page asks the local
   server for the machine's LAN address and builds the QR from that, so
   phones never get sent to their own localhost.)
3. Everyone scans the QR code with their phone (same Wi-Fi, not a guest
   network), enters a name, picks a color, and they're in. 2–6 players.
4. Host sets **house rules** in the lobby (board, cash, taxes, decline
   rule, trade toggles… — players see the summary on their phones),
   adds CPU players if short, and clicks **Start game**. Everyone rolls
   for order on their phone.

Phones keep their seat if they disconnect — the join token lives in the
phone's localStorage, so reopening the link rejoins the same player.

## Play it over Discord / remote

Everyone opens the join link (`play.html?room=XXXX`) on their computer
instead of a phone. Desktop layout shows the full board plus your
private sidebar; Discord handles voice. No screensharing, no stream
delay, private deeds stay private. Mixed couch + remote works too —
the TV is just one more view of the same room.

> Note: remote play needs the relay reachable over the internet —
> that's the TIH-hosted version above. `server.py` is LAN-only; don't
> expose it.

## What's in the game (v0.3 — gameplay unchanged from v0.2.1)

**Boards** — Classic (40) and Mega (52, 13 spaces/side), data-driven
from `boards.js` with the C# prices/rent ladders. Mega adds: a third
street per color group, a third utility (rent multiplier 4×/10×/20×
for 1/2/3 utilities), the **skyscraper** tier above hotel (7-step rent
ladders), the **Auction** space (auctions the first unowned property),
**Birthday Gift** (+$100), and the **Bus Ticket** space.

**House Rules** (host sets in the lobby; defaults match the C# game —
long games): starting cash, GO salary, double-for-landing-on-GO, Free
Parking (nothing / fixed $100–$2,000 / tax pot), max jail turns, jail
fee, mortgage interest %, properties dealt at start (0/2/4/all, paid
for), income tax flat-vs-percent + amount/rate, luxury tax amount,
houses-per-hotel 4/5, bank house/hotel supply limits, even-build
on/off, turn limit (rounds), end condition (last standing / first
bankruptcy scored / all-owned scored), trade immunity on/off, trade
futures on/off, and Decline Rule (Official auction / Forced Auction /
Family Style).

**Trading** — current player proposes to one partner from their phone:
cash both ways, one property each way (unimproved/unmortgaged only;
group buildings block), a Get Out of Jail card each way, a
**rent-immunity** grant (proposer's property, 1–99 landings, decrements
per rent landing, non-transferable, max 3 per property, blocks
mortgaging, lapses on bankruptcy), and a **futures** grant when enabled
(partner collects that property's rent for N landings; an immunity
landing doesn't consume the future; lapses when the property is traded
or either side bankrupts). Human partners accept/decline on their
phone; CPU partners auto-evaluate by value. CPUs don't initiate trades.

**Auctions** — round-robin bidding in +$10 increments, pass to drop
out, lander bids last, CPU bidding, winner pays and takes the deed.
All phones see live auction state; only the current bidder acts.

**Manage** — build/sell houses, hotels, skyscrapers (even-build rule
and bank supply honored), mortgage/unmortgage with interest, debt
phase (raise funds or declare bankruptcy; assets, buildings, and jail
cards go to the creditor, or deeds reset to the bank).

**Cards** — full 16-card Fortune and Civic Fund decks with the C#
effect set: advance-to, move back, nearest transit (double rent) /
utility (fresh roll ×10), pay/collect, per-house/hotel repairs,
pay-each/collect-each, go to jail, held Get Out of Jail cards that
return to their own deck when used. Landing resolution chains after
card moves (depth-capped at 3, as in C#).

**CPU AI** — per-slot Human/CPU, matching the C# heuristics:
reserve-based buying ($200 reserve while >10 properties unowned, else
$100; always buy to complete a group), building cheapest group first
with a $150 reserve, mortgage/sell-to-survive in debt, auction bidding
(~70% of list, 90% when flush, full list to complete a group), trade
valuation, jail decisions (card late, bail when comfortable, else
roll).

**Presentation** — TV host / phone controller / desktop player views,
QR join, reconnect, roll-for-order, property inspector (tap a space or
deed: owner, current rent, tier, rent ladder, mortgage values, active
immunities/futures), live table feed, round counter, net-worth display
and scored standings, card-draw modal, and a CSS board-tilt "3D-ish"
toggle on the host.

## Known gaps (honest list)

- **Speed Die / Buy Die**: toggles exist in the C# config/UI but have
  no mechanics there either. Not implemented here — listed in the host
  lobby so they aren't silently faked.
- **Bus Ticket space**: no effect, matching the C# game (tickets were
  a later phase there too). Birthday Gift auto-takes the $100 for the
  same reason.
- **Real 3D board**: the C# procedural 3D renderer is out of scope;
  the host has a CSS tilt toggle as a nod to it.
- **Animations/sound**: none yet. Token movement is instant.
- **Host tab must stay open** (it holds the state) — same as Jackbox.
- **Remote play needs TIH**: the relay + deploy API are built in TIH
  dev but not live until Chris promotes them and this game is
  deployed (DEPLOYMENT.md). Local play is LAN-only. Anti-cheat is
  host validation of intents plus the relay's host secret (players
  can't spoof the host or broadcast); a player's join token is their
  seat identity, so don't share your player link mid-game. Fine for
  friends.

## How this fits TIH (own repo, no game code in the TIH repo)

TIH's model is upload-only: hosted apps are static zips served at
`internethub.co/app/<slug>/`. This game fits that exactly, plus the
two generic platform features built in TIH dev (not live until Chris
promotes TIH dev to live):

- `python3 make_tih_zip.py` builds `dist/property-party-tih.zip` —
  static files only (`index.html` at the root), **no server code**.
- **Generic party relay** — built once, shared by every party game:
  - `POST /api/party/rooms` with `{"app_slug": "property-party"}` →
    `{"room": "ABCD", "host_secret": "...", "app_slug": ...,
    "join_url": "/join/?room=ABCD"}`
  - `GET /api/party/rooms/<code>/events?client=<id>&role=host|player`
    (SSE; `role=host` also passes `&host_secret=...` because
    EventSource can't set headers)
  - `POST /api/party/rooms/<code>/messages` with `{from, to, type, ...}`,
    `to` = `"host"`, `"all"`, or a client id. Host-originated
    messages require the `X-Party-Host-Secret` header; player
    messages must be `from` their client token and `to` `"host"`.
  - `GET /join/?room=CODE` redirects to
    `/app/<slug>/play.html?room=CODE`; `GET /api/party/health` is the
    relay health check.
  - Bounds: 128 KB max message, max 16 clients/room, rooms expire
    after 2 h idle, rate limits on messages/room creation.
  The relay is dumb: it forwards JSON and knows nothing about any
  game. `relay.js` auto-detects TIH hosting (`/app/...` path or an
  `internethub.co` hostname → `/api/party`) vs local (`/api`), and
  `server.py` emulates the same contract locally — host secret and
  caps included — so couch play exercises the real rules.
- Game logic runs in the host page (host-authoritative). Players send
  intents (roll, buy, bid, propose trade…); the host validates, applies
  them via `game-logic.js`, and broadcasts state. TIH never executes
  game code.
- **Auto-deploy for TIH Originals**: a per-game deploy token lives in
  this repo's CI secrets; on a `v*` tag (or manual workflow run)
  GitHub Actions runs the tests, builds the zip, and **pushes** it to
  `POST https://internethub.co/api/apps/property-party/builds`
  (`Authorization: Bearer <TIH_DEPLOY_TOKEN>`, multipart `build` +
  `version`). TIH validates and copies it into TIH storage.
  **Event-driven only: TIH never polls, scans, or downloads from this
  repo** — uploads happen only when CI knocks, are rate-limited per
  token, and retained builds are pruned server-side. Regular users
  keep manual re-upload. Full steps + bounds in **DEPLOYMENT.md**.

## Files

| File | What |
| --- | --- |
| `index.html` + `host.js` | TV/host view; lobby + house rules, creates the room, runs the game |
| `play.html` + `player.js` | Player view (QR target): phone controller / desktop, trade builder |
| `boards.js` | Classic + Mega board data (prices/ladders from C#, invented names) |
| `game-logic.js` | Pure rules engine (browser + Node, no DOM/network) |
| `board.js`, `style.css` | Shared board renderer, inspector, styles (no external fonts/CDNs) |
| `relay.js` | Relay client; auto-detects TIH (`/api/party`) vs local (`/api`), holds the host secret |
| `vendor/qrcode.js` | QR encoder (MIT, Kazuhiko Arase — license included), generated locally |
| `server.py` + `start.bat` | Local dev server + relay emulation with host-secret enforcement (stdlib only, **not** in the TIH zip); `start.bat` is the Windows double-click launcher |
| `make_tih_zip.py` | Builds the static TIH upload zip |
| `.github/workflows/ci.yml` | CI on push/PR: Node tests + static zip build (no deploy) |
| `.github/workflows/release.yml` | On `v*` tag / manual run: tests, build zip, push to TIH deploy API with `TIH_DEPLOY_TOKEN` |
| `DEPLOYMENT.md` | Deployment: TIH relay + deploy token, Chris's exact launch steps, usage bounds |
| `tests/game-logic.test.js` | `node tests/game-logic.test.js` — rules tests + full-game sims |

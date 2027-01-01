# GameVerse — Multiplayer Gaming Platform

A real-time multiplayer gaming platform built with **Next.js**, **NestJS**, **Socket.IO**, **PostgreSQL**, and an **Expo/React Native** Android client.

---

## Interface design

The website and native app share a graphite-and-pearl visual system with restrained game accents, system typography, rounded surfaces, and immediate press feedback. The website uses shared buttons, cards, inputs, dialogs, and motion configuration; game boards retain their own colors and rules.

- Web design tokens: `frontend/src/app/globals.css` and `frontend/tailwind.config.js`.
- Native design tokens: `mobileapp/src/theme.ts`.
- Motion respects the system reduced-motion preference. Web chrome also supports reduced transparency and increased contrast.
- Shared dialogs support Escape, focus containment/restoration, and keyboard-accessible dismissal.
- Gameplay chrome uses the same surface hierarchy across the 42 distinct-game tables, legacy online games, and offline/bot modes. Felt, wood, neon boards, suit colors, and the light Photobooth workspace intentionally retain their identities.
- Mandatory game decisions and completion dialogs trap keyboard focus without offering an invalid dismissal. Cancellable dialogs retain Escape, backdrop dismissal, and focus restoration.
- Monopoly purchase, auction, and trade decisions use the shared mandatory dialog with inert background content. Online game loading states offer retry and a route back to games.
- Navigation and gameplay toolbars reflow with enlarged text. Sudoku's mobile number pad uses two rows for larger touch targets; native gameplay text and header sizing follow Android's font scale.
- Persistent turn indicators use static emphasis instead of looping pulses. Confetti honors reduced motion; dialog scrims and gameplay materials honor reduced transparency and increased contrast.
- No runtime design-skill dependency or externally downloaded fonts are required.

## Supported Games

| Game | Players | Notes |
|------|---------|-------|
| Bingo | 2–8 | Custom 5×5 boards with server-authoritative turns and win detection. |
| Ludo | 2–4 | Standard 15×15 board, safe squares, blocks, capture, exact finish, and offline bots. |
| Chess | 2 | `chess.js` rules, optional clocks, spectators, resign, and draw offers. |
| Photobooth | 2 | Synchronized camera session and shared photo strip. |
| UNO | 2–10 | Classic, custom, No Mercy (2–6), and Flip modes with per-player private state. |
| Tic Tac Toe | 2 | Classic and three-piece movement modes; online play and local minimax bot. |
| Connect Four | 2 | Server-authoritative gravity and wins; online play and local alpha-beta bot. |
| Sudoku | 1 | Resumable local puzzles with notes, hints, mistakes, timer, and four difficulties. |
| Reversi | 2 | Standard 8x8 bracketing, eight-direction flips, automatic passes, and count scoring. |
| Checkers | 2 | English draughts with mandatory captures, multi-jumps, kings, and blocked-player wins. |
| Mancala | 2 | Kalah with six pits, store skipping, opposite capture, extra turns, and terminal sweep. |
| Dots and Boxes | 2 | A 4x4 box board with unique edges, double-box claims, and scoring turns. |
| Pig | 2 | Server-generated d6 rolls, busts, holds, and a race to 100 points. |
| Grid Salvo | 2 | Private 10x10 fleet placement, alternating shots, hits, sunk ships, and fleet elimination. |
| Peg Codebreaker | 2 | Private four-color code, duplicate-aware feedback, and a ten-guess limit. |
| Hangman | 2–8 | Private host phrase, rotating guessers, and a shared eight-miss limit. |
| Go Fish | 2–5 | Shuffled 52-card deck, rank requests, private hands, books, and score resolution. |
| Crazy Eights | 2–5 | Ordinary cards, suit/rank matching, suit-changing eights, and draw play. |
| Five-Dice Yacht | 2–8 | Three-roll turns and thirteen standard scorecard categories. |
| Liar's Dice | 2–4 | Classic and Traditional tables, five private dice, two poison penalties, wild ones, and Spot on. |
| Liar's Deck | 2–6 | Separate Classic and Devil tables, five-card hands from a 20-card deck (30 cards at 5–6 players), a dealt-table intro, hidden claims, persistent chamber risk, Devil's Deal, and a next-round countdown. |
| Farkle | 2–8 | Standard scoring groups, hot dice, entry threshold, and a 10,000-point final round. |
| Shut the Box | 2–4 | Per-player tiles, exact roll combinations, and lowest open-tile score. |
| Draw Dominoes | 2–4 | Double-six draw set, oriented open-end play, and blocked pip scoring. |
| Hearts | 4 | Full 52-card deal, rotating passes, broken hearts, moon shots, and lowest score at 100. |
| Spades | 4 | Fixed partnerships, individual bids, nils, bags, trump control, and a 500-point target. |
| Gin Rummy | 2 | Private hands, optimal meld/deadwood analysis, layoffs, gin, undercuts, and rounds to 100. |
| Card War | 2 | Server-driven battles, three-down wars on ties, and complete-deck elimination. |
| Old Maid | 2–8 | A 51-card deck, automatic pair removal, hidden-index draws, safe ranking, and one unmatched queen. |
| Hex | 2 | Standard 11x11 connection board with top-bottom and left-right paths. |
| Nine Men's Morris | 2 | Standard 24-node graph, sixteen mills, removals, adjacent movement, and three-stone flying. |
| Cee-lo | 2–8 | Traditional banker-versus-challenger qualifying rolls with points, triples, 4-5-6, and 1-2-3. |
| Trivia Quiz Bowl | 2–10 | Ten server-selected questions from an original 40-question bank with simultaneous private answers. |
| Memory Match | 2–4 | One 24-tile field, extra turns on matches, visible mismatch acknowledgment, and pair scoring. |
| Contract Bridge | 4 | Rubber, Duplicate, and custom Home scoring with complete auction, dummy control, trick play, session scoring, and chosen partnerships. |
| Bourré | 2–7 | Strict Louisiana obligations, dealer decisions, redraws, cinch play, split pots, and bourré matching. |
| Bluff | 2–8 | Chosen-rank rounds, turn-by-turn passing, latest-play challenges, pile collection, and sorted private hands. |
| Sevens | 3–8 | Mandatory seven-of-hearts opening, adjacent suit building, forced passes, and cumulative rounds. |
| Ninety-Nine | 2–8 | Three-card hands, standard special-rank values, token loss, elimination, and automatic redraws. |
| Euchre | 4 | Two-round trump auction, bowers, lone hands, dealer discard, selected partnerships, and play to ten. |
| Whist | 4 | Full thirteen-card deal, exposed dealer trump, selected partnerships, legal trick play, and odd-trick scoring. |
| Oh Hell | 3–7 | Complete 7–1–7 deal schedule, dealer hook, exact bids, trump tricks, and cumulative scoring. |
| President | 3–8 | Equal-group climbing, re-enterable passes, complete ranking, title exchange, and eight scored rounds. |
| Slapjack | 2–8 | Server-ordered flips and slap windows, false-slap penalties, recovery chances, and hidden stacks. |
| Spoons | 3–8 | Continuous pass pipeline, quartet-triggered spoon rush, letters, elimination, and private hands. |
| Monopoly | 2–4 | Classic forty-space property board, host-added bots, secure dice, auctions, rent, jail, cards, finite buildings, mortgages, trades, debt, and bankruptcy. |
| Wrongway | 2 | Neon 9×9 pawn race with straight jumps, blocked-jump diagonals, ten walls each, and guaranteed open routes. |
| Tennis | 2 | 3D hard-court rally with server-authoritative ball physics (gravity, drag, spin, bounce), timed swings, aimed flat/topspin/slice/lob/drop shots, serve meter, and a short set with tiebreak. Host-added bot. |
| Badminton | 2 | 3D shuttle rally with high-drag shuttle aerodynamics, smashes, clears, net shots, and a game to 21. Host-added bot. |
| Table Tennis | 2 | 3D table rally with spin-affected bounces, loops, chops, and best of three games to 11. Host-added bot. |

The library contains **50 implemented games**: the original eight plus 42 separately registered multiplayer rules engines. Global six-digit room joining works across the library, and every multiplayer completion screen offers unanimous in-room rematch without repeating lobby ready/start steps. Hearts, Spades, Euchre, and Whist share a responsive felt table with three hidden opponent hands and the local hand face-up. Bridge uses a content-sized table with a separate hand tray, fitting all thirteen cards on laptop screens and providing horizontal hand scrolling on smaller screens. Dummy and partner hands remain available through their permitted hand tabs rather than overlapping the table. Auction suits have large vector symbols and visible names; secondary deal controls expand below the hand, automatically opening for partner requests. All standard-deck games, including Go Fish, the Sevens layout, and landing-page previews, use original mirrored card artwork with rank-correct pip counts and illustrated court cards, shared by the website and Android game views. Bridge, Spades, Euchre, and Whist require players to choose balanced two-versus-two partnerships in the lobby before the host can start.

Expired or unavailable rooms show the server error with retry and return-to-library actions instead of an indefinite lobby spinner.

### Bluff table rules

- This table uses a chosen-rank, passing house variant, not the forced A-to-K sequence. The opening player chooses any rank and plays one to four cards face down. The actual cards need not match.
- Later players may play one to four cards claiming that same rank or pass. A pass skips only one turn; every new play resets the consecutive-pass count. The last claimant can play again when the turn returns.
- Any other player can challenge the latest claim until another play or pile clearance. Only the latest cards are checked. A lying claimant takes the whole table pile; otherwise the challenger does. The challenge winner starts a fresh round with any rank.
- A full circle of consecutive passes, including the latest claimant, removes the table pile from play. The player after the latest claimant starts the next round.
- Playing the last cards opens a final challenge window. Every opponent gets a turn to let the claim stand; a truthful challenged final claim wins, but a caught bluff takes the pile and play continues.
- Private hands are sorted by rank (A, 2 through K), then suit. Cleared cards never return to a later challenge pile.

### Bridge Home Rules

Across all Bridge modes, a single legal card plays automatically after a randomized 1.5–3 second pause, starting after any previous-trick reveal finishes. Own-hand and dummy plays use the same timing range, reducing the instant-play cue without changing card visibility or legal moves.

- Hand points are J = 1, Q = 2, K = 3, and A = 4; all other ranks count as zero.
- Any zero-point hand discards the Home deal for a 0-0 score and automatically deals again. This rule is independent of the surrender setting.
- Selecting Home opens the low-point surrender switch (on by default) and its threshold (default 4, configurable from 1 to 40). Eligibility is strictly below that threshold.
- During calling, an eligible player can request surrender at any turn. Their partner must accept; declining or cancelling resumes the same auction. Acceptance awards the opponents exactly 100 points and the surrendering team zero, regardless of calls, doubles, or redoubles.
- A made Home contract doubles its complete point award when doubled and quadruples it when redoubled. Ordinary surrender after the auction continues to award the remaining tricks and score the contract normally.
- Rubber and Duplicate keep their existing hand and surrender rules.

### Liar tables

Liar's Deck is a separate game; Bluff retains its chosen-rank passing rules.

- Hosts choose Classic or Devil in Deck, or Classic or Traditional in Dice, before the first round.
- Dice keeps five dice per surviving player. Bid quantity must strictly increase; the face may change. A successful challenge penalizes the bidder, otherwise the caller. Two poison penalties eliminate a player. Traditional counts ones as wild without double counting; an exact Spot-on call penalizes everyone except the caller, while an incorrect one penalizes only the caller.
- Deck uses six Aces, six Kings, six Queens and two Jokers, dealing five cards each. The table rank changes on redeal. Players submit one to three cards face down; only the next player may challenge the latest claim. A single off-rank, non-wild card makes the whole claim false. Empty hands are skipped; the last remaining hand must challenge, with a randomized 1.5–3 second pause.
- Chamber positions are generated privately once per match and never reset by redealing. Only the number of used chambers and eliminations are public.
- Every trigger pull is played out at the table in firing order (spin, trigger, click or shot). Outcomes, eliminations, the next-round button, and the final winner stay hidden until that pull is shown, and the server's automatic redeal waits for the whole sequence.
- Devil replaces one table-rank card with a special Devil card, keeping twenty cards and the same number of matching cards. It must be played alone. When challenged, other players still holding cards take the chamber risk; previously emptied hands are exempt.
- Devil's Deal consumes a held Devil card and reveals the last four cards already on the table. All four must be lies against the current table rank; success puts all other survivors at risk, failure puts only the caller at risk. Fewer than four table cards cannot trigger it.
- Reveals remain visible for five seconds before automatic continuation; the host can advance sooner. Old revealed dice never expose the next round's private rolls. Resigning removes only that player while a multiplayer match continues.
- Both tables use an original procedural 3D tavern with original figures, cups, cards and dice. The renderer respects reduced motion and caps pixel density; unsupported WebGL shows an explicit notice without removing accessible game controls. No proprietary Liar's Bar models, textures, animations or audio are bundled.

Rules references: the official [remaster announcement](https://store.steampowered.com/news/app/3097560/view/714531147199024883) (also available in the [official RSS feed](https://store.steampowered.com/feeds/news/app/3097560/?l=english)), the community [Deck rules summary](https://steamcommunity.com/sharedfiles/filedetails/?id=3344163995), and the community [mode guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3377103757). The remaster explicitly describes the all-four-lies Devil's Deal outcome, but does not publish a complete executable specification. The gate/consumption and failure behavior above are explicit implementation choices based on the community [Devil's Deal explanation](https://steamcommunity.com/app/3097560/discussions/0/565869956174986510/), not a claim of independently certified parity with every commercial-game edge case.

---

## Architecture

```
┌────────────────────┐       ┌────────────────────┐
│ Next.js 16 Web     │◄─────►│ NestJS 10 API      │
│ App Router         │ WS    │ REST + Socket.IO   │
└─────────▲──────────┘       └──────────┬─────────┘
      │                             │
┌─────────┴──────────┐                  ▼
│ Expo 57 Mobile     │           ┌───────────────┐
│ Native shell +     │           │ PostgreSQL 16 │
│ same-origin games  │           └───────────────┘
└────────────────────┘
```

- **Server-authoritative**: All game state lives on the server; clients receive only their own view.
- **Distinct-game framework**: Thirty-eight games use one lifecycle and Socket.IO namespace while retaining separate engines, strongly typed contracts, and unique ruleset IDs.
- **Private projections**: Hands, fleets, secret codes, phrases, and dice are redacted per player; all random outcomes are generated server-side.
- **Shared catalog**: `GET /games/catalog` is the source for the web and mobile 50-game shelves; lobby records persist the validated distinct-game key.
- **WebRTC voice chat**: Peer-to-peer mesh topology (≤ 8 players), signaling through Socket.IO.
- **Crossplay**: Android and browser users share the same 50-game library, authentication, lobby, game UI, rematch, and Socket.IO contracts.
- **Secure mobile session**: Guest credentials are stored with the platform keystore via `expo-secure-store`.
- **Self-healing guest sessions**: Expired JWTs or cleaned-up guest rows renew once with the existing username; transient outages do not silently replace identity.

---

## Prerequisites

| Tool    | Version |
|---------|---------|
| Node.js | 22.13+  |
| npm     | 10+     |
| Docker  | 24+     |

---

## Quick Start (Docker)

```bash
# 1. Clone & enter the project
cd multiplayer-games

# 2. Configure required secrets in your shell or a root .env file
# DATABASE_PASSWORD=<REPLACE_ME>
# JWT_SECRET=<REPLACE_ME>

# 3. Start everything
docker compose up -d

# Frontend → http://localhost:3000
# Backend  → http://localhost:8000
```

---

## Local Development

```bash
# 1. Install dependencies
cd backend && npm ci
cd ../frontend && npm ci
cd ../mobileapp && npm ci
cd ..

# 2. Start infrastructure (Postgres)
docker compose up -d postgres

# 3. Start backend and frontend in separate terminals
cd backend && npm run dev
cd frontend && npm run dev
```

| App      | URL                     |
|----------|-------------------------|
| Frontend | http://localhost:3000    |
| Backend  | http://localhost:8000    |

### Individual app commands

```bash
# Backend only
cd backend && npm run dev

# Frontend only
cd frontend && npm run dev

# Build backend and frontend
cd backend && npm run build
cd frontend && npm run build

# Lint backend and frontend
cd backend && npm run lint
cd frontend && npm run lint
```

---

## Environment Variables

Copy `.env.example` to `.env` at the project root. Key variables:

| Variable              | Default               | Description                   |
|-----------------------|-----------------------|-------------------------------|
| `DATABASE_HOST`       | `localhost`           | PostgreSQL host               |
| `DATABASE_PORT`       | `5432`                | PostgreSQL port               |
| `DATABASE_USER`       | `postgres`            | PostgreSQL user               |
| `DATABASE_PASSWORD`   | *(required)*          | PostgreSQL password           |
| `DATABASE_NAME`       | `multiplayer_games`   | PostgreSQL database name      |
| `DATABASE_URL`        | *(optional)*          | Full PostgreSQL connection URL |
| `DATABASE_SSL_CA`     | *(production required)* | Trusted PostgreSQL CA certificate |
| `JWT_SECRET`          | *(change in prod)*    | JWT signing secret            |
| `JWT_EXPIRATION`      | `7d`                  | Token lifetime                |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000`| Backend URL for the frontend |
| `NEXT_PUBLIC_WS_URL`  | `http://localhost:8000`| WebSocket URL for the frontend|

---

## Project Structure

```
GameManager/
├── backend/                  # NestJS API, gateways, engines, migrations
├── frontend/                 # Next.js 16 web application
├── mobileapp/                # Expo 57 native shell + committed Android project
├── .github/workflows/        # Web/backend CI and per-commit APK publishing
└── docker-compose.yml
```

---

## How to Add a New Game

1. Implement a dedicated authoritative rules engine under `backend/src/game/engines/`. A mode, board-size change, timer, theme, or scoring preset does not count as a new game.
2. Add focused rule-conformance tests for setup, legal/illegal actions, hidden information, terminal states, surrender, and reconnect projection.
3. Register the game in `GameRegistry`, assign a unique ruleset ID, and expose it through the distinct-game lifecycle and per-player projection path.
4. Build its dedicated web interaction surface and expose the same route through the mobile crossplay shell.
5. Add a real lobby/start/action/result flow to `frontend/scripts/runtime-e2e.js` before displaying the game in the production shelf.

---

## Running Tests

```bash
# Backend
cd backend
npm test
npm run build

# Frontend
cd ../frontend
npm test
npm run build

# Mobile
cd ../mobileapp
npm run typecheck
npx expo export --platform android

# Production-like REST and Socket.IO flow (50-entry catalog, rematch,
# reconnect, all multiplayer games, and voice signaling)
cd ../frontend
npm run test:e2e:runtime
```

## Android APK Releases

`.github/workflows/mobile-apk.yml` runs for pushes touching the mobile app or its workflow, and for pull requests. Matching pushes publish an installable APK to a prerelease tagged `mobile-<full commit SHA>` and upload the same APK as a workflow artifact.

Production-signed mobile builds from `master` refresh the rolling **`mobile-latest`** release (marked as the repository's latest release) with a stable `GameVerse.apk` asset, version, build code, commit, SHA-256 checksum and signing mode. The website's download page (`/download`) reads that metadata from the GitHub API, and the Android app shows an optional home-screen banner when a newer build is available. `/download/android` is a permanent, shareable link that redirects to the newest APK:

```text
https://github.com/sayantanmandal1/GameManager/releases/latest/download/GameVerse.apk
```

Release builds on `master` are signed with the permanent GameVerse release key stored in the four repository secrets documented in `mobileapp/README.md`, so new APKs install over existing ones as normal updates. Builds without those secrets (pull requests, other branches) use a short-lived signer.

## Production Checklist

Before directing users to a release:

1. Deploy the current backend image with `npm run start:prod` (the Docker image already does this). Startup applies the advisory-locked migrations before Nest begins accepting traffic.
2. Set `NODE_ENV=production`, a strong `JWT_SECRET`, the PostgreSQL connection values, and `DATABASE_SSL_CA` for verified database TLS.
3. Set `CORS_ORIGIN` to the exact comma-separated browser origins, for example `https://game-manager-two.vercel.app`. Never use `*` with credentials.
4. Build the web app with production `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` values. Confirm `/health` returns `{"status":"ok"}` after deployment.
5. Voice uses direct peer-to-peer WebRTC with public STUN discovery and requires microphone permission in the browser or mobile WebView.
6. Keep the four Android signing secrets from `mobileapp/README.md` configured, and keep an offline backup of the keystore: losing it means installed apps can no longer be updated in place.
7. Confirm both GitHub Actions workflows pass. `CI` runs all unit/build jobs plus the Dockerized REST/Socket.IO runtime E2E suite; `Mobile APK` builds the APK, attaches it to the commit prerelease and refreshes `mobile-latest`.

The currently hosted Vercel/Render instances must be redeployed before they represent this worktree; inspecting the live URLs alone only verifies the previous release.

---

## Tech Stack

| Layer      | Technology                                       |
|------------|--------------------------------------------------|
| Frontend   | Next.js 16, React 19, TypeScript, TailwindCSS, Zustand, Framer Motion |
| Backend    | NestJS 10, TypeORM, Socket.IO                    |
| Mobile     | Expo 57, React Native 0.86, SecureStore, WebView |
| Database   | PostgreSQL 16                                    |
| Voice      | WebRTC (mesh), Socket.IO signaling               |
| Build      | Docker Compose, GitHub Actions, Gradle 9.3       |
| Security   | Helmet, CORS, JWT, rate limiting, input validation|

---

## License

MIT

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.1.3] - 2026-12-01

### Security

- Transitive `cross-spawn` (via `prisma` → `@prisma/dev` → `foreground-child`) moves to 7.1.2 (GHSA-ghv9-86vm-4v8m, critical, Windows batch-file command injection). `npm audit --omit=dev` is clean; the remaining full-tree findings are still the moderate dev-only Jest 30 `glob`/`minimatch` advisories.
- `BatchSweeper.sol`: a permit front-run by a third party (consuming the user's nonce) no longer reverts the whole batch; a failed `permit` is tolerated when the allowance it grants is already in place, otherwise the sweep reverts with `PermitFailed(owner)`.
- `@pokertools/engine/browser`: `getBrowserRNG()`/`createBrowserEngine()` no longer fall back to `Math.random()` without Web Crypto; they throw and require an explicit `randomProvider`, matching the fail-closed Node path.

### Changed

- Dependencies updated to their latest stable versions: viem 2.58.8, `@fastify/websocket` 11.3.8, vitest 5.1.2, ws 8.23.1, `@types/react` 19.3.3. `redlock` stays on 4.x (5.x is beta).

### Fixed

- `@pokertools/api`: standing up a second time at the same cash table no longer strands chips. The stand reserve-sync and cash-out journal keys only used the table and player, so a later session replayed the first session's cash-out as a no-op, unseated the player and left the stack in `TABLE_RESERVE` (or failed the stand with a chip conflict). The keys are now scoped to the committed table state version, and `ChipLedger.transfer` rejects a replayed key with a different amount instead of silently returning the old entry.
- `@pokertools/api`: tournament settlement pays out the whole prize pool when fewer players entered than there are payout places. The structure is truncated to the number of finishers and renormalized (for example `[50, 30, 20]` with two entrants pays 62.5% / 37.5%); previously the unfilled places' share stayed in `TOURNAMENT_RESERVE`.
- `@pokertools/types`: tournament payout percentages must be whole numbers. Values such as `[50.5, 49.5]` passed validation but made every settlement attempt fail.
- `@pokertools/api`: an idempotency key whose earlier attempt failed (or whose PROCESSING record expired) can be retried. Previously it answered `409 IDEMPOTENCY_IN_PROGRESS` forever, so an SDK retry after a transient error could never complete a buy-in or add-chips request. Exactly one concurrent retry reclaims the key.
- `@pokertools/api`: SIWE login accepts a port-qualified `domain` (EIP-4361 authority, e.g. `window.location.host`) when it matches the request authority; non-default-port deployments were rejected with `Invalid SIWE domain`.
- `@pokertools/api`: tournament settle omits `winnerUserId` instead of returning `null`, matching the strict response schema.
- `@pokertools/sdk`: `join()` rejects with the server's error code (for example `JOIN_NOT_AUTHORIZED`) instead of a 10 s `TIMEOUT`, concurrent joins of one table all resolve, and failed joins are not replayed on reconnect. `leave()` while disconnected no longer resubscribes on reconnect. A failed heartbeat closes a half-open socket so it reconnects. Exhausted reconnects emit `disconnect`, so `useConnection()` leaves `isReconnecting`.
- `@pokertools/sdk`: network and malformed-JSON failures are `PokerSDKError` with code `REQUEST_FAILED` (original error in `cause`), as documented.
- `@pokertools/sdk/react`: `useTable` joins when the socket connects after mount, ignores observations older than the one already applied, and only leaves a table when its last consumer unmounts. The `/react` entry now shares the root bundle's classes, so `instanceof PokerSDKError` works across entrypoints; the exports map adds `require` type conditions (`.d.cts`).
- `@pokertools/custody`: reconciliation still freezes the asset on any custody/liability mismatch, but a surplus (for example an unclaimed transfer to the treasury) now opens `RECONCILIATION_MISMATCH` instead of being reported as `TREASURY_SHORTFALL`. Both incidents carry `direction` and `differenceAtomic` in their detail.
- `@pokertools/e2e`: the Docker tournament scenario no longer fails when the server's auto-deal starts the hand between the client's hand-boundary observation and its DEAL submission.

## [2.1.2] - 2026-11-24

### Security

- `@pokertools/types` now requires `zod` `^4.6.7` (GHSA-mrhx-c7xc-m3w5: memory exhaustion while validating oversized constrained collections, fixed in 4.6.6). Consumers of 2.1.1 and earlier could resolve a vulnerable `zod`.
- Prisma 7.10.1 exact-pins `effect` 3.20.0 (GHSA-7589-6fvf-x4pw, ReDoS, high). A narrow exact override `@prisma/config@7.10.1` → `effect` 3.22.5 remediates it. The `mysql2` override moves to `prisma@7.10.1` → 3.24.6, and the `deepmerge-ts` override is removed because `@prisma/config@7.10.1` ships the fixed 8.0.2 itself.
- Transitive `undici`, `vite`, `minimatch` (production tree) and docs `markdown-it` advisories are resolved by the refresh. `npm audit --omit=dev` is clean for the root and docs; the remaining full-tree findings are moderate dev-only Jest 30 `glob`/`minimatch` advisories (see CONTRIBUTING).

### Changed

- Dependencies updated to their latest stable versions: Fastify 5.12.8 and plugins, Prisma 7.10.1, viem 2.58.6, bullmq 6.7.10, ioredis 6.1.0, better-sqlite3 13.2.0, zod 4.6.7, vitest 5.1.1, eslint 10.15.0, typescript-eslint 8.74.0, prettier 3.10.1, playwright 1.65.1, vue 3.5.46 and others.
- Major updates: `envalid` 9 (API/custody: empty or whitespace-only environment values now count as missing, so a defined default applies and an empty required secret fails at startup), `jsdom` 31, `tsup` 9 (esbuild 0.28) and `@testing-library/jest-dom` 8 (SDK dev tooling).
- `typescript` stays on 6.0.3 (`typescript-eslint` 8.74.0 still requires `<6.1.0`) and `redlock` on 4.x (5.x is beta), per the dependency policy.
- Install-script approvals re-pinned to the upgraded exact versions; stale `esbuild@0.27.7` and `unrs-resolver` entries pruned.

### Fixed

- `@pokertools/sdk` build: with tsup 9 the main entry's `clean` could delete `dist/react/*.d.ts` while the parallel React build was emitting them, intermittently publishing without React type declarations. `dist` is now removed once before tsup runs; the tarball contents are unchanged from 2.1.1.

## [2.1.1] - 2026-11-24

### Fixed

- `@pokertools/engine`: betting now closes when exactly one live player has chips, every other live player is all-in, and that player has matched every actual contribution on the street (#5). Previously the engine could still give that player the action — mid-hand after an opponent's fold, or right after `DEAL` when a short all-in blind was already covered — and a fold there threw `Side pot has no eligible players` or ended the hand without a board. The uncalled excess is now returned and the board runs out to showdown. A player facing an unmatched all-in still has to act, and the big blind keeps its option while two players have chips.
- `@pokertools/engine`: adjacent pot levels with identical eligible seats are merged into one pot (#4). Folded players who had invested different amounts no longer split a tied pot into several fragments whose odd chips all go to the same winner. `state.pots` and `winners` can contain fewer entries, and rake is now computed on the merged pot.

### Security

- Resolve `fast-jwt` to 6.3.4 (GHSA-x937-hj6v-793p: verifier cache accepted expired JWTs without `iat`). The API receives it through `@fastify/jwt`; the e2e harness now requires `^6.3.4` directly. `npm audit --omit=dev` is clean.

## [2.1.0] - 2026-10-14

### Added

- `SIT_IN` ("I'm back"): a player marked sitting out — for example by a turn `TIMEOUT` — can now return. Previously nothing could clear the sit-out flag, so in tournaments a single slow turn kept the seat posting forced bets and being dealt in folded for the rest of the event.
  - `@pokertools/types`: `ActionType.SIT_IN`, `SitInAction`, `SitInActionSchema`; `SIT_IN` is a recognized action family. It is never offered as a canonical legal action.
  - `@pokertools/engine`: the handler clears only the flag, takes effect from the next `DEAL`, never changes the hand in progress, and is rejected for unseated players or players not sitting out.
  - API: `POST /tables/:id/sit-in` for the seated principal (same table lock, transaction, event and broadcast path as `/stand`; `400 NOT_SEATED` / `NOT_SITTING_OUT`). Table-bound SERVICE credentials with `table:act` may call it for their own table only. `SIT_IN` does not re-arm the current actor's turn timeout.
  - `@pokertools/sdk`: `PokerClient.sitIn(tableId)`.

### Fixed

- Antes are now posted before blinds. A short stack covers the dead ante first and posts only the remainder as its live blind; blind posting adds to (instead of overwriting) the chips already invested this hand.
- A hand whose only remaining live player cannot be contested (for example a heads-up tournament where the opponent is sitting out and dealt in folded) now ends without dealing further community cards.
- A WebSocket closed while authentication or the per-user connection-slot reservation was still in flight now releases its slot instead of leaking it until the Redis key expired.
- `PokerSocket` re-joins answered with an observation the client already holds resolve with that observation instead of timing out; a superseded join timeout no longer deletes the newer join's pending entry.
- Escaped chat bodies are truncated on whole code points, so truncation can no longer leave a partial HTML entity or a lone surrogate.

### Changed

- Internal structure only: table chat hygiene moved to `routes/tables/chat.ts`; competition row mapping, authorization and loading helpers moved to `services/competition-helpers.ts`. No route or behavior change.

### Tests

- A hold'em rules audit (heads-up order, min-raise and incomplete all-in reopening, side pots, odd chips, BB option) and an evaluator reference oracle against an independent 5-card scorer.
- Lock-contention tests bound Redlock retries for the contended request, so they fail fast instead of racing the per-test timeout under load.

### Notes

- Public package source changes: `@pokertools/types` (new action type and family) and `@pokertools/sdk` (`sitIn`). Existing actions, wire shapes and legal-action menus are unchanged.

## [2.0.4] - 2026-10-05

### Fixed

- A terminal fold by the sole eligible live contender — including the scheduled timeout that reuses the fold handler — now settles the uncontested win that contender already held instead of leaving a hand with zero live hands, an undistributed pot, no winner and no `HAND_COMPLETED`. In the reported CASE 2 shape (a sitting-out opponent already folded dead with an unmatched forced big blind and ante, and the sole live player's server-issued `FOLD` accepted at PREFLOP) the 119-chip pot is now awarded to the remaining live hand, and the dead opponent's unmatched forced blind is awarded as dead money with the pot rather than refunded to the folded seat. An `ALL_IN` opponent remains a live eligible hand, so an ordinary fold against one still loses normally.
- Every tournament `HAND_COMPLETED` — whether produced by a canonical `ACTION`, a worker `DEAL` or a worker `TIMEOUT` — now commits a durable `tournament-reconcile` outbox intent in the same database transaction. A new `tournament-reconcile` BullMQ worker runs the existing authoritative tournament director with bounded retry/backoff and restart recovery; the outbox row is acknowledged only when the director pass converges, and a bounded iteration-cap deferral is retried rather than acknowledged. A post-commit director failure can no longer strand a busted entrant `ACTIVE` or leave a competition not `settlementReady` until a human reconciles or a player acts again.

### Notes

- Aside from the two fixes above, no poker/blind-structure, chip-economy, provider-budget or agent-prompt behavior changed. No public `@pokertools/types` or `@pokertools/sdk` source changes; dependency pins and lock entries only move to 2.0.4.

## [2.0.3] - 2026-10-05

### Fixed

- Chip-account bootstrap now commits as one database-native `INSERT ... ON CONFLICT (principalId, kind, scopeKey) DO UPDATE` instead of a read-then-insert. Simultaneous first logins for one wallet (or any concurrent `ensureAccount` inside a transaction) can no longer collide on the `ChipAccount` unique key and abort one transaction with an unrecoverable P2002 / HTTP 500; both callers converge on the same durable account. The conflict update writes only the conflict key (the same natural-key value), so an existing balance, version, kind and principal identity are never rewritten.

### Tests

- Canonical PostgreSQL regressions deterministically gate the account upsert: two concurrent transactional ensures return the same account id with an existing NONZERO balance, version and owner/scope untouched; two concurrent first SIWE logins return 200 for one principal and exactly one AVAILABLE account; a structural assertion pins the native single-statement `ON CONFLICT ... DO UPDATE SET "scopeKey"`. The SQLite suite carries the equivalent service-boundary and first-login regressions.
- Canonical acceptance files now reset only `risk:*` velocity keys on the disposable per-run Redis before each file boots (with a live self-test that unrelated keys survive and the real limits still deny), so shared-loopback risk windows no longer leak across files.

### Notes

- Aside from the bootstrap fix above, no poker/blind-structure, chip-economy, provider-budget or agent-prompt behavior changed. No public `@pokertools/types` or `@pokertools/sdk` source changes; dependency pins and lock entries only move to 2.0.3.

## [2.0.2] - 2026-10-05

### Fixed

- Scheduled player-timeout intents are now bound to a semantic ownership epoch: the existing table-scoped hand identity, the immutable anchor `GameEvent.eventSeq` at deadline creation and the acting player, while keeping the legacy version fence. A tournament `NEXT_BLIND_LEVEL` advance no longer re-arms the pending deadline, so the turn fires at its original deadline on the current authoritative version; any real action, `TIME_BANK` renewal, seat change or new hand invalidates the lease. Ownership is validated inside the existing table lock and database transaction, the normal compare-and-set remains the authority, legacy intents keep the strict version guard, and outbox recovery no longer retires an owned lease on a version advance alone.
- A showdown with a single live hand now settles the uncontested pot (including an uncalled lone all-in) instead of stalling with no winner and an undistributed pot; a DEAL against an unresolved showdown that still holds chips is rejected so a stale manual DEAL cannot discard the pot.

### Notes

- Aside from the two fixes above, no poker/blind-structure, chip-economy, provider-budget or agent-prompt behavior changed.

## [2.0.1] - 2026-10-05

### Security

- Rate limiting now enforces two explicit boundaries. The authenticated-principal application budget stays **100 requests/minute** (`RATE_LIMIT_MAX`, unchanged) and is keyed on the verified principal's kind and ID rather than the credential or client IP, so independent principals sharing an egress address no longer share one budget. A separate coarse per-client-network guard (`RATE_LIMIT_NETWORK_MAX`, default 1000/minute per normalized client IP) runs before credential verification and charges malformed and unauthenticated requests. Forwarded client addresses are honored only for explicitly configured `TRUSTED_PROXY_CIDRS`; proxy trust defaults to disabled. Financial, custody and poker behavior are unchanged.

### Fixed

- Auto-dealt next hands are now bound to the completing hand's table-scoped canonical identity (`${tableId}_${handId}`) instead of a version snapshot. A benign same-hand version change — such as a tournament `NEXT_BLIND_LEVEL` advance after the hand completed — no longer strands the job, and the next hand is dealt at the advanced blind level. A manual DEAL, an older hand's job, or a duplicate/replayed delivery is a no-op by identity. Legacy jobs without an identity keep the strict version guard, and the DEAL still commits through the database CAS against the freshly read version.

### Tests

- Added `next-hand-identity` concurrency regressions: a real tournament `NEXT_BLIND_LEVEL` advance after hand completion still auto-deals exactly once at the advanced blind level, a manual DEAL wins, an H1 job cannot advance a table whose current hand is H2 at showdown, duplicate delivery deals once, fewer than two active players parks the table in `WAITING`, the normal path auto-deals, legacy payloads keep the strict version guard, and a matching hand without winners is never advanced.

## [2.0.0] - 2026-10-03

### Added

- Platform-derived `settlementReady` boolean on every competition projection: true only when the authoritative director state is complete (FINISHED, or exactly one ACTIVE entrant with chips and all others settled-eliminated at a completed-hand boundary), false during in-flight hands, unsettled all-ins and unreconciled eliminations — no local stack heuristics or exception polling needed.
- Generic competition capability (provider-agnostic): `NONFINANCIAL` (zero entry/prize, mixed WALLET/SERVICE) and `ASSET` (explicit atomic entry per configured WALLET payer, sponsor-reserved fixed prize) competitions with 2-10 pre-provisioned entrants, authoritative server-assigned seats, atomic admission (table + snapshot + tournament + roster + prize reservation in one database transaction), atomic start (all seats + first deal + RUNNING in one transaction), and idempotent settlement (PAID to a WALLET winner or RELEASED when no financial winner exists).
- Durable SERVICE principal provisioning/delegation and multi-credential lifecycle: operator-provisioned principals delegated to one orchestration principal, per-room table-scoped agent credentials (observe/act/chat only), in-place rotation that retains the principal identity, and a narrow `competition:orchestrate` credential that can only manage its own competitions and issue credentials for delegated entrants.
- PostgreSQL migration `004_competitions` with mode-consistent atomic terms, zero-entry SERVICE invariants and competition credential indexes; `schema.sql` regenerated.
- Paid admission fails closed on the central platform financial readiness plus the explicit `COMPETITION_PAID_ENABLED` flag; competition tables reject generic buy-in/add-chips/stand and public gameplay outside a fully-seated RUNNING competition.

### Fixed

- Operator chip grants retry transient write conflicts at the whole-transaction boundary with the original idempotency key.

- Durable game jobs use BullMQ-safe IDs, enforce PostgreSQL-owned payloads/deadlines, and retain recoverable obligations until handler completion is acknowledged. Redis loss no longer strands dispatched settlement, archive or timeout jobs.
- Custody validates the actual signed transaction and reserved route, scopes nonce lookup to its treasury, and cannot finalize before the settlement journal completes. Frozen routes remain observable after restart without authorizing new signing.
- Treasury reconciliation records canonical block provenance; asset- and chain-wide incident resolution rechecks live backing against the locked ledger before unfreezing. Cached deposit freezes clear only after durable operator resolution and fresh endpoint validation.
- WebSocket table membership authorization is enforced in tests as well as production; production admission defaults to a separately built PostgreSQL image.

### Changed

- PostgreSQL manifest migrations are the sole deployment authority; SQLite is a disposable local-test adapter without a migration history.
- Production admission depends on current configuration and live readiness, not compiled historical test evidence.
- Removed redundant snapshot write-behind jobs; game snapshots and outbox intents commit synchronously.
- Conditional table reads use the shared masked wire projection, preserving time-bank records and normalizing spectator identity. SDK responses validate that schema; engine/reducer models are no longer SDK exports.
- Risk amount settings use `RISK_*_CHIP_AMOUNT_*`, not cents; worker polling settings are centrally declared.
- Custody loads only its own environment file. WebSocket authorization errors echo request identity.
- Readiness cache expiry and probe latency use monotonic time, so wall-clock corrections cannot prolong stale admission.
- Coverage gates, dependency-boundary checks, production-image admission and journal property tests protect these boundaries.

## [1.0.20] - 2026-09-19

### Fixed

- A short all-in big blind no longer lowers the full preflop bring-in for players with chips.
- Odd chips in tied board-game pots now go to the first winning seat left of the button.
- Heads-up transitions adjust the button so no player posts the big blind twice in succession.
- Mid-hand departures preserve committed chips and the existing actor; unresolved all-in players cannot stand before settlement.
- All live hands are revealed when betting completes with an all-in.

### Tests

- Added rules-audit regressions for bring-ins, odd chips, heads-up transitions, departures, and all-in disclosure.

## [1.0.19] - 2026-09-19

### Changed

- Updated stable patch/minor dependencies across the monorepo; Prisma remains pinned to stable 7.10.0 instead of the Prisma 8 release candidate.
- Synchronized package and documentation version references.

## [1.0.18] - 2026-09-19

### Fixed

- Engine hands now preserve the original blind positions when assigning preflop action, including when a blind posts all-in.
- Betting rounds with only all-in players run out even when the current street has no bets.
- Unmatched blinds are returned to the player who posted them, including a folded blind, rather than being awarded to the hand winner.

### Tests

- Added oversized-blind regressions and a deterministic 10,000-hand termination/chip-conservation sweep.

## [1.0.17] - 2026-09-10

### Added

- VitePress documentation site under `docs/` (VitePress `2.0.0-alpha.20`): package guides for all eight workspaces, architecture and formatting references, deployment guide, and a GitHub Pages deploy workflow (`docs.yml`) with latest action versions.
- Engine regression suite (`packages/engine/tests/unit/review-regressions.test.ts`) covering private-history leakage, preflop raise minimums, prior-caller reopening, cumulative all-ins, ante accounting, timeout settlement, time-bank expiry, invalid numeric inputs, and hand-history accounting.
- API integration regressions for broadcast refunds (`broadcast-refund-regressions.test.ts`) and stale scheduled actions (`scheduled-action-regressions.test.ts`).
- SDK client reliability tests (`client-reliability.test.ts`): lost-body responses, no-retry mutation policy, 204/205 handling, and token-rotation socket replacement.
- `refundBroadcastWithdrawal` — single transactional refund path shared by the transaction monitor and withdrawal bot; claims `PROCESSING → FAILED` once and reverses recorded reserve entries exactly.
- `createJobQueues` export in the API queue plugin so workers reuse the same BullMQ connection setup.
- Settlement worker balance assertion: rejects any batch whose player changes plus rake do not sum to zero.
- Hardened `BatchSweeper` authorization: `batchSweep` is now `onlyOwner` with a regression test proving copied permits cannot redirect funds.

### Changed

- **Poker rules** (TDA 43/47): incomplete all-ins preserve the last full raise _increment_ while the minimum raise-to total moves with the new wager; reopening is evaluated per player who has already acted; cumulative short all-ins reopen betting; a short opening bet never lowers the increment below the big blind; `BET` matching the wager is a documented `CALL` alias.
- Antes are collected as **dead money** into their own pot and never inflate the live preflop wager or the minimum raise.
- Timeout actions route through normal fold/check settlement (a timeout fold can award the last live hand); sitting-out live hands are auto-checked/folded when action reaches them; time-bank activation expires on the next betting action.
- Fold awards and uncalled returns now settle gross amounts consistently with showdown awards; returned uncalled bets reduce `totalInvestedThisHand`.
- Hand-history accounting: starting stacks subtract awards, and `totalPot` includes rake.
- Public engine views strip undo-history snapshots in addition to deck and hole cards.
- Validation hardening: NaN, fractional, negative, and unsafe chip amounts rejected through `act`/`optimisticAct`/`validate`; stricter seat and config checks; engine initialization uses the injected clock.
- API settlement now covers the **entire hand** (awards − investments) instead of the final action's stack delta, uses stable table-scoped hand IDs, skips cash settlement for tournament escrow, and guards against duplicate settlement after SHOW/MUCK.
- Timeout and auto-deal workers now run through `GameManager.processAction` (version check under the table lock; lock contention fails jobs for BullMQ retry instead of dropping them).
- Extended table locks retain the replacement lock object; hand archives use stable job IDs and database upserts.
- Broadcast completion credits the `HOUSE_RESERVE` account to match its ledger entry.
- Receipt monitoring scans withdrawals only, guards confirmation transitions with conditional updates, and survives per-scan failures.
- SDK HTTP reliability: automatic retries limited to reads and idempotency-keyed writes; 304 returns immediately; 204/205 accepted; request deadlines stay active while reading bodies; React token replacement swaps the authenticated socket.
- Evaluator scratch-buffer documentation corrected (sequential calls and separate worker isolates are safe).
- Dependencies updated to latest: vitest 5, bullmq 6, ioredis 6, better-sqlite3 13, prisma 7.10, fastify 5.12, zod 4.6, viem 2.56, eslint 10.10, typescript-eslint 8.70, jest 30.5, react 19.3, and more. TypeScript stays on 6.0.x (typescript-eslint peer range `<6.1.0`) and Prisma stays on stable 7.10 (npm `latest` tag points to an RC).
- GitHub Actions updated to latest verified versions: `actions/setup-node@v7` (CI, publish), `actions/upload-pages-artifact@v5` (docs).

### Fixed

- `better-sqlite3` native bindings not building on fresh installs: `allowScripts` restored for the nested `12.11.1` copy pinned by `@prisma/adapter-better-sqlite3` and added for `13.0.3`.
- Hand history no longer double-counts fold payouts against invested chips.
- Cash settlements no longer drift from ledger truth for multi-action hands; duplicate `settle-hand` jobs are idempotent.
- Reverted broadcasts are refunded exactly once and never consume another withdrawal's pending hold.

### Security

- `BatchSweeper.batchSweep` permit-replay theft (any caller, payout to `msg.sender`) fixed by restricting redemption to the contract owner.
- Undo snapshot leakage in public engine views (unmasked hole cards / deck order) closed.
- NPM install-script policy extended so allowed native dependencies remain reproducible across installs.

### Tests

- Engine: 381 passed (Jest)
- Evaluator: 94 passed, 1 skipped (Jest)
- Types: 150 passed (Jest)
- SDK/React: 179 passed (Vitest)
- API (incl. DB-backed settlement/refund regressions): 236 passed (Vitest)
- Admin: 14 passed (Vitest)
- Solidity contracts: 5 passed (Foundry)
- Workspace build, type checking, lint, and formatting: passed

### Documentation

- Introduced the VitePress docs site (`/docs`) with package references, examples, tables, custom text formatting (`==mark==`, `^^underline^^`), math rendering, and an architecture review.
- Added the engine architecture and correctness review (`docs/ENGINE_REVIEW.md`).
- README now links the hosted docs and shows a docs build badge.

## [1.0.16] - 2026-07-03

### Changed

- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.16`.
- Made API velocity/risk scoring thresholds and Redlock retry/jitter settings environment-configurable.
- Renamed the root production environment template from `.env.production.example` to `.env.example` and expanded package env examples.
- Normalized package README version badges, package versions, and implementation-backed documentation.
- Removed dead code (4 unused helper functions, ~170 lines) from the E2E Docker test file.
- Downgraded admin sweeper per-wallet balance logging from info to debug level.
- Corrected SDK README package descriptions (Fastify, not Express; lookup-table evaluator, not WASM).
- Updated SECURITY.md engine RNG documentation to reflect the secure-by-default getSecureRandom() implementation.
- Bumped dependencies: @types/node to 26.1.0, tsx to 4.22.5, viem to 2.54.2.

### Documentation

- Updated deployment docs to copy `.env.example` into `.env.production`.
- Quoted shell-sensitive wallet derivation paths in env examples.
- Corrected SECURITY.md and CONTRIBUTING.md for the current release process and security posture.
- Added Table of Contents to 7 READMEs that were missing one.
- Added Testing, Configuration, and Error Handling sections to several package READMEs.
- Corrected 13 factual inaccuracies across package READMEs (type definitions, test counts, version references).
- Added missing env var documentation to API and Admin README configuration tables.

## [1.0.15] - 2026-06-30

### Fixed

- Hardened multi-table tournament management by requiring the tournament creator or an admin for start, reconciliation, blind advancement, and settlement.
- Fixed tournament settlement placement assignment so previously reconciled placements cannot be overwritten by later unplaced entries.
- Replaced silent tournament table-state failures with fail-closed API errors to prevent reconciliation or settlement from acting on incomplete state.
- Consolidated tournament request validation around shared `@pokertools/types` schemas and aligned table status DTOs with the API database model.

### Tests

- Added unit coverage for tournament table distribution and payout rounding.
- Added API regression coverage for duplicate registration/idempotency, management authorization, and payout placement collisions.
- Added SDK client coverage for tournament list, create, details, and registration helpers.

### Changed

- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.15`.

## [1.0.14] - 2026-06-30

### Added

- True multi-table tournament support: tournaments can now exceed 10 players by distributing them across multiple engine tables with balanced distribution (e.g., 30 players with `tableMaxPlayers=8` → four tables: 8/8/7/7).
- Tournament director reconciliation: automatic detection of live stacks across all tournament tables, elimination tracking with placements, table rebalancing (max-min ≤ `balancingTolerance`), short-table breaking, and final table merge when remaining players fit on one table.
- `POST /tournaments/:id/reconcile` endpoint for admin/test-forced director reconciliation.
- `Tournament.tableMaxPlayers` (per-engine-table cap, ≤10) and `Tournament.balancingTolerance` fields.
- `TournamentEntry.currentTableId` and `TournamentEntry.currentSeat` fields for tracking seat assignments across multiple tables.
- Multi-table tournament details response includes `tables` array with per-table `{id, status, playerCount}`.
- SDK React tournament hooks: `useTournaments()` and `useTournament(id)`.
- Shared tournament response DTOs for start, reconcile, and settlement payloads.

### Changed

- Tournament registration now exclusively debits MAIN/prize-pool ledger; players are NOT seated into engine tables until the tournament starts.
- Tournament start creates real engine tables with balanced player distribution and SITs all active entries with the tournament starting stack.
- Tournament settlement inspects all tournament tables collectively, pays the configured payout percentages, records ledger metadata by placement, and closes every tournament table.
- Tournament routes, tables routes, and game-manager all use `gameManager.getState()` (with Redis-to-DB fallback) instead of direct Redis reads for state access in multi-table contexts.
- Tournament reconciliation now uses a tournament-level Redlock and moves players only after completed hands.
- Test-only E2E helpers are registered from a dedicated test plugin only when `NODE_ENV=test`.
- SDK tournament method return types now match API responses, including `startTournament`, `advanceTournamentBlinds`, and `settleTournament`.
- `maxPlayers` schema limit raised to 100 (tournament total); engine tables still capped at 10.
- `RegisterTournamentRequestSchema` seat validation relaxed (was capped at 9, now min 0).
- Updated `viem` to 2.54.0.
- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.14`.

### Tests

- Added integration tests for multi-table tournament: initial distribution verification, rebalancing/table-breaking/final-table merge via direct engine state modification, and settlement across multiple tables with ledger balance conservation.
- Replaced E2E bracket tournament test with a 30-player multi-table tournament covering: SIWE-authenticated users, API-funded balances, API lifecycle (create/register/start/reconcile/settle), 8/8/7/7 distribution assertion, director reconciliation, and payout verification.
- Added API coverage for multi-place tournament payouts and SDK coverage for tournament REST helpers and React hooks.

## [1.0.13] - 2026-06-30

### Added

- Added first-class tournament lobby APIs for creation, listing, registration, start, blind advancement, and final settlement.
- Added persistent tournament and tournament-entry models with registration status, seats, prize-pool tracking, placements, and payouts.
- Added SDK tournament helpers and shared tournament DTO/schema exports.

### Changed

- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.13`.
- Updated Fastify, `@fastify/rate-limit`, and BullMQ to current compatible releases.
- Updated README, API, SDK, benchmark, and security version references to `1.0.13`.

### Tests

- Added API integration coverage for first-class tournament creation, registration, prize-pool accounting, and start flow.

## [1.0.12] - 2026-06-29

### Security

- Replaced the engine's implicit `Math.random` dealing path with secure Node crypto randomness and fail-closed behavior when no secure RNG is available.
- Added SIWE `chainId`, `expirationTime`, and `notBefore` validation, plus safer collision-resistant username generation.
- Restricted production `/metrics` behind `METRICS_TOKEN` and restored Helmet CSP defaults in production.
- Allocated hot-wallet nonces inside admin sweeper and withdrawal retry attempts to avoid reusing stale nonces.

### Fixed

- Enforced cash-table `minBuyIn` and `maxBuyIn` server-side before financial debits.
- Enforced add-chips top-ups against table `maxBuyIn` using current stack plus pending add-ons.
- Added optional table-listing mode filters while making tournament tables discoverable through `/tables`.
- Added SDK support for withdrawal `idempotencyKey`.
- Updated public type documentation for secure engine RNG defaults.

### Tests

- Added regression coverage for secure RNG, buy-in/top-up limits, tournament table discovery, SIWE validation, and SDK withdrawal typing.

### Changed

- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.12`.
- Updated README, API, SDK, benchmark, and security version references to `1.0.12`.

## [1.0.11] - 2026-06-28

### Fixed

- Fixed no-limit incomplete all-in raise handling so short raises do not change the next full minimum raise threshold.
- Reset per-hand aggressor state when dealing a new hand.
- Excluded all-in players from heads-up action order while preserving their showdown eligibility.
- Strengthened game-state integrity checks for `actionTo` so folded, all-in, sitting-out, and zero-stack players cannot be marked actionable.
- Aligned tournament sitting-out deal/ante behavior with blind-off rules, while preserving cash-game sit-out behavior.
- Show all winner card indexes based on actual hand length instead of hard-coding Hold'em hole-card indexes.

### Changed

- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.11`.
- Updated README, API, SDK, benchmark, and security version references to `1.0.11`.

## [1.0.10] - 2026-06-27

### Added

- Added Redis-to-DB table-state recovery so table reads, game actions, and next-hand workers self-heal when Redis hot state expires or is unavailable.
- Added durable DB-backed idempotency records for high-value table endpoints and optional game-action replay protection.
- Added fraud, velocity, and risk controls for buy-ins, add-chips, and withdrawal requests.
- Added production health checks, Prometheus-compatible metrics, and persistent audit logs.
- Added SDK-backed WebSocket Docker E2E coverage for live table synchronization.
- Added API, worker, socket, and game-action load/soak benchmark scripts.

### Changed

- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.10`.
- Updated README package version, GHCR tag, health endpoint, E2E, and benchmark documentation.

## [1.0.9] - 2026-06-26

### Changed

- Standardized TypeScript source, test, helper, and script filenames across all workspaces to lowercase kebab-case while preserving public TypeScript identifiers and package entrypoints.
- Bumped all workspace package versions and internal `@pokertools/*` dependency ranges to `1.0.9`.
- Updated `jsdom` in the SDK test environment to `^29.1.1`.

### Documentation

- Documented the repository filename and import-casing conventions in `CONTRIBUTING.md`.
- Updated README package version and GHCR tag references to `1.0.9`.

## [1.0.8] - 2026-06-26

### Security

- Removed JWTs from WebSocket query strings. Browser clients now authenticate with a `jwt.<token>` WebSocket subprotocol, while cookie auth remains supported.
- Admin withdrawal approval now re-verifies the wallet signature and timestamp freshness at approval time.
- Hot-wallet broadcasts now use coordinated nonce allocation to prevent sweeper/withdrawal nonce collisions.

### Fixed

- Added PostgreSQL Prisma driver-adapter support with datasource-aware Prisma schema generation.
- Next-hand worker Redis writes now use optimistic `_version` guards to avoid overwriting concurrent manual actions.
- Failed on-chain withdrawal transactions now atomically refund the reserved withdrawal debit and write a refund ledger entry.
- React `PokerProvider` no longer reconnects because of inline config object identity changes.

### Added

- Admin RPC retry/backoff and circuit-breaker utilities for sweep and withdrawal broadcasts.
- React hook regression tests covering provider reconnect behavior and core SDK hooks.

## [1.0.7] - 2026-06-26

### Changed

- Reduced the production Docker image footprint by pruning dev-only workspaces and unused peer dependency tooling from the API runtime image.
- Docker runtime database bootstrap now uses build-generated SQLite DDL instead of requiring the Prisma CLI in the production image.

### Fixed

- Docker Compose E2E now always reuses the locally built API image for the worker service.
- Hardened generated SQLite DDL ordering for future trigger/index support.

## [1.0.6] - 2026-06-26

### Fixed

- Docker E2E compose now builds the shared API/worker image once and reuses it for the worker service.

### Changed

- Expanded the Docker E2E package to run a real three-player blockchain-backed poker flow covering SIWE auth, on-chain deposits, gameplay winnings, stand/cash-out balance updates, and withdrawal settlement.
- Updated the Docker build/runtime image and CI/publish Node.js version to Node.js 24.

## [1.0.5] - 2026-06-25

### Security

- Removed replayable withdrawal messages; withdrawals now require nonce/timestamp signatures and DB-backed idempotency keys.
- Moved withdrawal debit/request creation to an atomic DB outbox pattern.
- Added `WALLET_ENCRYPTION_SECRET` as a required separate wallet-encryption secret for API and admin services.
- Updated API deposit address derivation to work with public HD wallet material and no API-side private-key derivation.
- Deposit monitor now enforces `Token.minDeposit` and ignores zero-address mint events.
- Production CORS now denies cross-origin requests unless `CORS_ORIGIN` is explicitly configured.

### Changed

- WebSocket `STATE_UPDATE` is now a lightweight `{ tableId, version, timestamp }` notification; full state is delivered by `SNAPSHOT` or REST fetches.
- Timeout worker now uses Redlock plus optimistic version-guarded Redis writes.
- Admin sweeper now paginates all user wallets.
- Prisma config requires `DATABASE_URL`; no implicit development database fallback is used.

### Added

- Prisma migration for `PaymentTransaction.idempotencyKey`.
- Regression coverage for withdrawal replay/idempotency, deposit min/mint filtering, WebSocket protocol shape, timeout locking, and full blockchain deposit/sweep/withdraw lifecycle.

## [1.0.4] - 2026-06-25

### Changed

- Upgraded Prisma from 6 to 7, including `@prisma/adapter-better-sqlite3` for SQLite connections. All `new PrismaClient()` calls replaced with `createPrismaClient()` factory. Removed `DATABASE_URL` from datasource config (now runtime-only via adapter). Removed `--skip-generate` from ensure-db.sh (not supported in Prisma 7).
- Upgraded Zod from 3 to 4: `.errors` replaced with `.issues`, `z.record()` now requires explicit key type.
- Upgraded @scure/bip32 from 1 to 2, @scure/bip39 from 1 to 2.
- Upgraded fastify-plugin from 5 to 6, @fastify/rate-limit from 10 to 11, @fastify/swagger-ui from 5 to 6.
- Upgraded dotenv from 16 to 17, ulid from 2 to 3, globals from 16 to 17.
- Bumped dozens of dev/transitive dependencies to latest.

### Fixed

- Graceful Redis quit handling: check connection status before quitting, suppress "Connection is closed" errors across plugins, workers, tests, and SocketManager.
- Redis psubscribe error handling added to SocketManager subscriber.
- vitest config: replaced deprecated `poolOptions.forks.singleFork` with top-level `singleFork`.
- dotenv config: added `quiet: true` to all `config()` calls to suppress missing env file warnings in CI and tests.

### Added

- `.npmrc` with `audit=false`, `fund=false`, `loglevel=error` for cleaner installs.
- `createPrismaClient()` utility in both `packages/admin/src/utils/` and `packages/api/src/utils/`.
- New test suites: engine game-logic edge cases, evaluator edge cases, SDK edge cases, and types schema coverage.
- `COOKIE_SECRET` to admin `.env.test`.

### CI

- Upgraded actions/checkout v4 -> v7, actions/setup-node v4 -> v6.
- Publish workflow Node.js 20 -> 22.
- Added `--no-audit --no-fund --loglevel=error` to `npm ci` in both workflows.

## [1.0.3] - 2026-06-25

### Fixed

#### @pokertools/api

- Fixed CI SQLite test database startup by normalizing test `DATABASE_URL` paths and creating the runtime directory before Prisma connects.
- Fixed auth nonce consumption to use atomic Redis `GETDEL` semantics.
- Fixed SIWE login tests and runtime behavior by using deterministic local signature verification for externally owned accounts.
- Fixed withdrawal message validation to require an exact signed message match.
- Added WebSocket inbound message size validation before JSON parsing.
- Fixed buy-in and add-chips idempotency cache keys to use the provided idempotency key.
- Fixed duplicate buy-ins so repeated requests do not move funds again when the player is already seated.
- Made stand cash-out balance sync transactional.
- Preserved settle-hand audit ledger entries when a player has already stood and cashed out.
- Replaced worker and route console logging with structured logger calls.
- Fixed standalone deposit monitor ESM loading.

#### @pokertools/admin

- Fixed `GasMonitor` to use the injected Telegram bot instance.

#### @pokertools/sdk / @pokertools/types

- Added runtime validation for server WebSocket messages and used it in the SDK socket handler.

#### @pokertools/engine

- Added regression coverage for heads-up multi-hand dealing behavior.

### Changed

- Updated CI to run on supported Node.js versions only.
- Bumped all workspace package versions to `1.0.3`.

## [1.0.2] - 2025-12-17

### Added

#### @pokertools/api

- **Multi-Chain Crypto Deposit System**
  - Support for Ethereum, Polygon, Arbitrum, and Base blockchains
  - Automatic USDC/USDT deposit detection and crediting
  - HD wallet address generation using BIP-44 derivation
  - Active deposit session monitoring (30-minute tracking windows)
  - Zero private keys on server (xPub only for security)
  - Transaction history with blockchain explorer links
  - Deposit monitor worker scanning every 15 seconds
  - Database models: `Blockchain`, `Token`, `AdminWallet`, `UserWallet`, `DepositSession`, `Deposit`

- **Player Notes System**
  - Private note-taking for tracking player behavior
  - Optional label system (e.g., "Fish", "Shark")
  - 500 character limit per note
  - One note per player pair with upsert functionality
  - Full CRUD operations via REST API
  - Complete privacy isolation between users
  - Database model: `PlayerNote`

- **New Services**
  - `BlockchainManager` - Multi-chain deposits and HD wallet management
  - `NotesManager` - Player notes CRUD operations

- **New Routes**
  - `GET /finance/chains` - List supported blockchains and tokens
  - `POST /finance/deposit/start` - Generate deposit address and start tracking
  - `GET /finance/deposit/address` - Get permanent deposit address
  - `GET /finance/deposits` - View deposit history with explorer links
  - `POST /notes` - Create or update player note
  - `GET /notes/:targetId` - Get note for specific player
  - `GET /notes` - Get all notes by authenticated user
  - `DELETE /notes/:targetId` - Delete player note

- **New Dependencies**
  - `@scure/bip32` - HD wallet derivation
  - `@scure/base` - Base encoding utilities
  - `viem` - Ethereum blockchain interactions (already present, now utilized)

- **Database Schema Extensions**
  - User model extended with `wallets`, `deposits`, `notesWritten`, `notesReceived` relations
  - New `DepositStatus` enum (`PENDING`, `CONFIRMED`, `FAILED`)

- **Worker Process**
  - `deposit-monitor` worker for active blockchain scanning
  - Deduplication by wallet address for efficiency
  - Parallel processing with concurrency limits
  - Automatic deposit crediting to user accounts

- **Testing**
  - 6 unit tests for `BlockchainManager` (HD wallet, sessions, address generation)
  - 14 unit tests for `NotesManager` (CRUD operations, validation, edge cases)
  - 12 integration tests for finance routes (deposits, chains, authentication)
  - 19 integration tests for notes routes (privacy, CRUD, multi-user scenarios)
  - Seed script `db:seed:crypto` for blockchain configuration
  - All 102 tests passing in CI/CD pipeline

### Changed

#### @pokertools/api

- Extended `User` model with crypto wallet and notes relations
- Updated README.md with new features section and API documentation
- Modified services plugin to include new managers
- Updated Fastify type declarations for `blockchainManager` and `notesManager`
- Enhanced architecture table with new components
- Updated background workers table with deposit monitor

### Security

#### @pokertools/api

- **HD Wallet Security**
  - Only xPub stored in database (no private keys)
  - Unique address per user via BIP-44 derivation
  - Atomic index increment prevents address collisions
  - xPub rotation support via `isActive` flag

- **Deposit Verification**
  - Transaction hash uniqueness check prevents double-crediting
  - Block confirmation tracking for finality
  - Active session-only scanning prevents resource exhaustion
  - ERC-20 Transfer event verification

- **Privacy Protection**
  - Player notes are strictly private (author-only access)
  - One note per player pair enforced at database level
  - No cross-user note visibility
  - Character limits prevent abuse

## [1.0.1] - 2025-11-30

### Added

#### @pokertools/engine

- `ADD_CHIPS` action for chip rebuys/top-ups during hands
- `RESERVE_SEAT` action for seat reservations with expiry timestamps
- "Wait for Big Blind" logic via `SitInOption` enum

#### @pokertools/types

- `ActionType.ADD_CHIPS` and `ActionType.RESERVE_SEAT` action types
- `AddChipsAction` and `ReserveSeatAction` interfaces
- `PlayerStatus.RESERVED` status for seat reservations
- `SitInOption` enum (`IMMEDIATE`, `WAIT_FOR_BB`)
- `Player.pendingAddOn` field for pending chip additions
- `Player.sitInOption` field for sit-in timing preference
- `Player.reservationExpiry` field for reservation expiration tracking
- Optional `sitInOption` parameter on `SitAction`

### Changed

#### @pokertools/engine

- `handleDeal()` now merges `pendingAddOn` into player stack at hand start
- `handleDeal()` automatically removes expired seat reservations
- `handleDeal()` enforces "Wait for BB" logic in cash games
- `handleSit()` initializes new player fields with defaults
- `gameReducer` supports new management actions

## [1.0.0] - 2025-11-29

### Added

#### @pokertools/engine

- Complete Texas Hold'em poker engine implementation
- Immutable state management (Redux-style)
- TDA rules compliance (100%)
- Chip conservation guarantees
- Side pot calculation with iterative subtraction
- Dead button rule implementation
- Heads-up positioning logic
- Incomplete raise handling
- Auto-runout for all-in scenarios
- Rake calculation (No Flop, No Drop)
- Player view masking for security
- Hand history export
- Comprehensive test suite (117 tests passing)
- Property-based testing with fast-check
- Integration tests for full gameplay scenarios

#### @pokertools/evaluator

- Lightning-fast hand evaluator (16M+ hands/sec)
- Perfect Hash algorithm implementation
- Support for 5, 6, and 7 card hands
- Zero garbage collection overhead
- TypeScript type definitions
- Comprehensive test suite

#### @pokertools/types

- Complete TypeScript type definitions
- Immutable type design
- Zero runtime dependencies
- Shared types across all packages

#### @pokertools/bench

- Performance benchmarking suite
- Comparison with popular evaluators
- Detailed analysis and results

### Changed

- N/A (initial release)

### Deprecated

- N/A (initial release)

### Removed

- N/A (initial release)

### Fixed

- Chip conservation violation in pot recalculation
- Incomplete raise validation for short-stack all-ins
- Action history street tracking
- Property test strictness

### Security

- View masking to prevent cheating
- Integer-only arithmetic to prevent float exploits
- Immutable state to prevent tampering

## Release Process

To create a new release:

1. Update version numbers in package.json files
2. Update this CHANGELOG.md with the new version
3. Commit changes: `git commit -am "chore: release vX.Y.Z"`
4. Create tag: `git tag vX.Y.Z`
5. Push: `git push && git push --tags`
6. Create GitHub Release
7. GitHub Actions will automatically publish to NPM

## Version Number Guidelines

Given a version number MAJOR.MINOR.PATCH:

- MAJOR: Incompatible API changes
- MINOR: Backwards-compatible functionality additions
- PATCH: Backwards-compatible bug fixes

## Links

- [Repository](https://github.com/aaurelions/pokertools)
- [NPM: @pokertools/engine](https://www.npmjs.com/package/@pokertools/engine)
- [NPM: @pokertools/evaluator](https://www.npmjs.com/package/@pokertools/evaluator)
- [NPM: @pokertools/types](https://www.npmjs.com/package/@pokertools/types)

[Unreleased]: https://github.com/aaurelions/pokertools/compare/v2.1.3...HEAD
[2.1.3]: https://github.com/aaurelions/pokertools/compare/v2.1.2...v2.1.3
[2.1.2]: https://github.com/aaurelions/pokertools/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/aaurelions/pokertools/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/aaurelions/pokertools/compare/v2.0.4...v2.1.0
[2.0.4]: https://github.com/aaurelions/pokertools/compare/v2.0.3...v2.0.4
[2.0.3]: https://github.com/aaurelions/pokertools/compare/v2.0.2...v2.0.3
[2.0.2]: https://github.com/aaurelions/pokertools/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/aaurelions/pokertools/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/aaurelions/pokertools/compare/v1.0.20...v2.0.0
[1.0.20]: https://github.com/aaurelions/pokertools/compare/v1.0.19...v1.0.20
[1.0.19]: https://github.com/aaurelions/pokertools/compare/v1.0.18...v1.0.19
[1.0.18]: https://github.com/aaurelions/pokertools/compare/v1.0.17...v1.0.18
[1.0.17]: https://github.com/aaurelions/pokertools/compare/v1.0.16...v1.0.17
[1.0.16]: https://github.com/aaurelions/pokertools/compare/v1.0.15...v1.0.16
[1.0.15]: https://github.com/aaurelions/pokertools/compare/v1.0.14...v1.0.15
[1.0.11]: https://github.com/aaurelions/pokertools/compare/v1.0.10...v1.0.11
[1.0.14]: https://github.com/aaurelions/pokertools/compare/v1.0.13...v1.0.14
[1.0.13]: https://github.com/aaurelions/pokertools/compare/v1.0.12...v1.0.13
[1.0.12]: https://github.com/aaurelions/pokertools/compare/v1.0.11...v1.0.12
[1.0.10]: https://github.com/aaurelions/pokertools/compare/v1.0.9...v1.0.10
[1.0.9]: https://github.com/aaurelions/pokertools/compare/v1.0.8...v1.0.9
[1.0.8]: https://github.com/aaurelions/pokertools/compare/v1.0.7...v1.0.8
[1.0.7]: https://github.com/aaurelions/pokertools/compare/v1.0.6...v1.0.7
[1.0.6]: https://github.com/aaurelions/pokertools/compare/v1.0.5...v1.0.6
[1.0.5]: https://github.com/aaurelions/pokertools/compare/v1.0.4...v1.0.5
[1.0.4]: https://github.com/aaurelions/pokertools/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/aaurelions/pokertools/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/aaurelions/pokertools/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/aaurelions/pokertools/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/aaurelions/pokertools/releases/tag/v1.0.0

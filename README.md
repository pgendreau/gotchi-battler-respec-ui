# Gotchi Battler Respec Lab

Local-first Aavegotchi skill-point respec planner with Gotchi Battler previews.
Extracted from [gotchi-battler-skill](https://github.com/pgendreau/gotchi-battler-skill).

## Features

- Preview signed skill-point allocations and remaining point budget.
- Compare equipped BRS, Battler level, eight stats/grades and eligible classes.
- Maximize BRS first, then dominant trait strength or multiclass count.
- Identify already-optimal builds to avoid unnecessary resets.
- Export unsigned transactions or execute step-by-step with an injected wallet on Base.
- Check live ownership/state and simulate each step before wallet confirmation.
- Persist pending transaction hashes and verify receipts without automatic retries.

## Quick start (synthetic demo)

Requires Node.js 20+ and Python 3. No npm dependencies are required.

```sh
npm test
npm run build:demo
python -m http.server 4317 --bind 127.0.0.1 --directory dist
```

Open http://localhost:4317. The demo contains invented data and **cannot connect
or execute through a wallet**. For a remote server use an SSH tunnel:

```sh
ssh -N -L 4317:127.0.0.1:4317 YOUR_SSH_HOST
```

## Private live roster

A live chain-capture importer is not yet bundled. Supply a consistent private
capture using the schema below, then build locally. No owner's roster is included.

## Respec Lab (local preview)

A standalone browser planner in `ui/` previews four signed skill-point allocations,
remaining point budget, equipped BRS and all eight uncapped Battler stats/grades.
It can export an unsigned plan or submit its steps through a connected injected wallet, with explicit wallet confirmation for each transaction.

Build using a private, read-only chain capture (never commit a player's capture):

```sh
node scripts/build-respec-ui.js /private/roster.json /private/site/index.html
python -m http.server 4317 --bind 127.0.0.1 --directory /private/site
# On your own computer:
ssh -N -L 4317:127.0.0.1:4317 YOUR_SSH_HOST
# Open http://localhost:4317
```

Capture schema: `owner`, `block`, `fetchedAt`, `essenceBalance`,
`essenceApproved`, and `gotchis[]`. Each gotchi requires string `id`, `name`,
`owner`, `level` (onchain XP level), `base`, `current`, `equipped` (six traits,
NRG/AGG/SPK/BRN/EYS/EYC), `brs` (equipped), `used`, `available`, `respecCount`,
and `locked`. Read fields at the same block and verify ownership and traits.
`base` must come from `getGotchiBaseNumericTraits`, not a subtraction guessed
from the current allocation. Capture acquisition is not yet bundled.
The generated HTML embeds the capture: keep it private and loopback-only.

Contract rules checked against the Aavegotchi Base
[game facet](https://github.com/aavegotchi/aavegotchi-base/blob/master/contracts/Aavegotchi/facets/AavegotchiGameFacet.sol)
and [deployment registry](https://github.com/aavegotchi/deployed-contract-addresses):
first reset free of Essence; subsequent resets cost 50 Essence plus gas.
A top-up preserving invested points sends only the signed difference via
spendSkillPoints, without approval or reset. Reducing, reversing or moving
invested points requires a reset, then the full target allocation; Forge
approval/revocation is added only when required. Unchanged plans do nothing.

Smart Respec maximizes equipped BRS, then the sum of four equally weighted
grade ranks (E- = 1 through A+ = 15), then class count. It favors no reset
on ties and offers the best unspent-only alternative separately. This is
an uncapped heuristic, not a role-specific win probability.
Locked gotchis can be previewed but cannot produce a transaction plan.

**Limitations:** fixed equipment/set bonuses, no crystal/combat modifiers,
no level caps, wallet-free preview has no gas estimation or EVM execution simulation; execution simulates and estimates each next step. Contracts may
change; deployed bytecode has not been independently audited here. Refresh
ownership, point budget, locks, pause status, balance, approvals and equipment
before signing. Calls are non-atomic: wait for successful receipts and stop on
failure. Battler reflects changes at its next snapshot, not immediately.

Respec Lab prominently shows current/projected class eligibility, gained/lost classes and multiclass ties. The strongest-equipped-trait rule matches all 33 class sets in the supplied API export; eligibility is distinct from the selected game class.

### BRS-first optimizer

The UI always maximizes equipped BRS globally under the point budget and fixed
loadout. Then choose **most classes possible** or **boost a dominant class**
(maximize the strongest equipped trait). Equivalent class choices are shown as
buttons; nothing changes until a build is selected. Multiclass results also offer
single-class boost alternatives when they retain the same maximum BRS. Undo
restores the previous preview. This does not optimize win rate or transaction fees.

The engine enumerates all 80 possible exact class sets, using dynamic programming
for each; global objectives are verified against an independent exhaustive
small-budget oracle. The lower-level class-target API retains its explicit
BRS/minimum-point objectives for programmatic use; these are no longer UI modes.

### Wallet execution (Base)

Connect an injected browser wallet on localhost (MetaMask/Rabby); the captured
owner must be the active account. WalletConnect/mobile QR is not implemented.
Use **Review live execution plan**, then **Confirm next step in wallet**.
Review shows the Essence cost and all calls; the wallet supplies network fees.
Each step checks identity, live ownership, locks, raw/base traits, points, reset
count and equipment-effect fingerprint; paid reset also checks Essence/approval.
`eth_call` and gas estimation run before sending. The wallet must approve each
transaction separately. No keys are handled by this app. No automatic retries.

The plan, submission hashes and receipts persist in this browser's localStorage.
Click **Check pending transaction** to inspect a receipt before advancing; a
successful receipt must match the intended from/to/input/value. Reverted or
ambiguous submissions stop the workflow. Do not clear storage or start another
plan while an outcome is unknown; inspect wallet activity/BaseScan. Recovery
from a failed partial plan is manual in this prototype. A confirmed reset cannot
be rolled back. Approval grants access to all Forge tokens; a newly granted
approval has a final revoke step (existing approvals remain unchanged).

Execution additionally requires capture field `gotchi.loadout`: six differences
between contract modified traits and current raw traits, followed by the contract
modified rarity score minus summed modified trait strengths. Fetch at the capture
block via `modifiedTraitsAndRarityScore`. This detects changed wearable effects;
Battler set bonuses remain based on the capture. Refresh the roster after changes.

Validation: mocked wallet success/rejection/revert/pending/chain/account paths and
read-only live contract checks. No real signed transaction was performed by the
agent; first end-to-end wallet execution remains to be confirmed by the owner.

Current-allocation badges indicate maximum BRS, optimal dominant strength and
maximum multiclass count (when more than one class is attainable). They assess
the captured allocation, not an unsaved preview. Already-optimal searches offer
**Keep current — already optimal**, avoiding a reset merely to pick an equivalent
allocation. Optimality refers to the named BRS-first objective, not all combat
stats or every particular class. Refresh the capture after executing transactions.

## Provenance and status

The v5 calculator and player-grade data were carried over from gotchi-battler-skill;
the curve files were supplied by the Gotchi Battler project lead through PG.
Contract references are linked above. This is a community prototype, not an
independent audit or an official Aavegotchi/Battler product. Live signed execution
has not yet been end-to-end validated; unit tests use a mocked wallet.

No license has been selected yet. Publication is for review; upstream data/code
licensing and redistribution terms must be confirmed before a licensed release.

## Development

`npm test` covers stat formulas, respec constraints, optimizer exhaustive-oracle
comparisons, status badges and wallet transaction orchestration. Source changes
are in `ui/`, calculator in `scripts/`, balance data in `data/v5/`.
Generated HTML embeds the chosen roster: never commit a private build.

The selector excludes borrowed gotchis and sorts by equipped BRS (including set bonuses), highest first. Live captures must include `borrowed` from `isAavegotchiLent` + `getGotchiLendingFromToken`, and `lendingOriginalOwner` for active loans: `ownerOf` alone includes temporary borrowers.

## Public deployment (Vercel)

Import this repo with preset Other, root '.', and no dashboard overrides.
Remove any old build:demo override. vercel.json runs npm test && npm run build
and serves dist. No environment variables, backend or private keys required.
For local testing run npm run build and serve dist on localhost.

Connect an injected EIP-1193 wallet on Base. The browser sends the public
address to Goldsky for discovery and set-inclusive previews. The wallet RPC
checks the roster at a fixed block. Active loans and stale entries are
excluded; indexing lag may delay new entries. Refresh after transactions.
Transaction review checks ownership, gear, points and costs again. Use a
dedicated origin; pending execution data persists in browser local storage.
Never deploy a private capture.

# Tiered Soft Reserve: Design and Progress Tracker

- Document ID: LOOT-PLAN
- Stage: MANAGED_LOOT_TEST_CANDIDATE
- Last updated: 2026-12-06
- Branch: `feature/tiered-soft-res-loot`
- Implementation authorization: GRANTED; C-04A scheduled and unscheduled storage foundations are implemented as API-only candidates. In-game tracking and combined game acceptance remain incomplete.
- Governing instructions: [copilot-instructions.md](../.github/copilot-instructions.md)

## How we use this tracker

This is our shared feature plan, not a second instructions file or a claim that features exist.
Read the governing instructions and this tracker before continuing this feature.
Use stable IDs when discussing changes, for example "approve D-03" or "expand I-07".
Keep requirements, recommendations, decisions, and implementation evidence separate.
Update existing rows rather than creating competing plans. Do not expand a checkpoint without approval.

| Record | Allowed status values | Meaning |
| --- | --- | --- |
| Idea `I-*` | REQUIRED, EXPLORING, DEFERRED, DROPPED | REQUIRED captures the requested capability, not approval of its detailed rules. |
| Decision `D-*` | OPEN, APPROVED, REJECTED, SUPERSEDED | A recommendation stays OPEN until explicitly agreed; record the approval below. |
| Work `W-*` | TODO, IN_PROGRESS, BLOCKED, DONE | DONE requires evidence; design completion is not implementation completion. |
| Acceptance `A-*` | NOT_RUN, PASS, FAIL, DEFERRED | PASS requires actual test evidence, not a design walkthrough. |

## Goal and terminology

Give members meaningful item priorities while officers control raid policy and exceptional claims.
The website collects choices; the addon runs eligible rolls and announces results.
The existing desktop/AppHelper bridge transports the plan, not a live website connection.

- **Soft reserve:** a character's item choice; shared claims are resolved by rolling.
- **Tier:** a priority group, such as first choice or second choice, not a roll bonus.
- **Pick:** one item selection within a tier; officers configure picks per tier.
- **Hard reserve:** a proposed guaranteed claim for a named recipient, subject to eligibility.
- **Officer shortlist:** an alternative ordered list of named claimants; not necessarily a guarantee.
- **Roll session:** one controlled contest for one physical item copy.
- **Award:** confirmed delivery, distinct from a suggested winner or an announcement.
- **Snapshot:** a locked, versioned set of rules and reservations for a specific raid session.

## Idea inventory and reasoning

| ID | Status | Idea and proposed behavior | Reasoning / caution | Decisions |
| --- | --- | --- | --- | --- |
| I-01 | REQUIRED | Officer-controlled item priority for named people, above normal soft reserves. | Supports progression needs and exceptions; guaranteed claims and shortlists are different policies. | D-01 |
| I-02 | REQUIRED | Members choose items on a webpage for a specific character and raid. | Accessible outside the game; requires verified character control, not a free-text name claim. | D-04, D-08 |
| I-03 | REQUIRED | Officers configure tier count and a separate pick allowance per tier. | Supports one or two overall picks as well as larger tiered formats; defaults must not become fixed limits. | D-02 |
| I-04 | REQUIRED | Only the highest eligible tier rolls; lower tiers wait. | Preserves the meaning of first choice; a high lower-tier roll cannot bypass priority. | D-03, D-07 |
| I-05 | REQUIRED | Addon counts eligible rolls and announces the winner in raid chat. | Reduces manual mistakes; cannot prevent `/roll` or override the game's loot permissions. | D-09, D-10 |
| I-06 | REQUIRED | Officers can remove reservations and exceptional claims. | Handles errors and roster changes; removals must not silently erase history or alter a live contest. | D-11 |
| I-07 | EXPLORING | Spend earned points to improve a roll, optionally DKP-like. | Adds agency but also accounting and fairness risks; points should not bypass tiers. Recommend a later phase. | D-13 |
| I-08 | EXPLORING | Use attendance and loot history to inform officer-approved bad-luck reserves. | Human review handles context better than an automatic attendance-to-item guarantee. | D-12 |
| I-09 | EXPLORING | Lock selections before the raid and import a clearly identified snapshot. | Avoids changing picks after seeing drops and makes offline decisions reproducible. | D-04, D-05 |
| I-10 | EXPLORING | Separate roll outcomes, confirmed awards, and corrections in an audit history. | An announced winner may disconnect, pass, or never receive the item. | D-06, D-11 |

## Proposed raid flow (not yet approved)

1. Officer creates a loot session for a raid/date, with tier allowances and published rules.
2. Members submit choices; the website shows remaining picks and reservation competition.
3. Officers review exceptional claims and publish changes before the selection deadline.
4. Officer locks the plan; the server produces a snapshot with raid identity and revision.
5. Collector logs out, completes desktop sync, then logs in to load returned AppHelper data.
6. Designated loot controller verifies the snapshot and participating roster before starting.
7. For each item copy, check officer priority, then the first tier with eligible takers.
8. Open a bounded roll window; count one valid roll per eligible character, or record a pass.
9. Close the window; resolve ties within the tied group and announce the suggested winner.
10. Officer confirms delivery; only then consume applicable picks and record the award.
11. Upload outcomes through the normal bridge when SavedVariables are safely written.

Proposed priority: **officer claim -> Tier 1 -> Tier 2 -> further tiers -> fallback policy**.
A lower tier opens only when the higher group has no eligible takers or all pass/time out.
A tier is not abandoned merely because a lower-tier player rolled higher.
Snapshot invalid/missing: stop managed rolling with a visible explanation; never silently open-roll.

### Worked examples (illustrations, not test results)

- Mira and Oren select the same sword in Tier 1; Tess selects it in Tier 2.
  Only Mira and Oren compete. Tess's roll is ignored even if it is higher.
- If Mira is absent and Oren passes, Tess becomes eligible when Tier 2 is opened.
- An approved hard reserve for Mira takes precedence if Mira meets the agreed eligibility rules.
  If Mira is absent, whether to release or retain that claim is still D-07, not an automatic award.
- A tie at 87 causes a reroll only between the tied players; it does not reopen lower tiers.
- Two identical swords create two item-copy sessions; the second recalculates eligibility
  after the first confirmed award under the agreed consumption and duplicate rules.

## Decision register

Some core choices are approved below; remaining details stay OPEN. Drafts do not enforce gameplay policy.

| ID | Status | Decision needed | Recommended starting point and why |
| --- | --- | --- | --- |
| D-01 | OPEN | How are hard-reserve exceptions handled? | Officers manage one named recipient per item per raid session; the recipient has priority without rolling. Absence and other exceptions remain open. |
| D-02 | OPEN | Overall cap and technical limits beyond the current draft constraints? | Approved default: three configurable tiers with 1/2/2 picks. The API currently bounds drafts to 1-10 tiers and 1-20 picks each. |
| D-03 | OPEN | Are picks equal within a tier? | Approved: a character cannot select the same item in more than one tier. Equal priority within a tier remains a recommendation. |
| D-04 | OPEN | Per raid/date, reset, or season? Deadline and carry-forward? | Per scheduled raid session; explicitly copy prior choices into a new draft rather than silently carrying active claims. |
| D-05 | OPEN | How should updated snapshots reach and affect an active in-game contest? | Officers/admins lock; officers may override locked choices with a reason, producing a new snapshot. Linked raid-plan changes automatically update locked snapshots; stale removed-character soft picks are excluded. In-game import/reconciliation remains undecided. |
| D-06 | OPEN | Replacement picks and repeat-copy eligibility? | Approved core: consume only the winning item reservation after confirmed delivery; leave other picks unchanged. |
| D-07 | OPEN | Presence, disconnects, passes, timeout, bench, and absent hard-reserve holders? | Present raid characters compete; bench history is separate. All pass/time out advances tiers. Require officer resolution of an absent hard reserve. |
| D-08 | OPEN | Guest matching and participation edge cases? | Any signed-in account may enter soft-reserve picks for any number of characters on the live linked raid plan, including bench. No account-to-character ownership is required. Only the pick's author or an officer can change or remove it. Hard-reserve guests use first and last character name. |
| D-09 | OPEN | Roll range/window, repeated rolls, ties, and identity matching? | Standard 1-100; first valid roll counts; reject wrong ranges, outsiders, and late rolls. Timed tied-player rerolls; choose timeout and tie-pass rules. |
| D-10 | OPEN | Unreserved fallback, off-spec order, and award automation? | Officer explicitly opens main-spec, then off-spec fallback. Start with manual delivery and confirmation, not automatic loot assignment. |
| D-11 | OPEN | Removal/override permissions, notice, history, and privacy? | Record actor, reason, and before/after state. Cancel/reopen affected active rolls; correct awards with linked events, never erase evidence. Publish claim priority; decide reason visibility. |
| D-12 | OPEN | Bad-luck window, qualifying loot, bench credit, and reserve expiry? | Show 30/60/90-day evidence; officer-approved, item-specific reserve with expiry. Define meaningful upgrades and main/alt aggregation before calculating eligibility. |
| D-13 | OPEN | Points earning, caps, spending, refunds, and reset policy? | Defer initially. Later consider a capped, predeclared within-tier bonus, spent only on confirmed wins; define losing-bid refunds and corrections first. |
| D-14 | OPEN | Item catalog, variants, tokens, recipes, and class/spec restrictions? | Hard reserves use item IDs with name/link lookup when available. Existing local item cache is not a complete raid loot catalog; item validity and eligibility remain open. |
| D-15 | OPEN | Who controls rolls, handoff, restart recovery, and conflicting collectors? | One designated controller per session with an explicit handoff. Persist active state; reconcile duplicates and conflicting claims visibly. |

### Decision log

| Entry | Date | Record | Outcome / evidence |
| --- | --- | --- | --- |
| L-01 | 2026-11-01 | Scope | User requested planning only, then a shared Markdown tracker. No gameplay policy approved and no implementation authorized. |
| L-02 | 2026-11-04 | Scope / C-01 | User said "ok lets start development." Unavailable for follow-up choices; begin bounded officer-only drafts, without assuming approval of gameplay policy or member access. |
| L-03 | 2026-12-06 | Integration | Merge current main into this branch; preserve C-01 drafts and migrate them after main's current migrations. Core gameplay decisions remain open. |
| L-04 | 2026-12-06 | D-01, D-02, D-06 | User chose hard reserve for one named player, configurable default tiers of 1/2/2 picks, and consuming only the awarded item's reservation after confirmed delivery. Other details remain open. |
| L-05 | 2026-12-06 | D-01, D-04, D-08, D-14 | Officers may hard-reserve an item for a synced character or a manually entered guest (first and last character name), by item ID, per raid. The user clarified that only one person may hold a hard reserve for an item at a time, replacing the earlier multiple-recipient idea. |
| L-06 | 2026-12-06 | D-03, D-08, visibility | Any signed-in account may choose items for any number of characters on the live linked raid plan, including bench; each pick can be changed or removed by its creator or officers. Signed-in members can see picks. The same item cannot be selected in multiple tiers for one character. |
| L-07 | 2026-12-06 | C-01C acceptance | User reported "test appeared to work"; individual checklist results and game acceptance were not separately confirmed. |
| L-08 | 2026-12-06 | C-02A acceptance | User reported "It works." Specific checklist steps and game acceptance were not separately confirmed. |
| L-09 | 2026-12-06 | D-05, visibility | Officers/admins lock; officer overrides require a reason and create updated snapshots. Changes to a linked raid plan automatically update locked snapshots; picks for characters no longer on the plan are excluded. Signed-in members can see locked hard reserves. Roster removal automatically excludes affected soft picks with an officer reason; guest hard reserves remain. |
| L-10 | 2026-12-06 | Raid/loot deletion | Raid plans and dated loot raids are separate; each dated loot raid links to one plan. When deleting a plan with linked loot raids, the officer chooses once to move all to another plan or archive all; cancel leaves everything unchanged. Loot raids can be archived independently without changing the plan. Archiving retains history. |
| L-11 | 2026-12-06 | C-02B acceptance | User reported "that all looks like it works" and requested a combined end-to-end test after further work. Individual checklist steps and game acceptance were not separately confirmed. |
| L-12 | 2026-12-06 | D-05 / bridge | Sync all locked raids; select the active raid in game. Show last sync time and require officer confirmation before using a potentially stale snapshot. If a newer snapshot is loaded during a roll, finish that roll with its original snapshot, then use the update. |
| L-13 | 2026-12-06 | D-07, D-09, D-10, D-15 | Use normal `/roll 1-100`, counting each eligible character's first valid roll. The officer closes the window manually. Only online characters present in the raid compete; an empty tier advances, and an absent hard-reserve recipient is skipped. Tied players reroll among themselves; unreserved fallback is an officer decision. Distribution is manual and confirmed after receipt. |
| L-14 | 2026-12-06 | D-06, D-11, D-15 | One designated loot controller per raid; block or warn about conflicting controllers. Confirmed awards and consumed picks must be persisted and synchronized to the website and other collectors. Interruptions and rerolls without results stop for an officer instead of silently choosing a winner. |
| L-15 | 2026-12-06 | Award sync timing | A confirmed award immediately consumes its reservation on the current controller to prevent reuse. Website and other collectors update via logout, desktop sync, then login; no live server connection or in-game helper-file writes are required. |
| L-16 | 2026-12-06 | Reset and controller conflicts | Keep pre-reset pending awards in a separate review queue so other syncs can continue. Keep conflicting-controller awards for officer review without overwriting server awards. |
| L-17 | 2026-12-06 | Scheduled raid history | An officer explicitly selects the scheduled raid in game. Count a dated occurrence once, without requiring a boss kill; untracked occurrences are unverified and excluded until an officer records or confirms them. Record the union of raid members seen during tracking and credit the raid plan's assigned bench. Officers and admins may correct attendance and loot on a dated history page. |
| L-18 | 2026-12-06 | Legacy history and loot | Preserve existing records in an unknown block, excluded from new attendance statistics, with officer deletion. Record confirmed reserve awards and other epic-or-better loot, distinguishing confirmed recipients from game loot messages that may only identify the initial looter. Officers can correct or delete history with an audit and deletion markers; no production data is to be modified during development. |
| L-19 | 2026-12-06 | Unscheduled raids | An officer may explicitly start an unscheduled raid in game. Track the observed raid roster for attendance and include the run and its drops in normal dated history and statistics. Unscheduled raids not explicitly started remain untracked. |
| L-20 | 2026-12-06 | Raid roster attendance | Count everyone observed in the raid group, including characters listed as disconnected. This is group membership, not proof of online availability. |

## Boundaries and implementation implications

These are constraints and design targets except where C-01 records implemented behavior.

- Existing [loot/attendance storage](../apps/api/src/db/schema.ts) and
  [append-only ingestion](../apps/api/src/services/ledgerSync.service.ts) are useful evidence,
  but recorded receipt does not prove eligibility, an upgrade, or a contested-roll loss.
- Existing [officer detection](../apps/addon/FlockSync/Officer.lua) is collection-related.
  Do not assume it grants loot-controller authority; distinguish collector, controller, and approver.
- Preserve same-guild/realm checks. Validate website permissions and character ownership server-side;
  clients cannot confer authority merely by declaring themselves officers.
- Keep shared DTOs/Zod validation in shared-types; API owns website policy and persistence;
  web owns choice/review UX; desktop/AppHelper transports snapshots; addon runs local contests.
- Website-to-game data is a snapshot, not an HTTP connection from Lua.
  Existing [bridge guidance](../DEPLOYMENT.md) applies; never overwrite helper data during play.
- Member self-service intentionally does not verify character ownership. Anyone who can sign
  in can create picks for eligible lineup characters, but cannot alter another account's picks
  unless an officer. Public registration is enabled by default; operators should assess who
  may register before using this feature.
- Validate the actual Interface 16001 roll events, localization, character identity, raid chat,
  loot permissions, and behavior for players without the addon before promising enforcement.
- Addon messages must respect the 255-byte limit, chunk above 250 bytes, and throttle.
  Lua remains 5.1, event-driven, and namespace-isolated; no polling or OS/file/network bypass.
- Snapshot revisions identify locked policy; mutable-record epoch conflict checks still apply.
  Use stable event IDs for retry-safe uploads; define reconciliation before enabling multiple writers.
- Preserve existing loot/attendance history. Awards, corrections, and point transactions need
  linked audit events; a stale sync must not resurrect a removed claim or double-charge points.

## Work tracker and dependencies

W-01 is complete. C-01 begins authorized development without encoding unresolved gameplay decisions.
The later full-feature phases below still depend on design approval and feasibility evidence.

| ID | Status | Deliverable | Depends on | Completion evidence |
| --- | --- | --- | --- | --- |
| W-01 | DONE | Capture ideas, tradeoffs, open decisions, and scope in this tracker. | None | This document; no runtime changes. |
| W-02 | IN_PROGRESS | Agree core raid rules, permissions, and initial feature scope. | W-01 | Several defaults are implemented, but unresolved cases in D-01 through D-11 and D-14/D-15 still need explicit disposition. |
| W-03 | IN_PROGRESS | Validate item source, member ownership, bridge limits, and game events. | W-01 | Automated boundaries and bridge checks pass; actual WoW Forever event/chat and item-eligibility behavior still need game verification. |
| W-04 | DONE FOR IMPLEMENTED SCOPE | Define shared contracts, persistence, audit, and migration design. | W-02, W-03 | Implemented contracts/migrations are validated by tests; this does not close unresolved design decisions. |
| W-05 | DONE (MANUAL ACCEPTANCE PENDING) | Implement website/API choices, officer controls, dated history and locked snapshots. | W-04 | API/web tests, workspace typecheck, affected builds and isolated server candidate pass. |
| W-06 | DONE (MANUAL ACCEPTANCE PENDING) | Implement desktop/AppHelper transport and snapshot verification. | W-05 | Parser/acknowledgement regressions, desktop build and isolated installer candidates pass. |
| W-07 | READY FOR GAME ACCEPTANCE | Implement addon eligibility, rolls, announcements, confirmed awards and raid capture. | W-06 | LuaJIT regression suite and addon candidates pass; actual game event/chat behavior remains unverified. |
| W-08 | READY FOR MAINTAINER ACCEPTANCE | Complete combined end-to-end acceptance and maintainer handoff. | W-07 | Isolated candidates and numbered checklist are ready; user-run game acceptance remains deferred. |
| W-09 | DEFERRED | Reconsider optional bad-luck automation and points economy. | W-08 | Separate approval of D-12/D-13 details; no automatic inclusion in the initial feature. |

## Acceptance tracker

Planned future checks only. No manual acceptance has passed; no production testing is authorized.

| ID | Status | Required outcome | Validation surface |
| --- | --- | --- | --- |
| A-01 | AUTOMATED_PASS; MANUAL_DEFERRED | Configured tiers/picks enforced; duplicate and invalid items rejected; members edit only authorized characters. | API validation/permissions and web UX |
| A-02 | AUTOMATED_PASS; MANUAL_DEFERRED | Lock/revision behavior is explicit; missing/stale imports cannot silently manage rolls. | API, desktop, AppHelper, addon |
| A-03 | AUTOMATED_PASS; GAME_DEFERRED | Higher tiers exclude lower ones; pass/absence and hard-reserve paths follow approved rules. | Lua fixtures plus controlled game check |
| A-04 | AUTOMATED_PASS; GAME_DEFERRED | Outsider, duplicate, wrong-range, late, tied, and non-addon-player rolls behave correctly. | Lua fixtures plus localized game events |
| A-05 | AUTOMATED_PASS; GAME_DEFERRED | Winner chat is accurate; delivery is separate; corrections and duplicate copies preserve history and pick rules. | Addon, ledger, round-trip sync |
| A-06 | AUTOMATED_PASS; GAME_DEFERRED | Unauthorized controllers, conflicting collectors, replayed sync, and restarts cannot silently corrupt outcomes. | Permissions, recovery, idempotency tests |
| A-07 | AUTOMATED_PASS; GAME_DEFERRED | Existing collection, loot history, attendance, and member addon workflows remain intact. | Relevant regressions, typecheck, affected builds |
| A-08 | DEFERRED | Point spending/refunds and bad-luck calculations follow approved, explainable rules. | Only if optional feature scope is authorized |

## Next discussion

Before full reservations or live rolling, resolve the remaining details in D-01, D-02 and D-06,
along with the other core decisions and feasibility findings.

## Commit checkpoints and acceptance gates

| ID | Status | Scope / suggested commit message | Acceptance gate |
| --- | --- | --- | --- |
| C-01 | DONE | Officer-only draft-session API and storage. | Committed on the loot branch. Initial checkpoint passed API/packaging tests and typecheck; see integration evidence below. |
| C-01B | DONE | Officer-only draft-session website. | Automated web/API tests, workspace typecheck, web build, isolated browser checks, and refreshed server ZIP; maintainer acceptance remains pending. |
| C-01C | DONE | Officer-managed per-raid hard reserves. | API regression, migration/backup/restore/wipe tests, workspace typecheck, affected builds, isolated browser checks and refreshed candidate ZIP passed. Maintainer acceptance remains pending. |
| C-02A | DONE | Live raid-plan link and member soft-reserve picks. | Permission/concurrency and lineup-change tests, isolated browser checks, builds and candidate ZIP. Maintainer acceptance remains pending; no character ownership or in-game enforcement. |
| C-02B | DONE | Officer locking, automatically refreshed snapshots, and safe raid/loot deletion. | Automated checks and isolated browser checks passed; user reported it looks like it works. Detailed checklist and combined end-to-end acceptance remain pending. In-game imports remain a later checkpoint. |
| C-03A | DONE | Transfer locked snapshots to the collector's helper file; no game consumption or rolling yet. | Committed as `0dea6f7`; automated transport, compatibility and isolation tests passed. Combined maintainer acceptance remains deferred. |
| C-03B | DONE | Addon snapshot selection, freshness confirmation and active-roll reconciliation contract. | Committed as `27ba5a1`; Lua 5.1 regressions passed. Actual game acceptance and integration with rolling remain pending. |
| C-03C.1 | DONE | Implement and test the offline roll-rule engine. | Committed in `1115dfd`; Lua 5.1 fixtures cover eligibility, tiers, hard reserves, valid rolls and ties. |
| C-03C.2 | DONE | Persist and synchronize confirmed awards and consumed picks, and handle conflicting collectors. | Committed as `1115dfd`; automated checks passed. Offline clients cannot guarantee exclusive control without coordination. Combined game acceptance remains deferred. |
| C-03C.3 | READY FOR GAME ACCEPTANCE | Connect roll engine and shared outcomes to addon controls, native roll events, announcements and manual delivery confirmation. | Committed as `c254ea0`; automated Lua regressions and typecheck passed. Actual WoW Forever event, chat, identity, interruption and delivery behavior remain unverified; combined game acceptance is deferred. Do not treat this candidate as a release. |
| C-04A.1 | DONE | Add API-only scheduled-run storage and audited legacy deletions. | Committed as `5b47f46`; API regression suite, migration/backup/restore, permissions, old-ledger replay and typecheck passed. |
| C-04A.2 | DONE | Add API-only storage for explicitly started unscheduled raids. | Committed as `ecd83c2`; API regression suite (37 tests), populated-history migration, retry/deletion checks and typecheck passed. |
| C-04A | DONE | Store dated raid runs and audited corrections; preserve old records as unknown. | API, local capture, offline idempotent sync, officer corrections/deletion, and website history are implemented; automated checks pass. |
| C-04B.1 | DONE | Add a private manual-run roster capture foundation. | Committed as `8a49d5d`; Lua 5.1 syntax and focused regressions, workspace typecheck and isolated addon candidates passed. Combined game acceptance remains pending. |
| C-04B.2 | DONE | Provide an officer-only dated occurrence preview. | Committed as `c4103fb`; seven focused API regressions, affected build and workspace typecheck passed; server candidate packaged and checked. |
| C-04B.3 | DONE | Transfer dated previews to the collector helper file. | Committed as `c77b47a`; automated bridge tests passed. In-game use and combined game acceptance remain pending. |
| C-04B.4 | READY | Bind raid plans to their guild and prevent cross-guild sync switches. | API production and desktop bridge regressions, migration/backup/restore, affected builds, typecheck and development candidates; administrator review, in-game use and combined game acceptance remain pending. |
| C-04B | DONE (game acceptance pending) | Let a collector start a scheduled or officer-triggered unscheduled raid and capture participants and loot offline. | Scheduled/manual controls, roster union, assigned bench, safe pause/reload behavior, offline sync and separate confirmed-award/initial-looter provenance implemented; automated tests pass. |
| C-04C | DONE (game acceptance pending) | Add dated raid history, corrections and scheduled-only statistics on the website. | Verified runs alone count; unrecorded issued occurrences require officer confirmation; corrections and deletions are audited; legacy ledger data is labeled unknown and excluded. |
| C-04D | READY FOR MAINTAINER TEST | Verify the combined scheduled-history flow and prepare isolated candidates. | Automated suites/builds and candidate packaging pass. One combined isolated game/web/desktop test remains deferred; no deployment or publication. |

### C-01: draft-session contract and limitations

- Officer/admin only: `GET/POST /api/loot/sessions`, `GET/PUT /api/loot/sessions/:id`,
  and `GET /api/loot/sessions/:id/history`. Members cannot use these endpoints.
- Create body: `name`, `instanceName`, `scheduledAt` (UTC epoch seconds), and ordered
  `tiers` containing `name` and `picks`. No gameplay defaults; officer supplies every tier.
- Provisional resource bounds: 1-10 uniquely named tiers, 1-20 picks each, 80-character
  session/instance names, and 40-character tier names. These are validation bounds, not guild rules.
- Update uses the same fields plus `expectedRevision` and a 3-500-character `reason`.
  The server owns ID, actor, status, revision, and timestamps; client overrides are rejected.
- Status is only `DRAFT`. Revisions prevent stale overwrites; timestamps must increase in
  epoch seconds. A same-second save or server clock rollback returns explicit HTTP 409.
- Lists use `limit` (default 50, maximum 100) and `offset` (default 0, maximum 1000000).
  Audit history records actor ID/name and before/after snapshots atomically with each change.
- Actor provenance survives account deletion. Backups preserve sessions/history; guild wipe
  clears both after its safety backup. Additive migration preserves existing guild records.
- C-01 itself has no website UI, item selections/catalog, hard reserves, locking, bridge payloads,
  roll handling, awards, points, or bad-luck automation. C-01B adds only the draft website.
- Verified 2026-11-04 with `pnpm --filter @flocksync/api test:production`, `pnpm run typecheck`,
  `node --test deploy/test/packaging.test.mjs`, and the remote-server packager.
  No live deployment or game/browser acceptance performed. The source ZIP is a local development
  candidate, not a versioned release; existing release notes/manifest are not evidence for it.
- On 2026-12-06, main's four newer migrations were integrated ahead of loot migration 0008.
  The merged tree passed 25 API production tests, 2 packaging regressions, workspace typecheck,
  and API/web/backup container builds. An upgrade test verifies previous loot-branch draft and
  audit rows survive; this is not evidence of live deployment or game acceptance.

### C-01B manual acceptance (pending maintainer report)

Automated browser checks on 2026-12-06 used an isolated disposable database: officer create/edit,
1/2/2 defaults, tier add/remove, stale-save conflict with retained edits, navigation warning,
and member denial passed. Temporary services stopped and test data removed. These checks do not
replace maintainer acceptance.

Use the refreshed `release/FlockSync_Remote_Server_Deploy.zip` only in an isolated test
environment with its own disposable database and test accounts; do not use production data.

1. Extract the candidate ZIP to a separate directory. Follow [DEPLOYMENT.md](../DEPLOYMENT.md)
   for test-server prerequisites, using a disposable configuration and backup location.
2. Sign in as an officer; open **Loot Drafts**. Confirm three initial tiers show 1/2/2 picks.
3. Enter a raid name, instance and UTC time; adjust/add/remove tiers, then create the draft.
   Refresh and edit it with a reason; the revision should increase.
4. In a second officer session, update the same draft. Attempt to save the stale first session;
   expect an error and retained unsaved edits. Refresh the list and explicitly reload the draft.
5. Sign in as a member and confirm **Loot Drafts** is absent; the API also rejects member access.
6. Stop the disposable services and remove only the explicitly created test directory/data.
   Report unexpected UI behavior, errors, and browser/timezone used. No in-game testing applies yet.

Manual acceptance is not yet passed. Reservations, addon sync and rolling are release blockers.

### C-01C hard-reserve contract and manual acceptance

- Officers and admins can add or remove a hard reserve on a draft raid. Each item ID
  has at most one recipient in that raid; the same item may be reserved in another raid.
- A synced roster character is saved with its GUID, name and realm as an identifying
  snapshot. A guest is entered by first and last character name. Guest identity matching,
  ambiguity and presence checks in game remain unresolved; this is not proof of eligibility.
- Officers supply a reason for additions and removals. Separate, transactional hard-reserve
  history records actor, reason and the reserve snapshot, including after removal. A stale
  removal cannot delete a replacement reserve. `GET /api/loot/sessions/:id/hard-reserves/history`
  exposes that history to officers; the draft history remains separate.
- Item IDs are not validated against a complete raid catalog. The website links to Wowhead
  and displays a name when available; the ID remains visible when lookup fails.
- This checkpoint does **not** implement member choices, lock/snapshot, bridge sync, addon
  enforcement, rolls, awards, or handling absent recipients. Those remain distribution blockers.
- On 2026-12-06, 26 API production tests, 3 web draft tests, 2 packaging tests, workspace
  typecheck and API/web builds passed. Isolated browser checks covered roster and guest
  entry, duplicate rejection, removal and the unsaved-form warning. The candidate ZIP was
  inspected for changed sources and excluded private state. Temporary test services stopped
  and their disposable data was removed. These checks do not replace maintainer acceptance.

Maintainer acceptance is pending. Use the refreshed
`release/FlockSync_Remote_Server_Deploy.zip` only in an isolated test environment with
its own disposable configuration, database, backup location and test accounts.

1. Extract the candidate separately and follow [DEPLOYMENT.md](../DEPLOYMENT.md) with
   disposable test settings; do not connect it to production or actual SavedVariables.
2. Sign in as an officer and create or select a draft raid. Add a hard reserve using an
   item ID, a synced test roster character and a reason; expect the character and item ID.
3. Add a different item for a guest using first and last character name. Attempt a second
   reserve for an already reserved item; expect a conflict and the original to remain.
4. Enter a removal reason and remove a reserve; confirm it disappears. Add the item again
   for a different recipient. A member must not see the officer page or access its API.
5. Stop the disposable services and remove only the explicitly created test directory and
   data. Report unexpected behavior, error messages and browser used.
6. Game checks are deferred: no addon integration exists in this checkpoint. Do not treat
   browser checks as evidence that a reserve affects loot or rolls.

### C-02A: member soft reserves and pending manual acceptance

- An officer links a dated loot draft to a saved `RAID` plan. This exposes that draft's
  soft-reserve view to signed-in users; the plan is live, not a copied snapshot. Assigned
  and benched characters that exist on the synced roster are eligible for new picks.
- Any signed-in user may add picks for any number of eligible characters. A pick is
  editable/removable only by its creator or an officer, and an officer edit retains the
  original creator. All signed-in users see the picks. Public registration is on by default,
  so an operator should assess account access before using this feature.
- Per character, tier capacities are enforced and an item ID cannot be repeated across tiers.
  Stale edits and removals are rejected using pick revisions; a same-second edit may need a
  retry because server epoch timestamps must increase. Pick changes are recorded atomically.
- If a character leaves the live lineup or roster, the pick remains visible and is marked
  ineligible; no new or edited picks are accepted for that character. An author or officer
  may remove it. If a plan ceases to be a raid plan, adding/editing stops and
  the page reports it unavailable. C-02B changes deletion as described below.
  Relinking or changing tiers requires removing existing
  picks first, avoiding silent changes to their meaning. These picks are not yet sent to WoW.
- Automated checks covered API authorization, author/officer access, capacity, duplicates,
  concurrency, audit rollback, lineup changes, restart, backup/restore and wipe. Workspace
  typecheck, affected builds, draft/packaging tests and isolated browser checks passed.
  Temporary test services stopped and disposable test data was removed. The web build warned
  that a minified JavaScript chunk exceeds 500 kB; it completed successfully.

The user reported that this checkpoint works; detailed checklist results were not provided.
Use
`release/FlockSync_Remote_Server_Deploy.zip` only with a disposable test database,
configuration, backup location, and test accounts; no production or SavedVariables.

1. Extract the candidate separately and follow [DEPLOYMENT.md](../DEPLOYMENT.md) for a
   disposable test server. Create an officer and two member accounts, plus a test raid plan
   with one roster character in the lineup and another on the bench.
2. As officer, select a dated loot draft and link the raid plan. As the first member, open
   **Soft Reserves**, select that raid, add picks for both lineup and bench characters, and
   edit one. Expect the configured tier limits and duplicate-item rejection to apply.
3. As the second member, confirm both picks are visible but have no edit/remove controls;
   add and remove a different pick for a listed character. As officer, confirm either
   member's picks can be edited or removed.
4. Remove a character from the linked plan and refresh the raid: the existing pick should
   remain visibly marked as not on the plan; attempts to add or edit for it should fail.
   With picks present, attempts to change tiers or relink the plan should be rejected.
5. Stop the disposable services and remove only the explicitly created test directory/data.
   Report the browser, results, errors and any unexpected behavior. Game checks are deferred:
   at C-02A, locking, bridge sync and in-game roll enforcement were not implemented.

### C-02B: locked snapshots and pending maintainer acceptance

- Officers can lock, reopen or archive a dated loot raid with a reason. Locking requires a
  valid linked raid plan and produces a revisioned snapshot. Members can see locked hard
  reserves but cannot modify locked picks; officers can override them with a reason.
- Plan changes, character purges and relevant roster identity syncs refresh affected locked
  snapshots transactionally. Picks for characters no longer on the plan or roster remain
  visible as excluded; guest hard reserves remain. Changes to a plan containing locked loot
  require a reason and a current linked-raid list. Converting that plan away from `RAID` is
  blocked until locked loot is reopened or moved.
- Deleting a plan with linked loot raids requires choosing to move all to another `RAID`
  plan or archive all. A changed linked-raid list rejects stale confirmation. Cancel does
  nothing. Archiving hides the loot raid from normal lists but retains its history; a loot
  raid can also be archived independently. Lock history is accessible to officers through
  the API, not yet through a dedicated website history screen.
- Automated API production checks cover authorization, stale revisions, snapshot refresh,
  guest reserves, rollback, migration, backup/restore and wipe. Isolated browser checks
  covered officer lock, member visibility, cancel and move; temporary services were stopped
  and disposable data removed. Workspace typecheck, API/web builds and web tests passed.
  The web build still reports a chunk exceeding 500 kB. The user reported it looks like it
  works; individual checklist results and combined end-to-end acceptance remain pending.

Maintainer test, possible now (not production):

1. Extract the refreshed `release/FlockSync_Remote_Server_Deploy.zip` into a separate test
   directory. Follow [DEPLOYMENT.md](../DEPLOYMENT.md) using disposable configuration,
   database, backup storage and officer/member accounts; never use production data.
2. Create two raid plans and link a loot raid with a lineup/bench test character, a soft
   pick and a guest hard reserve. As officer, lock it with a reason. Confirm the member
   sees the guest reserve and cannot change the locked pick.
3. As officer, override a locked pick with a reason; confirm the snapshot revision increases.
   Remove the picked character from the linked plan with a reason and refresh: the pick
   should be marked excluded and the guest reserve retained.
4. With two loot raids linked to the plan, initiate deletion and cancel: both raids and the
   plan must remain. Retry, choose the second plan and move all: the old plan disappears
   and both loot raids point to the second plan. In a separate disposable setup repeat with
   archive all and confirm the raids disappear from normal lists while history remains.
5. Reopen one locked raid and confirm members can edit their own picks again. Archive a
   loot raid independently and confirm its raid plan remains. Report the browser, results,
   any errors and unexpected behavior.
6. Stop the disposable services and remove only the test directory/data you created. At
   C-02B, game testing was deferred: addon import, roll and award enforcement were not
   implemented. Do not test against real SavedVariables.

### C-03A: locked snapshot transport and combined test handoff

- An opted-in desktop receives all locked raids and writes them to the helper file. Draft
  and archived raids are excluded. Older desktops receive the original response shape;
  a newer desktop reports when an older server lacks loot support. Regular sync continues
  even when loot is unavailable, and the previous helper loot is not retained.
- A locked snapshot keeps the guild identity from when it was locked, even after updates.
  If a snapshot has no guild binding, sync reports it as unavailable: an officer must
  verify the server guild and the raid's intended guild before reopening and relocking it.
  A snapshot bound to a different guild also blocks loot transfer; do not relock it under
  another guild without verifying that the raid and its data belong there. Guild matching
  follows the existing name-based connected-realm behavior.
- Workspace typecheck, the API production suite (33 tests), desktop bridge/helper/contract/
  watcher tests (13 tests), and affected API/shared/desktop builds passed. A disposable
  real API-to-desktop test verified transfer and clearing after reopening. The refreshed
  server ZIP was checked for matching changed source hashes and excluded sensitive paths.
  Isolated unsigned desktop installer and portable test candidates were built; the
  packaged main bundle matched the built output. These candidates retain the old desktop
  version and are not release downloads. Temporary test services were stopped and their
  disposable data removed.
- This checkpoint does not import loot in game or implement selection, stale confirmation,
  rolling or awards. C-03B/C and combined maintainer acceptance remain release/distribution
  blockers. This checkpoint was committed as `0dea6f7`.

Combined maintainer test (deferred until the full feature is ready; never use production):

1. Use the final test candidate server package and desktop build provided in the handoff,
   plus the matching future addon candidates. Set up a separate test server, disposable
   database, backup storage, officer/member accounts, isolated Windows user profile and
   WoW-like client/account directory. Follow [DEPLOYMENT.md](../DEPLOYMENT.md); do not use
   real configuration or SavedVariables.
2. On the test website, create a raid plan and loot raid, assign test characters, add
   tiered picks and a guest hard reserve, then lock it as an officer. Confirm member
   visibility and that member edits are blocked while locked. Verify officer overrides,
   revision updates, reopening and safe plan move/archive behavior.
3. With the test client logged out, sync using the candidate desktop and test account.
   Confirm the log reports the locked raid count and the disposable helper file contains
   the locked snapshots. Reopen or archive a raid and sync again: its old snapshot should
   no longer be present. If guild binding is unknown or mismatched, confirm the explicit
   warning and no partial loot transfer; verify the guild before any reopen/relock.
4. Once C-03B/C candidates exist, log into the test game client and verify raid selection,
   last-sync display, stale confirmation and an update during an active roll. Then verify
   tier eligibility, announcements and confirmed awards against the finalized gameplay
   decisions. These game behaviors do not exist at C-03A and cannot yet pass acceptance.
5. Report candidate versions, actions, expected versus actual results, logs/errors and
   any unexpected behavior. Stop only the disposable services you started and remove
   only your explicitly created test files/data; leave real installations and data intact.

### C-03B: addon selection and confirmation

- `/fs loot` opens the Loot Raids tab. A same-guild authorized collector with officer
  status can see every locked raid returned by the desktop sync. The tab displays the
  sync time in local time and requires explicit confirmation on every selection; no
  assumed stale-age threshold silently grants permission. Selection is session-only.
- Missing, malformed, unavailable, pre-reset, future-dated or wrong-guild data is
  rejected with a visible message. A changed helper payload invalidates confirmation;
  removal clears the selection. Guild/authorization loss and database reset revoke
  access. Only the desktop helper is used: loot snapshots are not broadcast to members.
- A tested in-memory pinning contract keeps an active roll's original snapshot while
  a newer one is loaded and requires confirmation of the replacement afterward.
  There is **no actual roll implementation yet**: C-03C must integrate that contract,
  validate all gameplay inputs and implement the separately approved contest rules.
  Reload/logout ends this session-only state; active-roll recovery is still D-15.
- Automated Lua 5.1 syntax and addon regressions and workspace typecheck passed.
  Addon ZIPs are isolated development candidates using the existing version; they are
  not release downloads. Game behavior and the combined checklist above are untested.
  Prepare the changed main addon's TOC version only when a commit is authorized.

For the deferred combined test, use the eventual final candidate bundle and safe setup
above. After logout and successful desktop sync, log into the test game client as the
authorized same-guild collector, open `/fs loot`, and check the locked raids and sync
time. Select one and cancel, then select and confirm it; cancel must not select it.
Reopen/archive or update a raid on the test website, log out, sync and log in again:
the removed raid must disappear and any selection requires fresh confirmation. Test
wrong-guild/missing-helper warnings with disposable data. Verify pinned active-roll
behavior only after C-03C exists; report results and errors, then clean up as above.

### C-03C.1: roll rules, not live rolling

- The isolated rule engine models officer-closed tier windows, online/present raid
  eligibility, first valid 1-100 roll, absent or consumed hard reserves, consumed and
  excluded picks, tied-player rerolls and officer-decided fallback. Ambiguous guest
  names, malformed snapshots and empty tied rerolls stop rather than guess.
- Lua 5.1 fixtures exercise those rules with mocked raid members. Confirmation marks
  the reservation consumed in the controller's in-memory set immediately, but the
  engine is not connected to WoW events, the UI, announcements, distribution or the
  server and does not persist awards. **Do not use it to manage actual loot.**
- A real raid roster/event adapter must recheck current presence and recognize localized
  native roll messages. A later integration must pin the selected snapshot, keep the roll
  window open until the officer closes it, preserve confirmed outcomes across reloads,
  synchronize award and consumption state via logout, desktop sync and login, and surface conflicts. No assumption that
  offline collectors can guarantee exclusive control is acceptable.
- Automated Lua 5.1 tests and workspace typecheck passed. The isolated addon ZIP is a
  development candidate with an unchanged TOC version, not a release. No game acceptance
  was performed; the combined test remains deferred until the remaining checkpoints.

### C-03C.2: offline confirmed awards and recovery

- Award records are validated against the original locked snapshot. The server stores
  awards transactionally, rejects conflicting controllers and duplicate consumption,
  and accepts exact retries. Soft-pick revisions are tracked separately; editing a pick
  does not consume its new revision. Website reserve rows show synced consumption.
- The addon has a persistent pending queue and immediate local consumption, and the
  desktop sends awards and requires exact server acknowledgement. This is foundation
  code only: no game-facing action currently invokes award confirmation.
- On reset, desktop retains the SavedVariables unchanged, receives the reset without
  uploading pending awards, and reports a warning. At login the addon moves pre-reset
  awards to a separate guild-scoped review queue; newer pending awards remain queued.
  Run `/fs loot review` to inspect the local queues. After consulting an officer,
  `/fs loot hold <award ID>` moves a conflicting pending award to review and
  `/fs loot retry <award ID>` requeues a held award, both with confirmation. Pre-reset
  awards cannot be reuploaded. Held awards still count as consumed locally, and neither
  operation changes or overwrites the server's records.
- Controller conflicts are detected only on upload. They stop the upload and retain
  all pending records until an officer reviews them; a manual hold does not prove which
  award was correct or create a server-side correction. Only one controller can upload
  awards for a raid; explicit handoff and server-side correction remain future work.
- Automated API production, desktop/web focused tests, Lua 5.1 addon regressions,
  workspace typecheck and affected builds passed. A disposable API and simulated
  SavedVariables were used for award transfer and reset recovery; its service stopped.
  These tests do not establish WoW event behavior or manual game acceptance.
- Desktop and addon builds are unsigned development candidates with unchanged component
  versions; the deployment ZIP is likewise a development candidate, not a release.
  No production service was changed. Do not publish any candidate.

#### Deferred combined acceptance checklist

1. Once all development is complete, use the final integrated addon, desktop and server
   test candidates with an isolated test server, test account, disposable client folder
   and Windows profile. Never use real SavedVariables or production configuration.
2. On the test website create a raid, link its lineup, add multiple tiers and an officer
   hard reserve, then lock it. With the test client logged out, desktop-sync and log in;
   verify raid identity, sync time and explicit selection confirmation.
3. In a controlled raid, use one designated officer controller. Open `/fs loot`, confirm
   the raid and sync time, choose **Manage rolls**, enter a dropped item's numeric ID and
   start. Test hard reserves, absent/offline participants, priority tiers, first valid
   native `/roll 1-100`, wrong ranges, outsiders, ties and manual closure. Check the
   displayed counted rolls, eligible-player and winner raid-chat messages and actual
   client locale behavior. The loot master delivers manually; only after the recipient
   has received the item should the officer press **Confirm received** and accept.
4. Repeat an item and verify locally consumed reservations are excluded. Log out, sync,
   refresh the test website and log in on a second collector; confirm the correct
   reservation revision is marked consumed. Exercise duplicate retries and conflicting
   offline controllers; verify errors are visible and no awards are silently lost.
5. Before delivery, test logout/reload and raid or officer-access loss. An interrupted
   contest must stop and require **Cancel / review**; no winner is reconstructed.
   If physical delivery happened before interruption, do not restart that reserve:
   investigate and reconcile it with the officers through the test website and a fresh
   locked snapshot first. The interrupted marker is saved only when WoW writes
   SavedVariables; a client crash may lose it. Native system roll messages do not carry
   a contest/window ID: a delayed previous-window roll arriving in a newly opened window
   cannot always be distinguished from a new roll. Coordinate rerolls and review the
   chat before confirming delivery.
6. Test reset/reconciliation only with disposable data: verify the desktop warning,
   log in, inspect `/fs loot review`, and verify pre-reset awards cannot be retried.
   Exercise conflicting-controller hold/retry and confirm records are retained.
7. With the finished raid-history controls, explicitly track one scheduled occurrence
   and one separate unscheduled raid. Change the group during each run, including a
   disconnected roster member, and assign a scheduled bench member. After logout,
   desktop sync and login, expect one verified entry per run, the roster union and
   clearly labeled assigned bench. An unscheduled raid not started by an officer must
   not enter the new statistics.
8. Exercise reload, officer/guild loss, multiple controllers, stale schedules, delayed
   sync and resets with disposable records. Confirm interruptions and conflicts are
   visible and preserved. Check confirmed recipients versus initial-looter messages,
   identical item copies, officer corrections and deletion replay; legacy entries
   remain in the unknown block and do not count in the new statistics.
9. Report exact actions, expected versus actual results and errors. Stop the test
   services and remove only the explicitly created test data/profile; do not touch live
   configuration. Game acceptance and release readiness remain pending that report.

### C-03C.3: game-facing loot controller candidate

- The selected locked raid is pinned for each contest. `/fs loot` now provides item-ID
  start, manual roll-window closure, eligible/recorded roll display, winner suggestion,
  explicit delivered-item confirmation, and confirmed cancellation/review. Only the
  current controller immediately consumes a confirmed reservation. Website and other
  collectors receive it only after logout, desktop sync and login.
- Native system messages are parsed against the client's `RANDOM_ROLL_RESULT`, including
  positional formats, and matched to a validated live roster. Unsupported formats,
  ambiguous names, unreadable raid data, authorization loss and raid loss stop rather
  than guess. The addon cannot prevent other players from typing `/roll`, distribute
  items, detect all chat-send failures, or coordinate offline controllers automatically.
- A saved interruption marker prevents automatic resumption after a normal reload/logout.
  Cancellation does not record delivery or reconstruct a lost winner. A physical delivery
  made before interruption needs human reconciliation before any further use of that
  reserve; there is no automated correction in this checkpoint.
- All 26 addon Lua 5.1 regression files and syntax checks, plus workspace typecheck,
  passed with simulated events. These fixtures do not prove WoW Forever's actual
  localized system messages, raid API behavior, chat delivery or loot permissions.
  Controlled game acceptance, the checklist above and a final version bump are still
  required before commit/release readiness. No deployment or publication is authorized.

### C-04: scheduled raid attendance and dated loot history

**Status: Development implemented; the combined maintainer game acceptance remains
deferred.** The current attendance page now derives statistics from verified dated
raid-history records. Unverified runs and unknown/legacy ledger activity are shown
separately and excluded from those statistics. Do not delete or reset existing data
to simulate the new behavior.

- A scheduled plan is recurring, not an actual run. Keep each occurrence's date,
  plan identity, time zone and schedule snapshot so later edits or deletion of the
  plan cannot silently rewrite history. Never infer that an untracked occurrence
  happened: display it as unverified, outside the attendance denominator, until an
  officer confirms or records it. Handle overnight schedules and daylight-saving
  transitions explicitly; avoid generating historical occurrences from a plan that
  did not yet exist or whose previous schedule is unknown.
- One designated collector explicitly chooses the scheduled occurrence in game and
  starts tracking. Capture the initial raid roster and event-driven roster changes
  while active; union characters observed during that run. Preserve the plan's
  assigned bench separately and credit it as agreed, with clear labeling that bench
  assignment is not proof of actual availability. Officers and admins may correct
  the dated attendance. Each verified occurrence contributes at most one raid to a
  player and the denominator, even when multiple bosses were killed.
- Alternatively, an officer may explicitly start an **unscheduled** run in game. Use
  the live raid roster and its changes, without inventing a scheduled plan or assigned
  bench; an officer can make later corrections. Show it as unscheduled in the dated
  history, track its loot and count it as a normal verified occurrence. Never create
  a run merely because a player joined an otherwise unscheduled raid. Officers should
  not start both scheduled and unscheduled records for the same raid; independently
  operating offline controllers cannot detect that conflict automatically.
- No collector or synchronized snapshot means presence cannot be reconstructed
  automatically. The website lists ended, immutable server-issued occurrences with
  no history; an officer must select observed attendance and provide an audit reason
  before the verified record is created. Officers can also correct an existing run.
  Occurrences that were never issued to a client are not inferred from a changed
  current plan. Define and test run start/end, reload, delayed sync, multiple
  collectors, schedule updates and guild identity without silently joining a
  different occurrence. Do not use a time-and-instance guess for legacy records.
- Preserve existing boss snapshots and loot entries under **Unknown / legacy**,
  excluded from the new statistics. Officers can inspect and delete a run or an
  individual attendance/loot entry from history. Deletion is an audited tombstone,
  not silent permanent erasure: old SavedVariables, retries and multiple collectors
  must not resurrect removed records. Record actor, time and before/after details for
  corrections; surface conflicts rather than overwriting newer edits. No production
  deletion, database reset or migration has been performed.
- Include confirmed hard/soft-reserve awards and other epic-or-better loot in the
  dated run. Confirmed delivery identifies the final recipient; a game loot message
  may only identify the initial looter, not a later trade. Label this distinction,
  permit officer corrections and avoid counting the same award twice while preserving
  distinct identical item copies. Unmatched or ambiguous records must remain visible
  for review rather than being silently assigned or discarded.
- Compatibility and release gates include old clients and retained SavedVariables,
  backfill ambiguity, authorization, retries, sync/reset conflicts, migration and
  backup/restore, offline outages, item-message localization and the combined
  controlled-game checklist. Implement in the C-04 checkpoints above; passing mocked
  tests alone does not establish in-game correctness.

#### C-04B.1: local manual-roster foundation

- Private addon functions can start, pause, resume and finish a manual-run capture.
  Nothing invokes them from the UI or starts a run automatically. Roster events record
  the union of raid GUIDs, including disconnected members even when their names or
  connection status are unavailable. A missing, duplicated or secret GUID, missing
  controller, unreadable raid or overfull union pauses capture without partially
  changing the roster.
- Logout/reload, loss of guild/officer identity, leaving the raid and database resets
  pause an active run without deleting it. Only the original controller in the same
  guild can resume or finish; a changed reset marker holds the record for future review.
  Finished runs remain local and unacknowledged. No desktop upload or server merge is
  implemented, and local IDs are not yet API UUIDs; the future bridge must map them
  deterministically, handle exact acknowledgement and reset/deletion conflicts, and
  preserve officer corrections before any controls are enabled.
- Dated scheduled occurrence transport and snapshot validation, assigned bench,
  start/stop controls, loot linkage and cross-controller conflict handling remain
  pending. The legacy attendance page and collection have not changed. The 300-person
  union and 1,000-run local queue limits fail closed instead of discarding records.
- Lua 5.1 syntax checks and the manual-capture, native-roster and award-persistence
  regressions passed; workspace typecheck passed. Isolated addon candidate ZIPs were
  built and changed-source hashes checked. No version was bumped, no service was
  deployed and no real SavedVariables were accessed. Actual game acceptance remains
  deferred until the full feature is ready; this candidate is not a release.

#### C-04B.2: dated occurrence preview

- The officer/admin-only `GET /api/raid-history/occurrence?raidTeamId=<uuid>&localDate=YYYY-MM-DD`
  accepts a raid plan ID and explicit local date. It does not create history. A valid preview copies the
  plan's schedule, time zone and assigned bench, and resolves exact start and end
  epochs, including overnight runs. Its SHA-256 fingerprint is a change detector,
  not an authorization signature; future upload handling must compare the complete
  trusted snapshot and reject stale edits.
- A non-raid plan, wrong weekday, invalid time zone or bench, same start/end time,
  ambiguous or unresolvable local time, plan last changed at/after the start, or an
  existing **or deleted** run returns an explicit unavailable reason. A skipped
  daylight-saving time is unresolvable; repeated times are ambiguous, not guessed.
  Historical sub-minute offsets are also unresolvable because the existing history
  contract requires whole-minute start epochs.
  The conservative plan-change rule may also reject an old run after a harmless
  lineup edit, because the old plan is not versioned. Officers can use later history
  correction workflows rather than fabricate an old schedule.
- This endpoint is a prerequisite only. C-04B.3 transports its previews to the helper,
  but they cannot yet be selected in game. No scheduled capture, bench credit, upload, loot
  linkage, new website statistics or historic occurrence generation is implemented.
  Existing client sync responses remain unchanged.
- Seven focused API regressions passed, including authorization, history/tombstone
  handling and existing sync compatibility. The API/shared build and workspace
  typecheck passed. The remote-server development ZIP was rebuilt; changed source
  hashes and exclusion of sensitive/generated data were verified. Disposable test
  services stopped. No deployment, publication, version bump or game acceptance
  occurred.

#### C-04B.3: dated preview transport

- New desktop clients negotiate dated previews explicitly. The server returns each
  raid plan's matching dates from the preceding local calendar day through the next
  14 local days, with immutable schedule/bench snapshots or explicit unavailable
  reasons. This is a preview window, not evidence that a raid happened, and does not
  create history. Invalid time zones and more than 100 raid teams are surfaced rather
  than silently skipped or truncated. Desktop writes the validated response to the
  helper and reports invalid plans, unavailable previews and older servers.
- C-04B.4 subsequently added durable plan ownership and rejects a different known guild
  for both old and new clients. Old clients still do not receive the new preview field.
  Helper timestamp, reset, authorization, duplicate and stale-snapshot checks are still
  required before the addon uses these previews.
- Ten focused API tests and ten desktop tests passed, including concurrent guild
  bootstrap, deleted history, old-server compatibility and a real disposable
  API-to-desktop-to-helper round trip. API and desktop builds and workspace typecheck
  passed. The server ZIP and unsigned isolated desktop candidates were rebuilt and
  their packaged source checked. Test services stopped; no production data, deployment,
  publication or manual game acceptance was involved.

#### C-04B.4: durable raid-plan guild binding

- New plans bind to the current server guild at creation. Plans created before the first
  guild sync, and all existing plans when upgrading, remain unbound: an old server's guild
  identity may have changed, so migration must not guess ownership. The first valid guild
  sync can establish the identity even when unbound plans exist; previews remain unavailable
  until every RAID plan is reviewed. A different named guild is rejected atomically for
  old and new sync clients; same-name connected-realm collectors remain supported.
- An administrator must independently verify each unbound plan belongs to the displayed
  server guild. The admin-only API exposes `GET /api/raids/:id/guild-binding` and
  `POST /api/raids/:id/guild-binding` with `expectedGuildName` and a review `reason`.
  The POST fails if the guild changed or the plan is already bound; it records the actor,
  timestamp and reason. There is no website review screen or binding replacement in this
  checkpoint. A mismatched binding needs investigation, not automatic rebinding or deletion.
  Deleted plan bindings remain in database backups, although their API endpoint returns 404.
- Guild names are collector-supplied identifiers, not cryptographic proof; a sync with no
  collector guild retains legacy non-preview upload behavior. This safeguard does not
  prove ownership or protect against an authorized collector misreporting its guild.
  Do not enable in-game use without the freshness, authorization, reset, conflict and
  snapshot validation described above. An administrator-friendly review workflow and
  combined game acceptance remain distribution blockers.
- The API production suite passed 45 tests, and eight desktop compatibility/bridge
  tests passed, including unavailable-preview reporting and a disposable API-to-helper
  round trip. Migration, authorization, cross-version conflict, connected realms,
  backup, restore and wipe were exercised. API/shared/desktop builds and workspace
  typecheck passed. Development artifacts are not published or deployed.
- Deferred combined acceptance: in an isolated test server and profile, create a plan
  before the first guild sync and verify the desktop reports unavailable previews.
  Independently verify the plan and server guild, then use an admin account to inspect
  the binding and submit the exact guild name and review reason. Confirm previews become
  available, a different guild is rejected without changing the roster, and same-name
  connected realms still sync. Test old-client compatibility with disposable data.
  Report actual results/errors, stop test services, and remove only the explicitly
  created test data/profile. Do not run these checks against production.

#### C-04A.1: API storage foundation

- An officer/admin API can create a dated, unverified or manually verified occurrence
  for an existing RAID plan. The supplied start must match its current weekday, start
  time and IANA time zone; future occurrences cannot be verified. The plan's name,
  instance and schedule are copied into the record, so later plan edits do not rewrite
  history. An explicitly recorded past occurrence is an officer assertion, not proof
  that today's schedule was in effect then. Duplicate plan/local-date occurrences,
  including a repeated DST hour or deleted occurrence, are rejected.
- Officers/admins can correct roster, bench and **manually entered** loot, or delete a
  run. Revision checks reject stale edits; updates require a newer server epoch and a
  reason. Every change and deletion retains the actor, reason, before/after record and
  a deletion marker. The manual API cannot claim that an entry is a confirmed award.
  Confirmed awards and captured drops are not linked to these runs yet.
- Existing loot and attendance tables are preserved. Officer/admin legacy-delete APIs
  hide individual entries with an audited deletion marker rather than erasing the row;
  a tested old-ledger upload cannot make a hidden entry visible again. Until C-04C,
  undeleted legacy records still appear in the existing page and affect its old
  statistics; there is no unknown-history UI yet.
- All 36 API production tests, including the new migration, permissions,
  rollback, replay, restart and backup/restore checks, passed. Workspace typecheck and
  API/shared builds passed. The server development ZIP was rebuilt and checked against
  changed source hashes and for excluded data. No production service was changed;
  temporary test services stopped. The ZIP is not a release or a complete feature.

Testing available now (isolated only):

1. Run `pnpm --filter @flocksync/api test:production` from the repository root.
   Expect all tests to pass; they start disposable local services, then stop them and
   remove their test databases. Report any errors and do not point them at production.
2. The rebuilt `release\FlockSync_Remote_Server_Deploy.zip` is a development candidate.
   Do not deploy it to production. Its API has no website buttons for this work.

Deferred: once C-04B/C are implemented, use the combined isolated game checklist above
to verify scheduled occurrences, an officer-started unscheduled run and an unstarted
unscheduled raid, changing raid/bench participation, offline recovery, final award
versus initial-looter history, officer corrections and legacy deletion.
Report expected versus actual results and errors; stop the test services and remove only
the explicitly created test data. Game acceptance and release readiness remain blocked.

#### C-04A.2: unscheduled raid storage

- The API now distinguishes scheduled occurrences from explicitly created manual
  runs. An officer/admin can submit a stable run ID, instance, start time and nonempty
  observed roster; the record starts verified with no invented plan or assigned bench.
  Runs appear in the same API listing and can use existing officer correction, audit
  and deletion handling. No automatic unscheduled raid detection is enabled.
- An exact retry by the same officer returns the existing run without overwriting
  later corrections; changing the original request or retrying after deletion produces
  a conflict. The populated-database migration preserves existing scheduled entries
  and original audit bytes, with legacy audit records normalized only when read.
  Multiple independently started controllers can still create duplicate runs; avoid
  starting the same raid twice and resolve conflicts through the future history UI.
- This was **API-only groundwork** at that checkpoint. C-04B.1 has since added private
  roster capture, but no in-game button, offline run sync, loot linkage, website history
  or scheduled-only statistics exists yet. The website still shows its old statistics.
- All 37 API production tests, including populated migration, backup/restore, access
  checks, retries and deletion, and workspace typecheck passed. The server development
  ZIP was refreshed; no production deployment occurred, and test services stopped.
  The user's combined manual test remains deferred until all development is complete.

#### C-04B.5: in-game raid capture and offline sync

- Officers can select an available scheduled occurrence from a fresh, same-guild
  helper snapshot, or explicitly start an unscheduled raid while in a raid instance.
  The local capture records the initial roster and the union of subsequent readable
  raid rosters. Pause, resume, finish, reload/logout, reset changes, authorization
  loss, unreadable rosters and local queue limits preserve records or stop capture
  explicitly rather than silently discarding data.
- Completed runs and their loot sync offline through the desktop app. The API
  validates server-issued scheduled snapshots, guild binding, time overlap, source
  identity, reset boundaries and duplicate run IDs. Exact retries are idempotent;
  conflicting or deleted records are acknowledged without clearing local records.
  Desktop requires a history acknowledgement even when there are no pending loot
  awards.
- Confirmed hard/soft-reserve awards and captured game-loot messages are linked to
  the active local run. The web history distinguishes final confirmed recipients
  from the initial looter reported by game chat. Loot received before a run starts,
  after it ends, or while no controller is capturing cannot be reconstructed.
- All addon `*.test.lua` tests passed under LuaJIT 2.1, which provides Lua 5.1
  semantics; a standalone Lua 5.1 executable was unavailable. Desktop parser and
  sync regressions (11 tests), desktop build, workspace typecheck and API suite
  passed. The API suite included offline sync, occurrence conflicts, guild binding,
  migrations, backup/restore and restart checks. No test establishes actual
  WoW Forever event/chat behavior; the combined game check remains deferred.

#### C-04C: verified attendance and loot history website

- The dated history page counts each verified scheduled or manually started run once.
  Unverified runs do not affect statistics; old ledger attendance/loot remains
  visible as unknown legacy data and is excluded. It lists ended server-issued
  occurrences without a recorded run; only officers/admins may view, confirm,
  correct or delete history. Confirmation requires selected observed characters,
  assigned bench credit and an audit reason. Corrections and deletions retain
  revision checks and audit history.
- The list scans issued previews in stable pages until it has enough ended eligible
  rows, so upcoming or stale snapshots cannot hide older unrecorded occurrences.
  Members do not receive the officer-only unrecorded-occurrence list. History with
  conflicting local syncs remains queued for review rather than silently replacing
  officer corrections.
- Workspace typecheck passed; all 48 API production tests passed, including officer
  access and pagination beyond the first batch. Web production build and the
  verified-attendance regression passed; desktop build and 11 targeted desktop
  parser/acknowledgement tests passed. Web emitted the existing >500 kB chunk-size
  warning. All addon Lua tests passed under LuaJIT 2.1, not standalone Lua 5.1.
  The refreshed server ZIP was checked against source hashes and for excluded
  configuration, database and generated files. Isolated addon and unsigned desktop
  candidates were built without replacing release assets.

#### Combined maintainer acceptance (deferred; not a release)

Use only a dedicated test WoW profile and isolated non-production server/database.
Never use production credentials, live databases, or production SavedVariables.
The deployment ZIP contains source, not a deployed service; configure its test
environment from `.env.example` with a separate writable test database and backup
location. The desktop candidates are unsigned and may trigger Windows warnings.

1. Install either `FlockSync-Raider-Only-candidate.zip` for a member or
   `FlockSync-Addon-Bundle-candidate.zip` for the officer/controller into the
   test client's actual `Interface\AddOns` directory. Preserve the test profile's
   SavedVariables. Install `FlockSync-Setup-1.1.0-x64.exe` or run
   `FlockSync-Portable-1.1.0-x64.exe` (choose one); configure the full isolated
   server URL, with no `/api` suffix. Confirm the test server has no production
   data and its backup path is separate.
2. Create and bind a test raid plan on the isolated server. Sync an authorized
   officer character, log out, run desktop sync, then log back in. In a raid
   instance during the allowed window, select that scheduled occurrence and start
   tracking. Add/remove raid members during the run, pause/resume once, capture a
   game-loot message and confirm a loot award, then finish the run.
3. Log out, sync again, and inspect the website history. Expect one verified
   occurrence, roster union plus assigned bench, distinct loot sources and final
   award recipient; its denominator must not vary with boss count. Try a member
   account against the officer-only occurrence confirmation list and expect access
   denial. Confirm an ended missed occurrence with an audit reason, then correct
   and delete a disposable test run and verify the audit trail and tombstone.
4. Start and finish one explicitly officer-triggered unscheduled raid in an
   instance. Confirm it appears as unscheduled and counts once. Test a failed or
   offline sync, retry from the same controller, and confirm local records remain
   until acknowledged. Verify old/unknown legacy entries remain visible but do not
   change verified attendance totals.
5. Remove only the test runs through audited deletion; retain production data
   untouched. Close WoW before replacing/removing test addons, and remove only the
   isolated test profile/database and its test backup after confirming results.
   Report expected versus actual results, screenshots/log excerpts without tokens
   or secrets, and any errors. Do not publish, deploy, upload to CurseForge, or
   commit as part of this test.

The current candidate files are in the session candidate folder; the server ZIP is
`release/FlockSync_Remote_Server_Deploy.zip`. Manual acceptance and release readiness
remain pending. Optional DKP-like spending, automatic bad-luck protection and future
Discord sign-up integration remain outside this implementation; they need separate
design approval and must not affect attendance or loot eligibility by assumption.

#### Raid schedule display correction

- Corrected the tracking status font template and separated the snapshot message,
  tracking status, controls and empty-list text into distinct rows. The list shows
  four rows at a time and scrolls, so it remains within the available panel height;
  long raid names no longer extend under the tracking button.
- All 28 addon test files passed under Lua 5.1 in a disposable Docker container and
  under LuaJIT; workspace typecheck passed. The UI fixture checks tab switching,
  status spacing, the valid font and the scheduled tracking button. In-game visual
  acceptance remains pending; mocked UI tests do not establish game rendering.
- For a safe visual check, exit WoW, install the new layout-fix addon bundle into
  an isolated test client, then log into a separate test guild or test realm. Open
  `/fs`, switch between Raid Schedule and Crafter Search, and check that their
  headings never overlap; inspect the schedule with and without a tracked run.
  Close WoW before restoring the previous test addon folders. Do not copy a test
  helper into a production account or test guild traffic on a production character.
  Report the observed layout and any addon error text without sharing credentials.

#### Maintainer feedback: planning and time display

- The maintainer requested account-specific website timezones defaulted from the
  viewing device, Forever item-name autocomplete, hard reserves during draft
  creation, optional item picks, and a chosen occurrence date with its time
  derived from the recurring raid plan.
- Item search uses the public Warcraft Forever item data service rather than an
  undocumented Wowhead search API, with existing Wowhead Forever links retained.
  Search sends the entered item name to that service; numeric IDs remain usable.
- The desktop sync message no longer says locked snapshots and previews are
  unusable in game. `PLAN_CHANGED_AFTER_START` means an occurrence predates the
  plan's latest save; it remains unavailable to avoid inventing past schedules.
- Website accounts store a preferred time zone. The first signed-in browser
  initializes it from its device's configured time zone; later devices do not
  overwrite it. Settings can change it. Dated timestamps use that preference;
  recurring schedule fields remain in the plan's explicitly labeled time zone,
  with the next start shown in the viewer's time zone.
- New loot drafts choose a raid plan and an occurrence date in the plan's time
  zone. The server derives the instance and start time, rejects ambiguous or
  missing daylight-saving times, and atomically creates the link and optional
  hard reserves. All individual soft picks may be left empty. A draft retains its
  dated start if the recurring plan later changes; officers must review existing
  drafts rather than assuming that a schedule edit rewrites past snapshots.
- Automated checks do not replace the maintainer's website, sync, or controlled
  multiplayer acceptance. This remains a test candidate, not a release.

#### Maintainer feedback: recipient groups and raid inspection

- Both new-draft and existing-draft hard-reserve selectors place the linked
  raid's lineup and bench first, then a divider and other synced characters.
  Each section is alphabetical; changing the linked plan refreshes the groups.
  Guests remain separate, and characters outside the lineup are not removed
  from officer choices.
- Account and Team Builder timezones now use actual dropdowns. UTC and saved
  aliases remain selectable even when absent from the browser's standard list.
- Clicking an in-game schedule row opens a read-only, scrollable roster with
  names, groups, slots, roles and bench, plus its plan name, instance and
  recurring schedule. Back restores the list; removed plans close stale details.
  The existing summary transport does not include a timezone or end time, so
  the addon labels this as plan time and points to the website, not server time.
- A schedule plan is not a locked loot snapshot. An empty Loot Raids view now
  explains the explicit website lock -> logout -> desktop sync -> login flow.
  Nothing automatically locks a draft or bypasses snapshot authorization.
- Workspace typecheck, six loot-control web tests, web build and Docker web
  build passed. All 28 addon test files passed under Lua 5.1; module syntax
  checks passed. Browser checks with fictional mocked data verified account
  timezone saving and recipient grouping in creation/editing, including a
  plan-link change without a new lock revision. Game rendering and controlled
  multiplayer acceptance remain pending.
- Checkpoint gate: maintainer checks the dropdowns, clicks the in-game roster,
  and explicitly locks/syncs a disposable draft. Suggested eventual commit
  message: `Make raid planning choices clearer and show raid rosters in game`.
  Version preparation remains deferred until the maintainer requests a commit.
- Maintainer reported that the in-game display is visible and a locked loot
  raid could be selected. This confirms those local checks, not real multiplayer
  rolls or announcements. Lock/Reopen and Archive now have distinct padded,
  bordered button styles with hover, keyboard focus and disabled states;
  their actions and confirmation requirements are unchanged.
- Button styling follow-up: workspace typecheck, six loot-control tests, web
  and Docker web builds passed. A mocked browser check verified visible borders,
  padding, primary hover feedback and narrow-screen fit without changing raid
  state. The local website and deployment ZIP were refreshed; the API, database
  and addons were not changed by this styling-only update.

#### Maintainer acceptance: non-deferred local handoff (2026-12-08)

- The maintainer confirmed the latest button styling works and reported
  completing the handoff with all non-deferred checks working. Record the
  local acceptance gate as passed, including the previously confirmed
  in-game display and locked-raid selection. This is maintainer-reported
  acceptance, not a new automated run or individual per-case execution log.
- Earlier pending local visual-acceptance notes are superseded by this report.
  Deferred controlled multiplayer/game checks remain open: real guild
  transport/permissions, roll eligibility and announcements, instance capture,
  and offline/conflict workflows in that environment. The isolated fixture
  cannot prove these; release/distribution readiness remains blocked on them.
- No commit or release was authorized. Version preparation remains pending
  until the maintainer requests a commit; no code or test artifacts changed
  for this acceptance-record update.

#### Release checkpoint: 1.5.0 preparation (2026-12-08)

- The maintainer explicitly selected the normal Release channel and requested
  full builds, version preparation, a PR description and a private Desktop
  migration guide. Clarification: leave all changes uncommitted and provide
  the commit message. No push, merge, tag or publication is authorized.
- Versions: main addon/bundle 1.5.0; Desktop/API/web/shared types 1.2.0;
  unchanged AppHelper 1.0.0 and root metadata 1.0.0. API/web/shared versions
  were already prepared on the branch; they were not incremented twice.
- Both addon junctions now target this checkout's normal source folders,
  restored with the existing linking script while WoW/Desktop were closed.
  TOCs match the prepared component versions. Restored SavedVariables and
  Desktop credentials/configuration were not read or modified.
- Full release packager/typecheck, both Docker builds, 65 API tests, 29 web
  tests, 47 Desktop tests and 28 Lua 5.1 test files passed. One opt-in live
  updater test was skipped. ZIP source checks covered 506 files; Desktop
  package content/version checks passed. Unsigned executables were not
  installed or launched against restored production data.
- Acceptance gate for committing the prepared source: passed automated checks
  and previously reported local acceptance, with deferred multiplayer gaps
  explicitly retained in release notes. Version preparation is complete.
  Suggested message: `Add tiered loot planning and in-game raid tracking`.
- Publication/deployment remain separate maintainer actions. The migration
  guide explains backup-first server upgrades, one-time ADMIN guild binding
  for existing plans, production URL selection and safe first sync. No full
  production-database migration rehearsal or controlled real raid was performed.

## FlockSync 1.5.0

### Plan loot on the website
- Officers create dated loot drafts from a raid plan's schedule, configure
  priority tiers and picks per tier, and add hard reserves immediately.
- Members can make optional soft-reserve picks for eligible lineup or bench
  characters. Leaving picks blank is allowed. Officer edits and overrides
  require reasons, and locked drafts prevent ordinary member changes.
- Hard-reserve recipients show the raid lineup and bench first, then other
  synced characters, alphabetically within each section. Guests are supported.
- Item-name search offers Warcraft Forever results as you type; numeric item
  IDs and Wowhead Forever links remain available. Searches send the entered
  term to Warcraft Forever's item service; failures are reported explicitly.

### Use locked loot rules in game
- Lock a linked draft, log out, Desktop-sync, then log in. Authorized officers
  can select the returned raid and confirm its sync time in `/fs loot`.
- Managed native rolls prioritize hard reserves and then eligible soft-reserve
  tiers. Outsiders, duplicate rolls and invalid ranges do not count; ties and
  interruptions have explicit handling. Officers confirm final awards rather
  than treating a suggested roll winner as a delivered item.
- Confirmed awards queue locally for sync and have review/retry controls.
  Active rolls retain their original snapshot; later website changes require
  a fresh sync and confirmation. A schedule alone is not a locked loot raid.

### Raid rosters, history and attendance
- Click a raid in `/fs raid` to inspect its named roster, groups, roles and bench.
- Officers can track a dated scheduled occurrence or explicitly start an
  unscheduled raid while in a raid group inside a raid instance. Pause/resume
  and finish controls preserve local records across interruptions.
- Finished runs and captured loot sync to Raid History & Loot. Verified runs
  count once toward attendance; legacy/unverified activity is visible but
  excluded. Initial game looters and confirmed final recipients are distinct.
- Officers can review, correct and delete history with audit reasons. Runs not
  started by a controller cannot be reconstructed automatically. Use one
  tracking officer per raid; independent offline controllers are not coordinated.

### Timezones and clearer controls
- Website Settings has an account timezone dropdown, initially defaulted from
  the viewing device without asking for physical location. Other devices do
  not overwrite an existing account preference.
- Dated website displays use the account preference. Raid-plan schedule fields
  retain their own timezone; new drafts derive their start time from the plan.
- Lock/Reopen and Archive are visibly styled buttons. In-game schedule and
  empty-loot instructions are clearer. Addon schedule summaries remain in
  plan time; their timezone and end time are not transported in that summary.

### Upgrade instructions
1. Server operators: preserve configuration and live SQLite storage, verify
   backup storage, extract **FlockSync_Remote_Server_Deploy.zip**, and run
   `sh deploy/update-server.sh` from the deployed project directory. It verifies
   a pre-update backup before rebuilding. API/web **1.2.0** must be deployed
   before the new Desktop/addon sync flow; migrations apply on API startup.
2. Verify server health, existing accounts, guild identity, roster and plans.
   Do not reset the database or replace it with a local test database.
3. Members: exit WoW and install **FlockSync 1.5.0** using the raider ZIP or
   CurseForge. Collectors use the addon bundle instead. Preserve SavedVariables.
   AppHelper **1.0.0** is unchanged and does not need reinstalling.
4. Collectors: fully quit Desktop, including the tray process, then install
   **Desktop 1.2.0** using either its installer or portable executable. Preserve
   settings and the saved client path; use the intended full server URL without
   `/api`. Never connect restored production data to an isolated local test URL.
5. After exiting an isolated test, replace its addon links with normal sources
   before using a guild character. Never use the guildless isolation fixture
   with production data. Log into the real guild character, log out, Desktop-sync,
   then log in again. Sync each account directory separately.
6. Review future raid plans and their guild ownership before locking drafts.
   Existing plans require explicit administrator ownership confirmation through
   the guild-binding API; migration does not silently claim them. New plans
   created after guild identity is established are bound automatically.
   `PLAN_CHANGED_AFTER_START` intentionally withholds an occurrence predating
   the latest plan save; use a valid future occurrence, not a database edit.
   Old ledger history stays legacy and is not invented as verified attendance.
7. Upgrading from a release older than **1.2.0**? Follow the 1.2.0 server-ID
   migration and server-update steps in [DEPLOYMENT.md](./DEPLOYMENT.md) and
   [RELEASES.md](./RELEASES.md#120-connected-realm-and-server-id-migration-candidate-acceptance)
   first. Do not reset SavedVariables or edit the database by hand.

First install: see [DEPLOYMENT.md](./DEPLOYMENT.md).
If upgrading from 1.3.0, re-add kill-list names saved without a last name through
the old death prompt or portrait menu. Their old first-name-only personal results
do not transfer. Full-name entries and entries from 1.2.0 or earlier are unaffected.

### Download choices
- **FlockSync-Raider-Only.zip:** main addon for members; no collector tooling.
  Members do not need Desktop or a website account.
- **FlockSync-Addon-Bundle.zip:** main addon plus AppHelper for collectors.
- **FlockSync-Setup-1.2.0-x64.exe:** updated Windows collector installer;
  choose this or the portable download, not both.
- **FlockSync-Portable-1.2.0-x64.exe:** updated Windows collector alternative.
- **FlockSync_Remote_Server_Deploy.zip:** API/web source and deployment tools
  for server operators (updated); it is not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest; attach it beside the
  five payloads on the same publicly readable GitHub Release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN website
login.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.5.0** | Updated; loot rules, raid details and tracking |
| AppHelper | **1.0.0** | Unchanged; reinstall not required |
| Desktop | **1.2.0** | Updated; locked loot, awards and raid-history sync |
| API/web | **1.2.0** | Updated; loot planning, history and timezones |
| Shared types | **1.2.0** | Updated; shared validation contracts |
| Root workspace metadata | **1.0.0** | Unchanged |

### Channel and publication
Prepare one GitHub release on the normal **Release** channel, tagged
**v1.5.0** and titled **FlockSync 1.5.0**, with **Set as a pre-release**
unchecked and all six assets attached, as requested by the maintainer.
Desktop, server and main-addon checkers compare their own updated versions;
AppHelper should not notify. Publish the member addon separately on CurseForge
as **1.5.0** (Release), avoiding duplicate workflow/manual uploads.

### Verification and acceptance
The maintainer reports all non-deferred local handoff checks passed, including
website planning, addon visibility and selecting a locked raid. Automated
regressions passed: 65 API tests, 29 web tests, 47 Desktop tests (one opt-in live
updater test skipped), and all 28 Lua 5.1 test files. All addon modules passed
syntax checks. Workspace typecheck, complete 1.5.0 packaging and both production
Docker image builds passed. All 506 ZIP entries matched their source files;
the packaged Desktop main bundle matched its build and reports version 1.2.0.
The installer and portable executable are unsigned and have not been installed
or launched against the maintainer's restored production data. The existing
web bundle-size warning remains; no production deployment occurred.

**Known validation gaps:** real guild transport/permissions, multiplayer rolls,
raid-chat announcements and raid-instance capture/recovery remain deferred.
The maintainer explicitly chose the normal Release channel with these gaps.
The isolated fixture cannot validate them; publication is not proof they passed.
No migration rehearsal against the maintainer's complete production database
has been performed. Keep verified backups and monitor the first controlled raid.
DKP spending, automatic bad-luck protection and Discord bot signup are not included.

### Maintainer / next-agent handoff
`v1.5.0` is built and verified locally; changes remain uncommitted at the
maintainer's request. No push, merge, tag, publication or production deployment
is authorized. The previous published release is `v1.4.0`.
On Forever, `UnitName` returns only a character's first name; use
`GetUnitName(unit, true)` and strip any `-Realm` suffix for kill-list names.
Kill-list detection is event-driven (nameplates and unit events), never a
timer or the combat log. Click-to-target uses a secure `/targetexact` button
whose attributes only change out of combat. Personal win/loss records live in
per-character SavedVariables and must not be synced. Edit-window list changes
go through `ns.UpdateKillTarget`, which checks permissions before adding to or
removing from either list.

Read [RELEASES.md](./RELEASES.md), [DEPLOYMENT.md](./DEPLOYMENT.md),
[README.md](./README.md) and the workspace instructions before release or
deployment work. Inspect branch, status, package/TOC versions, generated
manifest and actual publication state. Never reuse a published tag or infer ZIP
freshness from filenames. Local trackers and operator notes remain ignored, not
release assets.

Build source of truth: committed format-9 lockfile, pnpm **12.16.1**,
TypeScript strict shared contracts, Vite React SPA (not Next.js), Fastify,
parameterized Drizzle and WAL SQLite, Lua **5.1**, Interface **16001**.
Docker API/web builders use Node 22 Bookworm; API builds native SQLite with
Python 3/make/g++, runner UID 1000; web runs nginx; backups use Alpine.
Use host-appropriate commands; editor extensions do not establish runtimes.

Desktop settings/auth live in Electron userData configuration: preserve them,
never dump, commit or package them. Preserve saved client paths. Addons go into
the actual client's `Interface\AddOns`; SavedVariables stay in their account
folder. Logout -> Desktop sync -> login remains the safe helper-loading flow.

No host ports are exposed in production Compose. Cloudflare Tunnel routes to
`http://web:80`; nginx proxies `/api` and `/health` to `api:3001`. Live WAL SQLite
must remain on local persistent storage; configured backup storage is for
backups only. Verify storage availability and permissions before upgrades.
Preserve deployed environment/data; use the guarded updater, not direct restarts.
Keep pre-update snapshots until intentionally removed. Instance runbooks,
host inventories and access details belong only in ignored local notes.

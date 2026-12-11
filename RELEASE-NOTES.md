## FlockSync 1.5.3

### Guild roster "last seen" stays current
- Fixes website **Last Seen** dates going stale for guild members who are
  online but idle. The addon now re-broadcasts presence on a slow heartbeat
  instead of only when gear, level, or quest events fire, so collectors keep
  every online member fresh within roughly 10–15 minutes.
- Collectors logging in late automatically catch up on idle members; the
  website still updates after the collector's logout -> desktop sync flow.
- Every member must update their addon for their own last-seen to stay fresh;
  members on older versions keep the old login-only behavior.

### Unscheduled raid tracking works anywhere
- The officer **Start unscheduled** tracking button is now always visible and
  starts tracking in dungeons, parties, solo, and the open world — no longer
  only inside raid instances with a raid group.
- Converting a raid to a party or finishing solo no longer pauses tracking;
  attendance keeps accumulating.
- Epic loot looted in dungeon instances is now captured into tracked runs and
  the guild loot ledger.
- Officer authorization, single-active-run, and database-reset safeguards are
  unchanged.

### Upgrade instructions
1. Exit WoW, then update the main addon to **1.5.3** using the raider ZIP,
   the collector bundle, or CurseForge. Keep SavedVariables.
2. Desktop **1.2.1**, AppHelper **1.0.0**, and API/web **1.2.0** are unchanged
   and do not need reinstalling for an existing 1.5.x installation.
3. Collectors: after updating, log into the guild character, let the scan run,
   then log out and let Desktop sync. Sync each WoW account directory
   separately.
4. Upgrading from before **1.5.0**? Upgrade the server first, preserving its
   configuration and database, and follow [DEPLOYMENT.md](https://github.com/GearDuckDev/FlockSync/blob/main/DEPLOYMENT.md)
   and [RELEASES.md](https://github.com/GearDuckDev/FlockSync/blob/main/RELEASES.md). Verify backup storage and use the guarded
   server updater. Older raid plans need explicit guild ownership confirmation
   before dated previews or loot locks; old ledger history remains legacy.
5. Upgrading from before **1.2.0**? Follow the connected-realm/server-ID
   migration in [RELEASES.md](https://github.com/GearDuckDev/FlockSync/blob/main/RELEASES.md#120-connected-realm-and-server-id-migration-candidate-acceptance).
   Do not reset SavedVariables or edit the database to bypass migration.

First install: see [DEPLOYMENT.md](https://github.com/GearDuckDev/FlockSync/blob/main/DEPLOYMENT.md). If upgrading from 1.3.0,
re-add kill-list names saved without a last name through the old death prompt
or portrait menu; their first-name-only personal results do not transfer.
Full-name entries and entries from 1.2.0 or earlier are unaffected.

### Download choices
- **FlockSync-Raider-Only.zip:** updated main addon for members; no Desktop or
  website account required.
- **FlockSync-Addon-Bundle.zip:** updated main addon and unchanged AppHelper
  for collectors.
- **FlockSync-Setup-1.2.1-x64.exe:** unchanged Windows collector installer.
- **FlockSync-Portable-1.2.1-x64.exe:** unchanged portable alternative; choose
  one Desktop download, not both.
- **FlockSync_Remote_Server_Deploy.zip:** unchanged server code and deployment
  tools; it is not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest for the same public
  GitHub release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN login.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.5.3** | Updated |
| Desktop | **1.2.1** | Unchanged; reinstall not required |
| AppHelper | **1.0.0** | Unchanged; reinstall not required |
| API/web | **1.2.0** | Unchanged; reinstall not required |
| Shared types | **1.2.0** | Unchanged |
| Root workspace metadata | **1.0.0** | Unchanged |

### Update channel
This is a normal **Release**, not a prerelease. Publish one GitHub release
tagged **v1.5.3** with all six assets. The CurseForge workflow publishes the
main addon as **1.5.3** on the matching channel; avoid duplicate manual uploads.

---

### Maintainer / next-agent handoff
The maintainer confirmed in game that the last-seen heartbeat works. The
always-available raid tracking changes passed the full addon Lua suite but
have not been game-tested yet; pending in-game checks: start unscheduled
tracking solo in the open world, in a dungeon party (verify party roster and
dungeon epic loot capture), and confirm raid-to-party conversion keeps the
run active. API production and updates suites and the workspace typecheck
passed before release packaging.

`v1.5.2` is published; `v1.5.3` is an uncommitted candidate. No commit, push,
tag, publication or deployment is authorized by preparation alone. Recheck
source, manifest, archive contents and publication state before publishing.
Never reuse an existing tag or assume artifacts are fresh.

Real guild transport, multiplayer rolls, raid-chat announcements and raid-instance
capture/recovery remain deferred. The full production database has not been
rehearsed in staging; retain verified backups before any server upgrade.
DKP spending, automatic bad-luck protection and Discord bot signup are not included.

On Forever, `UnitName` returns only a character's first name; use
`GetUnitName(unit, true)` and strip any `-Realm` suffix for kill-list names.
Kill-list detection is event-driven. Click-to-target uses a secure
`/targetexact` button changed only out of combat. Personal win/loss records
stay in per-character SavedVariables and must not sync. Edit-window list
changes go through `ns.UpdateKillTarget` for permission checks.

Read [RELEASES.md](./RELEASES.md), [DEPLOYMENT.md](./DEPLOYMENT.md),
[README.md](./README.md) and workspace instructions before release work.
The committed lockfile and pnpm **12.16.1** define dependencies. Lua checks
use **5.1**; the addon targets Interface **16001**.

Desktop settings/auth are sensitive: preserve them and saved client paths;
never dump, commit or package them. Addons go into the actual client's
`Interface\AddOns`; SavedVariables remain in their account folder. Logout ->
Desktop sync -> login is the safe helper-loading flow.

Production Compose exposes no host ports. Cloudflare Tunnel routes to web,
which proxies `/api` and `/health` to the API. Live WAL SQLite must remain on
local persistent storage; configured backup storage is for backups only.
Verify storage and permissions, preserve deployed configuration/data and use
the guarded updater. Keep pre-update snapshots until intentionally removed.
Instance runbooks and access details belong only in ignored local notes.

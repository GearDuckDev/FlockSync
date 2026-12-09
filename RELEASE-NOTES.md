## FlockSync 1.5.2

### More reliable collector syncing
- Fixes a case where Desktop could report that loot awards require a collector
  guild identity after logging out, even when the award queues were empty.
- Preserves the collector's verified guild identity if guild information
  temporarily disappears during logout. Actual pending awards remain protected:
  they are not discarded or sent without a valid matching guild identity.
- Existing SavedVariables, Desktop settings and custom WoW paths are preserved.

### Upgrade instructions
1. Collectors already using **1.5.1**: fully exit Desktop, including the tray,
   and exit WoW. Update the main addon to **1.5.2** and install Desktop
   **1.2.1** using either the installer or portable download. Keep
   SavedVariables, settings and your selected client path.
2. Log into the intended guild character and allow its addon scan to run.
   Log out, wait for Desktop sync to succeed, then log back in to load returned
   helper data. Sync each WoW account directory separately.
3. Members can update the main addon using the raider ZIP or CurseForge.
   AppHelper **1.0.0** and API/web **1.2.0** are unchanged and do not need
   reinstalling for an existing 1.5.1 installation.
4. If Desktop reports that pending awards require a guild identity, preserve
   the SavedVariables and log into the appropriate guild character before
   logging out and syncing again. Do not delete queued awards to bypass errors.
5. Upgrading from before **1.5.0**? Upgrade the server first, preserving its
   configuration and database, and follow [DEPLOYMENT.md](https://github.com/GearDuckDev/FlockSync/blob/main/DEPLOYMENT.md)
   and [RELEASES.md](https://github.com/GearDuckDev/FlockSync/blob/main/RELEASES.md). Verify backup storage and use the guarded
   server updater. Older raid plans need explicit guild ownership confirmation
   before dated previews or loot locks; old ledger history remains legacy.
6. Upgrading from before **1.2.0**? Follow the connected-realm/server-ID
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
- **FlockSync-Setup-1.2.1-x64.exe:** updated Windows collector installer.
- **FlockSync-Portable-1.2.1-x64.exe:** updated portable alternative; choose
  one Desktop download, not both.
- **FlockSync_Remote_Server_Deploy.zip:** unchanged server code and deployment
  tools; it is not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest for the same public
  GitHub release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN login.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.5.2** | Updated |
| Desktop | **1.2.1** | Updated |
| AppHelper | **1.0.0** | Unchanged; reinstall not required |
| API/web | **1.2.0** | Unchanged; reinstall not required |
| Shared types | **1.2.0** | Unchanged |
| Root workspace metadata | **1.0.0** | Unchanged |

### Update channel
This is a normal **Release**, not a prerelease. Publish one GitHub release
tagged **v1.5.2** with all six assets. The CurseForge workflow publishes the
main addon as **1.5.2** on the matching channel; avoid duplicate manual uploads.

---

### Maintainer / next-agent handoff
The maintainer reported that the logout sync fix works. Automated targeted
addon and Desktop regression tests and workspace typecheck passed before
release packaging. This report does not establish that every pending-award,
guild-change or multiplayer scenario was tested in game. Use the
[collector logout sync checklist](./README.md#collector-logout-sync-test) for
follow-up testing if needed.

`v1.5.1` is published; `v1.5.2` is an uncommitted candidate. No commit, push,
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

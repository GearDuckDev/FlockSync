## FlockSync 1.5.1

### More accurate attunement progress
- Onyxia tracking now covers the Alliance and Horde quest chains rather than
  the incorrect three-quest lists. Later quest progress also establishes
  earlier prerequisites; the Horde's parallel skull quests remain independent.
- Molten Core tracking recognizes either recorded Attunement to the Core quest
  ID. Blackwing Lair tracking is unchanged.
- Each character must scan with the updated main addon before the website can
  receive corrected progress. Old and new reports can temporarily show
  different totals or group labels until members update and sync.

### Upgrade instructions
1. If already on **1.5.0**, exit WoW and update the main addon to **1.5.1**.
   Members use the raider ZIP or CurseForge; collectors can use the addon
   bundle. Preserve SavedVariables. Do not extract release ZIPs over linked
   development folders.
2. Log in with the updated addon so each character scans its own progress.
   A collector must receive guild members' reports while online. Log out, sync
   with Desktop, and log in again to load server-returned helper data.
3. Desktop **1.2.0**, server **1.2.0** and AppHelper **1.0.0** are unchanged
   and need no reinstall for an existing 1.5.0 installation.
4. Upgrading from before **1.5.0**? Upgrade the server first, preserving its
   configuration and database, and follow [DEPLOYMENT.md](./DEPLOYMENT.md)
   and [RELEASES.md](./RELEASES.md). Verify backup storage and use the guarded
   server updater. Older raid plans require explicit guild ownership confirmation
   before dated previews or loot locks; old ledger history remains legacy.
5. Upgrading from before **1.2.0**? Follow the connected-realm/server-ID
   migration in [RELEASES.md](./RELEASES.md#120-connected-realm-and-server-id-migration-candidate-acceptance).
   Do not reset SavedVariables or edit the database to bypass migration.

First install: see [DEPLOYMENT.md](./DEPLOYMENT.md). If upgrading from 1.3.0,
re-add kill-list names saved without a last name through the old death prompt
or portrait menu; their first-name-only personal results do not transfer.
Full-name entries and entries from 1.2.0 or earlier are unaffected.

### Download choices
- **FlockSync-Raider-Only.zip:** main addon for members; no desktop or website
  account required.
- **FlockSync-Addon-Bundle.zip:** main addon and AppHelper for collectors.
- **FlockSync-Setup-1.2.0-x64.exe:** unchanged Windows collector installer.
- **FlockSync-Portable-1.2.0-x64.exe:** unchanged portable alternative; choose
  one Desktop download, not both.
- **FlockSync_Remote_Server_Deploy.zip:** unchanged server source and
  deployment tools; not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest for the same public
  GitHub release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN login.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.5.1** | Updated |
| AppHelper | **1.0.0** | Unchanged |
| Desktop | **1.2.0** | Unchanged |
| API/web | **1.2.0** | Unchanged |
| Shared types | **1.2.0** | Unchanged |
| Root workspace metadata | **1.0.0** | Unchanged |

### Channel and publication
The candidate is a normal **Release**, tagged **v1.5.1**, not a prerelease.
The release packager must be run after authorization to prepare the complete
release and generate its manifest. Publish one GitHub release with all six
assets; the CurseForge workflow publishes the main addon as **1.5.1** on the
matching channel. Avoid duplicate manual uploads.

### Maintainer acceptance checklist
These checks are pending, not passed. Use a test account or obtain permission
before syncing a guild member's data; do not modify live SavedVariables by hand.
1. With WoW closed, install the candidate raider or collector ZIP to a
   disposable client installation. Preserve its SavedVariables and verify
   main addon version **1.5.1**. Do not overwrite linked development folders.
2. Log into a consenting, already-attuned officer character, log out, and sync
   the intended account with Desktop using the intended server URL. Expect
   Onyxia to show fully attuned on the website. Verify the officer's faction
   and final quest if it does not.
3. With a mid-chain character, check that the next quest and progress make
   sense before and after accepting or completing a tracked quest. Check the
   Horde skull quests independently when possible.
4. Restore the original addon installation after testing if needed; retain
   SavedVariables. Report faction, quest names, observed progress, addon
   version and redacted errors. No release or production update is implied.

Real guild transport, multiplayer rolls, raid-chat announcements and raid-instance
capture/recovery also remain deferred. The full production database has not
been rehearsed in staging; retain verified backups before any server upgrade.
DKP spending, automatic bad-luck protection and Discord bot signup are not included.

### Maintainer / next-agent handoff
`v1.5.0` is published. `v1.5.1` is an uncommitted candidate; addon ZIPs alone
are not a complete release. Do not publish, push, tag or deploy without explicit
authorization. Recheck publication state, source, versions, manifest and ZIP
contents; never reuse an existing tag or assume artifacts are fresh.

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

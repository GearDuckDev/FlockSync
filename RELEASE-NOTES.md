## FlockSync 1.6.0

### Know when your addon is out of date
- Guildmates with the updated main addon compare their installed versions while
  online. When another guildmate reports a newer eligible version, the older
  player sees a chat notice and an **OK** popup. The popup waits until combat
  ends and appears at most once per login or `/reload`.
- A guildmate's reported version is a hint, not proof that an update has been
  published. Check CurseForge for the matching release. Older addon versions
  cannot show the new peer warning until they update.
- Stable installations ignore alpha and beta builds; beta installations see
  beta and stable updates, and alpha installations see all three.

### See addon versions on the roster
- Administrators can enable **Show last reported addon versions** on the
  roster to display each character's main-addon version beside their name.
  The checkbox is remembered in the current browser.
- Reports reach the website through an updated collector and Desktop sync.
  Characters without a report show **unknown**, and a saved report may be
  stale; it does not prove that the character is online or currently updated.
- AppHelper **1.0.1** is a version-only refresh so Desktop can update existing
  installations automatically. It does not add new helper functionality.

### Easier collector setup
- Desktop now automatically installs a missing AppHelper as well as updating an
  existing one. Set the WoW path to a client with an existing `Interface\AddOns`
  folder. Desktop verifies the published download and waits until WoW closes.
- Desktop preserves a backup when updating an existing helper and skips linked
  development folders. It does not install or update the main addon.

### Upgrade instructions
1. **Update the server first.** Back up the database, verify backup storage,
   preserve the deployed configuration and data, and follow
   [DEPLOYMENT.md](https://github.com/GearDuckDev/FlockSync/blob/main/DEPLOYMENT.md)
   using the guarded server updater. Older APIs reject the new character-version
   field from the updated Desktop client.
2. Update collectors to Desktop **1.4.0**, choosing the installer or portable
   download. Preserve the existing WoW path and Desktop settings.
3. Exit WoW and update the main addon to **1.6.0** using CurseForge, the raider
   ZIP, or the collector bundle. Preserve SavedVariables. Every member needs
   the updated main addon to report a version or receive peer warnings.
4. Collectors also need AppHelper **1.0.1**. The updated Desktop can install
   or update it automatically after WoW closes and the release is available, or
   it can be installed from the collector bundle. Desktop skips linked folders.
5. Log into the guild character and let the collector receive broadcasts;
   log out and allow Desktop to sync, then refresh the website. Sync each WoW
   account folder separately. Returned helper data loads on the next login.
6. Upgrading from before **1.5.0**? Follow the raid-plan ownership and legacy
   ledger guidance in [DEPLOYMENT.md](https://github.com/GearDuckDev/FlockSync/blob/main/DEPLOYMENT.md)
   and [RELEASES.md](https://github.com/GearDuckDev/FlockSync/blob/main/RELEASES.md).
   Upgrading from before **1.2.0**? Also follow the connected-realm/server-ID
   migration in [RELEASES.md](https://github.com/GearDuckDev/FlockSync/blob/main/RELEASES.md#120-connected-realm-and-server-id-migration-candidate-acceptance).
   Do not reset SavedVariables or edit the database to bypass migration.

First install: see [DEPLOYMENT.md](https://github.com/GearDuckDev/FlockSync/blob/main/DEPLOYMENT.md).
If upgrading from 1.3.0, re-add kill-list names saved without a last name through
the old death prompt or portrait menu; their first-name-only personal results do
not transfer. Full-name entries and entries from 1.2.0 or earlier are unaffected.

### Download choices
- **FlockSync-Raider-Only.zip:** updated main addon for guild members; no
  Desktop, AppHelper, or website account required.
- **FlockSync-Addon-Bundle.zip:** updated main addon and refreshed AppHelper
  for collectors.
- **FlockSync-Setup-1.4.0-x64.exe:** updated Windows collector installer.
- **FlockSync-Portable-1.4.0-x64.exe:** updated portable alternative; choose
  one Desktop download, not both.
- **FlockSync_Remote_Server_Deploy.zip:** updated server source and deployment
  tools; it is not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest for the same public
  GitHub release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN website
login. Members need only the main addon.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.6.0** | Updated |
| Desktop | **1.4.0** | Updated |
| AppHelper | **1.0.1** | Updated version; functionality unchanged |
| API/web | **1.3.0** | Updated |
| Shared types | **1.3.0** | Updated |
| Root workspace metadata | **1.0.0** | Unchanged |

### Update channel
This is a normal **Release**, not a prerelease. Publish one GitHub release
tagged **v1.6.0** with all six assets. The CurseForge workflow publishes the
main addon as **1.6.0** on the matching channel; avoid duplicate manual uploads.

---

### Maintainer / next-agent handoff
The maintainer reported testing successful for the recent changes, including
missing-helper installation; detailed scenario results were not provided.
The addon Lua suite, API production and
update suites, focused Desktop updater/parser tests, workspace typecheck, and
the release packager passed. The six local artifacts, component versions, ZIP
source contents, and Desktop bundle were verified. Windows binaries are unsigned.
The roster checkbox was also checked in a browser using fictional data.

`v1.5.3` is published. `v1.6.0` is a local candidate; preparation alone does
not authorize a push, tag, publication, or deployment. Recheck source,
manifest, archive contents, and publication state before publishing. Never
reuse an existing tag or assume artifacts are fresh.

The previous always-available raid tracking changes passed addon tests but
still need the previously listed game checks: unscheduled tracking solo and in
a dungeon party, dungeon epic loot capture, and raid-to-party conversion.
Multiplayer rolls, raid-chat announcements, and raid-instance capture/recovery
also remain deferred. The full production database has not been rehearsed in
staging; retain verified backups before any server upgrade. DKP spending,
automatic bad-luck protection, and Discord bot signup are not included.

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

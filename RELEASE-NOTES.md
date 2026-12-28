## FlockSync 1.6.1

### More reliable guild member syncing
- Character updates are sent more gradually to reduce dropped message parts.
  Collectors allow more time to receive larger updates, helping member gear
  and Last Seen reach the website.
- Both members and collectors should update the main addon. Keep both online
  while the update is sent; larger broadcasts can take several minutes.

### Upgrade instructions
1. Exit WoW on each computer and update the main addon to **1.6.1** using
   CurseForge, the raider ZIP, or the collector bundle. Preserve SavedVariables
   and avoid nesting an extra folder under `Interface\AddOns`.
2. Collectors already using Desktop **1.4.0**, AppHelper **1.0.1**, and server
   **1.3.0** do not need to reinstall or redeploy those unchanged components.
3. Keep the member and collector online together, then have the collector log
   out, allow Desktop to sync, and refresh the website. Sync each WoW account
   folder separately. Returned helper data loads on the next login.
4. Upgrading from before **1.6.0**? Update the server to **1.3.0** before
   Desktop **1.4.0**; older APIs reject the newer character-version field.
   Back up the database, verify backup storage, preserve configuration and data,
   and use the guarded updater in [DEPLOYMENT.md](./DEPLOYMENT.md).
5. Upgrading from before **1.5.0**? Follow the raid-plan ownership and legacy
   ledger guidance in [DEPLOYMENT.md](./DEPLOYMENT.md) and [RELEASES.md](./RELEASES.md).
   From before **1.2.0**, also follow the connected-realm/server-ID migration in
   [RELEASES.md](./RELEASES.md#120-connected-realm-and-server-id-migration-candidate-acceptance).
   Do not reset SavedVariables or edit the database to bypass migration.

First install: see [DEPLOYMENT.md](./DEPLOYMENT.md). If upgrading from 1.3.0,
re-add kill-list names saved without a last name through the old death prompt
or portrait menu; their first-name-only personal results do not transfer.
Full-name entries and entries from 1.2.0 or earlier are unaffected.

### Download choices
- **FlockSync-Raider-Only.zip:** updated main addon for members; no Desktop,
  AppHelper, or website account required.
- **FlockSync-Addon-Bundle.zip:** updated main addon and unchanged AppHelper
  for collectors.
- **FlockSync-Setup-1.4.0-x64.exe:** unchanged Windows collector installer.
- **FlockSync-Portable-1.4.0-x64.exe:** unchanged portable alternative; choose
  one Desktop download, not both.
- **FlockSync_Remote_Server_Deploy.zip:** unchanged server source and deployment
  tools; it is not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest for the same public
  GitHub release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN website
login. Members need only the main addon.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.6.1** | Updated |
| Desktop | **1.4.0** | Unchanged |
| AppHelper | **1.0.1** | Unchanged |
| API/web | **1.3.0** | Unchanged |
| Shared types | **1.3.0** | Unchanged |
| Root workspace metadata | **1.0.0** | Unchanged |

### Update channel
This is a normal **Release**, not a prerelease. Publish one GitHub release
tagged **v1.6.1** with all six assets. The CurseForge workflow publishes the
main addon as **1.6.1** on the matching channel; avoid duplicate manual uploads.

---

### Maintainer / next-agent handoff
The maintainer reported member syncing works with the candidate fix. A real
collector received a fresh character update and successfully synced it to the
website; the in-game candidate used the same Lua fix before the version bump.
The previously failing transfer lost four of 28 parts at the old send pace;
a separate one-second-paced probe delivered all 28. This is not a guarantee
against all network loss.

The v1.6.1 release packager and workspace typecheck passed; all 31
`*.test.lua` addon tests passed. The separate pre-existing
`gearPersistence.lua` fixture fails because it lacks the `GetAddonVersion` stub.
Windows binaries are unsigned.

`v1.6.0` is published. `v1.6.1` is an unpublished local candidate; preparation
alone does not authorize a commit, push, tag, publication, or deployment.
Recheck source, manifest, archive contents, and publication state before
publishing. Never reuse an existing tag or assume artifacts are fresh.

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

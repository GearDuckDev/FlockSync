## FlockSync 1.4.0

### Kill-list adds now include the last name
- Adding a killer from the "Killed by an opposing player?" prompt now saves
  their full **First Last** name instead of only the first name. The same fix
  applies to the portrait menu and `/fs kill add` while targeting someone.
- Kill-list alerts, the nameplate skull and your personal win/loss record now
  match these players by their full name.

**If you added players with FlockSync 1.3.0:** entries saved through the
death prompt or portrait menu may show only a first name and will no longer
alert. Remove them in `/fs kill` and add them again (for example, from the
next death prompt or the portrait menu). Wins and losses recorded against
those first-name-only entries are not carried over. Entries typed in by hand
with a full name, and all entries from 1.2.0 or earlier, are unaffected.

### Choose guild or personal when adding your killer
- The "Killed by an opposing player?" prompt now has two buttons for each
  unlisted killer: **Add to guild** shares them with your guild's kill list,
  and **Personal only** keeps them private. Nothing is added until you click.
- **Add to guild** follows the same rules as adding a guild target by hand: you
  need current guild information, and the target is sent to the guild.

### Move existing targets between lists
- The **Edit** window now lets you tick and untick **Guild Shared** and
  **Personal** on any existing entry, including entries from before this
  update. Ticking a list adds the target to it; unticking removes the target
  from only that list. At least one list must stay ticked; use **Remove** to
  delete a target.
- Changing a guild target's reason, or removing it from the guild list, still
  needs an officer or the target's author.

### Sorted, searchable kill list
- The Kill List tab is now sorted alphabetically by first name (then last
  name).
- A **Search name** box beside **Add target** filters the list as you type.
  Any part of a name matches, ignoring capitals, e.g. `quinn` finds
  "Zara Quinn". Clear the box to see everyone again.

Other 1.3.0 features are unchanged: in-sight alerts from enemy nameplates,
click-to-target popup and sound, the local skull icon, the killer prompt only
outside battlegrounds/arenas, and personal per-character win/loss records that
are never synced to the guild.

### Upgrade instructions
1. Members: exit WoW and install **FlockSync 1.4.0** from
   **FlockSync-Raider-Only.zip** or CurseForge. Extract the `FlockSync` folder
   directly into the client's `Interface\AddOns` and keep your SavedVariables.
2. Collectors: exit WoW and install **FlockSync-Addon-Bundle.zip** into the
   same `Interface\AddOns` folder, or replace only the `FlockSync` folder.
   AppHelper is unchanged.
3. Desktop **1.1.0** and the server (API/web **1.1.1**) are unchanged; do not
   reinstall or redeploy them for this release.
4. In game, open `/fs kill` and re-add any first-name-only entries described
   above. Use **Edit** to move any existing target onto or off the guild list.
   Keep enemy nameplates on (**Shift+V**) for in-sight alerts.
5. Upgrading from a release older than **1.2.0**? Follow the 1.2.0 server-ID
   migration and server-update steps in [DEPLOYMENT.md](./DEPLOYMENT.md) and
   [RELEASES.md](./RELEASES.md#120-connected-realm-and-server-id-migration-candidate-acceptance)
   first. Do not reset SavedVariables or edit the database by hand.

First install: see [DEPLOYMENT.md](./DEPLOYMENT.md).

### Download choices
- **FlockSync-Raider-Only.zip:** main addon for members; no collector tooling.
  Members do not need Desktop or a website account.
- **FlockSync-Addon-Bundle.zip:** main addon plus AppHelper for collectors.
- **FlockSync-Setup-1.1.0-x64.exe:** Windows collector installer (unchanged);
  choose this or the portable download, not both.
- **FlockSync-Portable-1.1.0-x64.exe:** Windows collector alternative
  (unchanged).
- **FlockSync_Remote_Server_Deploy.zip:** API/web source and deployment tools
  for server operators (unchanged); it is not a prebuilt Docker image.
- **flocksync-release.json:** component-version manifest; attach it beside the
  five payloads on the same publicly readable GitHub Release.

Collectors need both addons, Desktop, and an authorized OFFICER/ADMIN website
login.

### Component versions
| Component | Version | Status |
| --- | --- | --- |
| Main addon | **1.4.0** | Updated; full names, guild/personal killer adds, list changes in Edit, sorted/searchable list |
| AppHelper | **1.0.0** | Unchanged; reinstall not required |
| Desktop | **1.1.0** | Unchanged; reinstall not required |
| API/web | **1.1.1** | Unchanged; no redeploy required |
| Shared types | **1.1.0** | Unchanged |
| Root workspace metadata | **1.0.0** | Unchanged |

### Channel and publication
Prepare one GitHub release on the normal **Release** channel, tagged
**v1.4.0** and titled **FlockSync 1.4.0**, with **Set as a pre-release**
unchecked and all six assets attached. Only the main addon has a newer
component version, so Desktop and server update checks will not notify.
Publish the main addon ZIP separately on CurseForge as **1.4.0** (Release).

### Verification and acceptance
Lua 5.1 addon tests passed 21/21 and every addon module compiled. A new
regression test simulates Forever returning only the first name from
`UnitName`; it fails without the fix and passes with it. New tests cover the
death prompt's **Add to guild** / **Personal only** buttons and ticking or
unticking lists on existing entries in the Edit window. Another test checks
first-name sorting across realms (it fails with the old realm-first order) and
the name search. Workspace typecheck passed. The complete bundle and manifest
were built with `package-release.ps1 -ReleaseVersion 1.4.0`. These 1.4.0
changes have not yet been confirmed in game; see
[kill-list encounter acceptance](./RELEASES.md#kill-list-encounter-candidate-acceptance).

### Maintainer / next-agent handoff
`v1.4.0` is prepared locally but not committed, tagged or published.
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

## FlockSync 1.3.0

### Kill-list enemies alert when they come into sight
- FlockSync now notices kill-list enemies as soon as their **enemy nameplate**
  appears, with no need to target or mouse over them. Your target, focus,
  mouseover, target-of-target and your group's targets are also checked.
- Players from other servers on your connected realm now match the kill list
  correctly.
- Only players on your kill list alert. Other enemies never cause a popup,
  sound or skull.
- A listed enemy shows a popup for 12 seconds and plays a sound. **Click the
  popup to target that player.** Clicking is unavailable while you are in
  combat (a WoW restriction); the popup and sound still appear.
- A **skull icon** appears over the listed enemy's nameplate. It is now on by
  default; if you had previously turned it off, it stays off. The skull is only
  visible to you; it is not a raid marker.
- Turn on enemy nameplates (**Shift+V**) for in-sight detection. Players
  beyond nameplate range or in stealth cannot be detected.

### Add your killer to the kill list
- Outside battlegrounds and arenas, when an opposing player kills you,
  FlockSync asks whether to add them to your **personal** kill list. Nothing
  is added unless you confirm, and the entry is never guild-shared.
- If the game cannot prove who landed the killing blow, recent opponents are
  offered as unconfirmed choices. Choose **Skip / not sure** to record nothing.

### Personal win/loss record
- Each kill-list enemy shows your wins, losses and win rate, for example
  **Personal: 2W / 1L (67% wins)**, in the kill-list panel and alert popup.
- Records are kept separately for each of your characters and are **never
  synced to the guild**. Victories that cannot be proven are confirmed by you.

### Upgrade instructions
1. Members: exit WoW and install **FlockSync 1.3.0** from
   **FlockSync-Raider-Only.zip** or CurseForge. Extract the `FlockSync` folder
   directly into the client's `Interface\AddOns` and keep your SavedVariables.
2. Collectors: exit WoW and install **FlockSync-Addon-Bundle.zip** into the
   same `Interface\AddOns` folder, or replace only the `FlockSync` folder.
   AppHelper is unchanged.
3. Desktop **1.1.0** and the server (API/web **1.1.1**) are unchanged; do not
   reinstall or redeploy them for this release.
4. In game, check `/fs killoptions` and turn on enemy nameplates.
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
| Main addon | **1.3.0** | Updated; kill-list detection, killer prompt, personal record |
| AppHelper | **1.0.0** | Unchanged; reinstall not required |
| Desktop | **1.1.0** | Unchanged; reinstall not required |
| API/web | **1.1.1** | Unchanged; no redeploy required |
| Shared types | **1.1.0** | Unchanged |
| Root workspace metadata | **1.0.0** | Unchanged |

### Channel and publication
Prepare one GitHub release on the normal **Release** channel, tagged
**v1.3.0** and titled **FlockSync 1.3.0**, with **Set as a pre-release**
unchecked and all six assets attached. Only the main addon has a newer
component version, so Desktop and server update checks will not notify.
Publish the main addon ZIP separately on CurseForge as **1.3.0** (Release).

### Verification and acceptance
Lua 5.1 addon tests passed 21/21 and every addon module compiled. Workspace
typecheck passed. The maintainer reported that the kill-list alert,
click-to-target and related behavior work in game. The complete bundle and
manifest were built with `package-release.ps1 -ReleaseVersion 1.3.0`.
Re-verification steps are in
[kill-list encounter acceptance](./RELEASES.md#kill-list-encounter-candidate-acceptance).

### Maintainer / next-agent handoff
`v1.3.0` is prepared locally but not committed, tagged or published.
Kill-list detection is event-driven (nameplates and unit events), never a
timer or the combat log. Click-to-target uses a secure `/targetexact` button
whose attributes only change out of combat. Personal win/loss records live in
per-character SavedVariables and must not be synced.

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

# Publishing FlockSync: one release, all downloads

Publish **one GitHub Release** with all artifacts and `flocksync-release.json`.
The overall Git tag identifies the bundle; the manifest identifies the version
of each component. Desktop, server, and addon update checks compare their own
installed version with their own manifest entry, never with the bundle tag.

## Current release preparation

| Item | Version |
| --- | --- |
| Combined GitHub tag | `v1.6.0` (Release channel; candidate) |
| Desktop | `1.4.0` (updated) |
| API + web / server | `1.3.0` (updated) |
| Main addon | `1.6.0` (updated) |
| AppHelper | `1.0.1` (version-only refresh) |
| Shared types | `1.3.0` (updated) |
| Root package | `1.0.0` |

### Changes in this release

- Guildmates with the updated main addon exchange versions and warn an
  out-of-date player in chat and in a combat-safe dismissible popup.
- Administrators can show each character's last reported addon version on
  the roster. Update the server before Desktop; preserve settings and data.
- Desktop installs a missing AppHelper and updates an existing one after WoW
  closes, without changing the main addon.
- AppHelper is bumped to trigger Desktop's existing automatic update, without
  changes to its functionality.
- The previous published combined release is `v1.5.3`. Prepare this release with
  `.\scripts\package-release.ps1 -ReleaseVersion 1.6.0`.
  Use the normal Release channel, not a GitHub prerelease.
- The maintainer reported testing successful, including missing-helper
  installation. Earlier multiplayer rolls and
  raid-instance capture/recovery checks remain deferred.
- See [RELEASE-NOTES.md](./RELEASE-NOTES.md) for upgrade instructions and
  [SERVER-OPERATIONS.md](./SERVER-OPERATIONS.md) for portable maintenance guidance.

## Each time you release

1. Update **only changed components' versions**. A bug fix increments the patch
   (`0.2.1-beta` -> `0.2.2-beta`); a feature increments the minor
   (`0.2.1-beta` -> `0.3.0-beta`). Keep API and web versions aligned. Update the
   TOC of each affected addon. Reserve `1.0.0` for general availability.
2. Choose a new overall release version. Normally increment the previous
   bundle tag's patch for fixes or minor for features. It does not need to equal
   every component version. Never reuse a published tag.
3. Run the relevant tests. Build/package everything with one PowerShell command
   from the repo root (replace the version for future releases):

   ```powershell
   .\scripts\package-release.ps1 -ReleaseVersion 1.6.0
   ```

   This typechecks, builds API/web, packages desktop/addons/server, copies the
   executables to the output folder, and generates the manifest from actual
   package/TOC versions. It stops on failure and removes an old manifest first,
   so a failed build cannot leave a publish-ready old manifest.
4. After verifying the generated manifest and its assets, remove superseded local
   downloads from `release` using explicit file paths. Keep all current manifest
   assets, including unchanged component versions. Keep only the current release
   section in `RELEASE-NOTES.md`, preserving the maintainer handoff and applicable
   safety/migration guidance; previous notes remain in Git history. Do not delete
   published releases or tags.
   Review `git status` and the diff, stage intended source/docs/version changes,
   and commit with a user-facing changelog. Build output remains gitignored.
5. Push the commit and create **one** tag:

   ```powershell
   git push origin main
   git tag -a v1.6.0 -m "FlockSync 1.6.0"
   git push origin v1.6.0
   ```

6. On GitHub, open **Releases -> Draft a new release**:
   - Tag: `v1.6.0`.
   - Title: `FlockSync 1.6.0`.
   - Paste the combined changelog, download choices, and upgrade instructions.
   - Check **Set as a pre-release** for alpha/beta builds.
     For `v1.6.0`, leave it **unchecked**; the maintainer requested the normal
     Release channel. Publication still requires separate authorization.
   - Attach the six files below. Publish only after all uploads finish.
7. The CurseForge workflow automatically publishes the main addon when the GitHub
   release is published, using the main addon's version and the tag's matching
   **Alpha**, **Beta**, or **Release** type. Configure `CF_API_TOKEN` first.
   Unchanged main addon versions are skipped; see the workflow section below.
8. Verify downloads and manual checks using the intended channel. Smoke-test
   the installer/portable app and in-game addon before distributing widely.

## Upload these six files from `release`

| File | Audience |
| --- | --- |
| `flocksync-release.json` | Required component version manifest; every release |
| `FlockSync-Setup-1.4.0-x64.exe` | Windows installer |
| `FlockSync-Portable-1.4.0-x64.exe` | Windows portable app |
| `FlockSync_Remote_Server_Deploy.zip` | Web/API Docker deployment source |
| `FlockSync-Raider-Only.zip` | Main addon for guild members |
| `FlockSync-Addon-Bundle.zip` | Main addon + AppHelper for officers |

Executable filenames change with the desktop version. The packaging script
prints the exact list for each release. Do not upload old matching-pattern
files just because they remain in the output folder. Do not rename the files
without updating the manifest/packager. Never upload real environment files,
databases, SavedVariables, credentials, or machine-local settings.

## Why unchanged components do not notify

For example, this `v0.3.4-beta` bundle contains:

- desktop `0.2.2-beta` (unchanged);
- server `0.2.2-beta` (unchanged);
- addon `0.3.2-beta` (updated).

Server and desktop users already on `0.2.2-beta` receive no update notice.
Addon users on `0.3.1-beta` can receive a notice through the synced release catalog.
Rebuilding an unchanged component
does not itself increment its version. **If behavior changed, increment its
component version**; checkers compare versions, not source code or file hashes.
The manifest is generated, not a hand-maintained list.

## Channels and compatibility

| Selected channel | Eligible component versions |
| --- | --- |
| Release (default) | Stable only |
| Beta | Beta and stable |
| Alpha | Alpha, beta, and stable |

Supported versions: `MAJOR.MINOR.PATCH`, optionally with `-alpha`, `-alpha.N`,
`-beta`, or `-beta.N`. The bundle tag must be `v<version>` and match the
manifest's `releaseVersion`. Mark alpha/beta bundles as GitHub prereleases;
stable bundles must not be marked as prereleases. Component eligibility uses
each component's version suffix, so an unchanged stable component can remain
stable inside a preview bundle. Draft releases are ignored.

The checker selects the highest eligible component version across published
releases, not simply the newest GitHub release. Missing manifests on old
unprefixed releases are ignored. Legacy component-prefixed releases remain
readable for compatibility, but **do not create three releases going forward**.
Malformed/unavailable manifests report an error rather than a false
"up-to-date" result. Components missing their declared downloads are ineligible.

Previously distributed checkers do not understand this combined manifest.
Install/deploy this manifest-aware version manually for the initial upgrade.
Afterward, subsequent combined releases are detected normally.

Release metadata/downloads must be publicly readable. A private source
repository needs a public releases-only repository or a separate update
service. Configure desktop `githubRepo` in its user-data `config.json` and API
`GITHUB_REPOSITORY` accordingly. Never embed a personal access token.

## Server installation and automatic backup

Preserve `.env` and the `data` directory while extracting/selecting
the new source. Confirm `NAS_BACKUP_PATH` is configured and its directory
already exists and is writable; mount the backup storage first if applicable.

From the deployed project directory on the remote server:

```sh
sh deploy/update-server.sh
docker compose ps
docker compose logs --tail 100 api web
docker compose logs --tail 100 cloudflared
```

The script creates and verifies a uniquely named SQLite backup at the chosen
destination **before rebuilding or restarting API/web**. Backup failure aborts
the update. Pre-update backups remain until manually removed. Direct Docker
commands bypass this guard. Keep a separate secure copy of configuration.
The script also starts missing/stopped backup and Cloudflare tunnel containers.
There is no need to take the whole stack down. Verify tunnel logs and public login.
New installations copy `.env.example` to `.env` and configure it before starting.
Existing installations rename `.env.production` to `.env` without overwriting
an existing file; remove any old `COMPOSE_ENV_FILES=.env.production` override.
Compose now loads `.env` automatically, including for plain `docker compose down`.
The ZIP contains source, not prebuilt images; Docker must be running.
Never use `docker compose down -v` as an upgrade step. Verify login and sync.
See [DEPLOYMENT.md](./DEPLOYMENT.md) for setup and restore guidance.

## Addon reminders

### CurseForge: one main addon for everyone

CurseForge project **1756960** distributes **FlockSync**, the main addon used by
both members and officers. It is not a separate member-only codebase: guild
permissions and the account's recognized guilds determine catcher status.
Officers additionally need **FlockSync AppHelper** and the desktop app. For now,
download the officer bundle from GitHub for those extra files. Do not upload the
member ZIP and officer bundle as competing files on the same CurseForge project;
the client does not offer a reliable member/officer edition selector.
An independent, optional AppHelper CurseForge project can be added later, with
its own project ID, version, and upload workflow.

Suggested project description:

> All guild members install FlockSync. Officers collecting guild data also need
> FlockSync AppHelper and the Windows desktop app from our GitHub release.
> Regular members do not need AppHelper, the desktop app, or a server account.
> For officer setup, download FlockSync-Addon-Bundle.zip from GitHub; it includes
> the same main FlockSync addon plus AppHelper. Do not nest the extracted folders.

### Set up the BigWigs action once

1. Generate a CurseForge upload API token in your author account. It must have
   permission to upload to project 1756960; it is not a Cloudflare token.
2. In GitHub, open **Settings -> Secrets and variables -> Actions -> New
   repository secret**, name it **CF_API_TOKEN**, and paste the token privately.
   Never put it in source, an issue, a workflow input, or release notes.
3. Commit/push `.github/workflows/curseforge.yml` to the default branch and
   include it in future release tags. GitHub uses the workflow at the release
   tag for release events; tags created before this change are not retroactive.
4. Open **Actions -> Package or publish CurseForge addon -> Run workflow**.
   Enter an existing combined release tag. Leave **publish** unchecked first.
5. Download the workflow artifact, then inspect the inner addon ZIP. It must
   contain `FlockSync/FlockSync.toc` and the main addon Lua files, without
   AppHelper, API/web/desktop code, database files, or environment configuration.
6. For future releases, publish the GitHub Release after uploading all six
   release assets. The `release: published` event uploads the verified main
   addon to CurseForge automatically. It covers stable releases and pre-releases;
   merely pushing a tag or saving/editing a draft does not trigger an upload.
7. For an already-published release, or an upload that still needs its first
   attempt, run manually with **publish** checked. Manual runs bypass the
   unchanged-version guard. Check CurseForge first to avoid uploading duplicates.
   Verify the file, game version, release type, and moderation status there.

The artifact uploader explicitly includes the exact verified ZIP inside the
hidden `.curseforge-release` directory. Keep `include-hidden-files: true` on
that step; upload-artifact otherwise skips dot-prefixed directories. If an
older run failed only at artifact saving, check the preceding CurseForge upload
step and the project's files before publishing again to avoid duplicate uploads.

The workflow uses checkout v7, github-script v9 and upload-artifact v7 on
GitHub-hosted `ubuntu-latest` (Node 24 actions; runner >=2.327.1). Keep the
default zipped artifact format: the downloaded artifact wraps the addon ZIP.
The github-script step uses injected `github`, `core` and `exec` objects;
do not replace them with CommonJS imports of the ESM-only Actions GitHub package.
BigWigs remains on its v2 channel (2.7.0 at the November 5 check).

Keep `.github/curseforge.pkgmeta` exclusions current when adding root documents.
The archive verifier intentionally rejects extra files, including upgrade plans
and server operations documents. After workflow changes, run a manual preview
with **publish unchecked** on the branch containing the changes, using an
existing matching-channel release tag. Local packaging does not establish that
GitHub's artifact service or runner integration passed.

Automatic runs skip a main addon version already present in an earlier published
combined GitHub release, preventing server/desktop-only releases from re-uploading
the unchanged addon. This checks GitHub history, not CurseForge upload status;
if an earlier upload failed or was never attempted, use a manual run.
Rerunning a successful publishing job can still duplicate an upload: inspect the
project's files first. The package label comes from the main addon's TOC, not the
overall bundle tag. AppHelper is never included in this CurseForge upload.

| Combined tag | GitHub release setting | CurseForge file type |
| --- | --- | --- |
| `v0.4.0-alpha` or `v0.4.0-alpha.1` | Pre-release | Alpha |
| `v0.4.0-beta` or `v0.4.0-beta.1` | Pre-release | Beta |
| `v0.4.0` | Not a pre-release | Release |

Use a plain `vX.Y.Z` tag for **Release**, not a literal `-release` suffix:
FlockSync's manifest/update checkers use standard stable versions with no suffix.
The workflow rejects unsupported tags and automatic runs with an inconsistent
GitHub pre-release flag. The tag and main addon TOC must share the same channel.
BigWigs derives the upload type from the selected Git tag, including manual
runs; the overall tag version and the addon's component version may differ.

BigWigs detects Forever from Interface `16001`; do not substitute a retail or
Classic interface just to make an upload pass. If CurseForge does not offer
the matching game version for your pending project, resolve that with
CurseForge rather than mislabeling compatibility. Upload acceptance does not
guarantee public listing or client availability while moderation is pending.
No `GH_API_TOKEN` is supplied: this action does not create another GitHub Release
or modify the combined release assets. The existing PowerShell release packager
remains the source of the six combined-release downloads.

WoW cannot fetch GitHub directly. The API supplies addon release metadata during
desktop sync; AppHelper loads it and guild snapshots relay compact versions to
members. Fresh metadata may require a subsequent sync/login.

AppHelper updates are checked independently against its own installed TOC version.
Updated desktop clients opt into helper metadata from the updated API and write
it to AppHelper SavedVariables. The main addon checks this metadata once at
initial login and, when AppHelper needs updating, prints its installed/latest
versions and points to `github.com/GearDuckDev/FlockSync/releases` for the officer
bundle. This is plain chat text, not a clickable external hyperlink. Members
without AppHelper receive no helper notice. The helper's own alpha/beta/stable
channel controls preview eligibility independently of the main addon. Older
desktop clients do not receive the new response field; update API, desktop, and
main addon to enable this feature. Stale/no metadata cannot prove it is current.

### Website-authorized guild collectors

Website ADMIN and OFFICER accounts can collect guild broadcasts on low-ranked
alts without first logging in on an in-game officer. Install the main addon,
AppHelper, and desktop app, complete addon setup, then log into the desktop app
with the authorized website account. Log out or `/reload` on a character in the
intended guild, let desktop sync finish, and `/reload` again to load the grant.
The server returns a grant scoped to that synced character's guild name and
realm. All characters sharing that WoW account's SavedVariables can collect in
that same guild regardless of rank; other guilds, other realms, and guildless
characters do not inherit it. Normal in-game officer detection still works.

There is currently no website guild-assignment model: the guild comes from the
synced character, not a new user-management setting. A subsequent sync replaces
the grant (a guildless sync clears it). Each WoW account folder needs its own
sync. Guild traffic is only caught while logged in and requires the desktop
app for uploads. Website role checks still run on every upload; local cached
permissions are not an alternative to API authorization. Update the API before
the desktop app and main addon; older API builds reject the new sync field.

The addon checks its saved catalog at character login and `/reload`. After setup,
guildmates with the version-exchange feature also compare their installed TOC
versions while online, including after a guildmate logs in later. A newer peer
or saved catalog update causes one main-addon chat notice and an OK-dismissable
popup per login or `/reload`. The chat notice is immediate; the popup waits
until combat ends, and hides during combat if not yet acknowledged. A peer
version is a hint, not proof that a published update exists. Existing older
addons cannot show the peer notice until updated to include the feature.
Stable installs ignore previews; beta installs see beta/stable; alpha installs
see all three. Use CurseForge to check releases and manage preview downloads.
No notice does not guarantee that the addon is current. AppHelper release
notices remain separate chat-only notices on initial login.

### Guild version notice candidate: in-game acceptance

The candidate member ZIP is `release\FlockSync-Raider-Only.zip`; collectors can
instead use `release\FlockSync-Addon-Bundle.zip`. These are local test builds,
not published releases. Use two consenting test accounts in the same test
guild, complete setup on both, and preserve their SavedVariables. Install this
candidate on both clients with WoW closed. To simulate a future release, change
only the installed test copy's main addon TOC version on one client to a higher
stable version; do not edit the repository TOC or install over production data.

1. Log in the lower-version character, then the higher-version character.
   Expect one private FlockSync chat notice and one OK-dismissable popup on the
   lower-version client only. Dismiss the popup and confirm it does not repeat.
2. Log out both, then reverse the order. Expect the same notice after the
   lower-version client joins. Repeated guild activity must not repeat it.
   `/reload` the lower-version client while the newer one remains online;
   expect one new chat notice and popup for that reload.
3. In a safe test encounter, keep the lower-version character in combat while
   the higher-version character logs in. Expect the chat notice immediately but
   no popup until combat ends. If combat begins while an unacknowledged popup is
   visible, expect it to hide and return after combat; OK must dismiss it.
4. Optional: use a higher `-beta` TOC version on one client and a stable version
   on the other. The stable client must not receive a preview notice.
5. Log out, restore both test addon copies to their original versions, and
   retain their SavedVariables. Report each login order, TOC versions, the
   messages or errors observed, combat behavior, and any missing or repeated
   notices.

Real guild transport and Forever client behavior remain a release blocker
until the maintainer reports these checks. Old addons without the new exchange
cannot show its notice.

### Character addon versions: candidate acceptance

The admin roster checkbox shows each character's last reported main-addon
version, or **unknown**. It is remembered in the current browser and does not
prove that a character is online or current. Members and officers cannot view
the field through the roster API. A newer report wins by its own server-time
timestamp; older addons do not erase a known version.

Use an isolated test server and test WoW accounts, never production data.
Back up the test database before upgrading. Update the test server first using
`release\FlockSync_Remote_Server_Deploy.zip`: older APIs reject the new
per-character field. Then use either `release\FlockSync-Setup-1.4.0-x64.exe`
or `release\FlockSync-Portable-1.4.0-x64.exe`, and the addon
ZIPs named above. Complete setup, and have an updated collector receive a test
member's character broadcast while both are online. Log out the collector and
wait for Desktop sync. The server migration retains existing characters as
unknown until a report arrives; an older Desktop or collector does not forward
new reports.

1. Sign in as an administrator on the test website. Check **Show last
   reported addon versions** on the roster: expect the test character's TOC
   version beside their name, and **unknown** for unreported characters.
2. Reload the page and switch the checkbox off and on; expect the choice to
   persist in that browser. Check both desktop-width and mobile-width layouts.
3. Sign in as an officer and member. Neither should see the checkbox or version
   information. Repeat after a collector sync and roster refresh.
4. With two test characters reporting different versions, confirm each retains
   its own version. An older or missing report must not erase a newer one.
5. Stop the isolated test services and restore the test database/addon copies
   if needed, preserving SavedVariables. Report versions, sync results, missing
   or stale values, access-control failures, and any errors.

In-game collection and end-to-end testing against Forever remain release
blockers until reported by the maintainer. The candidate archives and local
Desktop builds are not published releases; do not deploy them to production.

## Addon regression checks (development)

From the repository root with Lua 5.1 installed:

```powershell
lua5.1 .\apps\addon\test\reviewRegressions.test.lua
lua5.1 .\apps\addon\test\localCapture.test.lua
lua5.1 .\apps\addon\test\collectorAuthorization.test.lua
lua5.1 .\apps\addon\test\releaseRelay.test.lua
lua5.1 .\apps\addon\test\databaseReset.test.lua
lua5.1 .\apps\addon\test\memberGroups.test.lua
lua5.1 .\apps\addon\test\memberRelay.test.lua
lua5.1 .\apps\addon\test\killGuildEvents.test.lua
```

The review regressions cover guild-lookup exhaustion and leaving/rejoining
during retries, profession-summary pruning with a newer export timestamp, and
5,000 repeated item-search refreshes with bounded, unique recency entries and
correct eviction. Failed CHARACTER guild lookups report a skipped broadcast
in chat, clear pending state, and allow a later broadcast attempt to retry.
These checks use mocks; also verify UI and guild behavior in game before release.

### Kill-list encounter candidate acceptance

Shipped as main addon `1.3.0` in combined release `v1.3.0`; AppHelper,
Desktop, API/web and shared types are unchanged.

Automated results (2026-12-04): all 21 Lua 5.1 addon test files passed, all
addon modules compiled, and `pnpm run typecheck` passed. The maintainer
reported the feature working in game. Use the checks below to re-verify
future changes to kill-list detection.

**Possible now:** from the repository root, run `pnpm run typecheck`, then run
all `apps/addon/test/kill*.test.lua`, `realmMigration.test.lua` and
`onboardingKillList.test.lua` under Lua **5.1** (not the installed Lua 5.4).
An isolated Python environment with `lupa.lua51` can execute each test using
`LuaRuntime().execute(test_source)`; create a fresh runtime per file.
Build only the addon candidates with `.\scripts\package-addons.ps1`.
No server deployment, live restart, or complete-release packaging is needed.

**Game-required / pending maintainer report:**
1. Use a disposable WoW client/account and consenting opposing-player test
   characters, not production SavedVariables. With WoW closed, back up that
   test client's addon folder and SavedVariables. Install
   `release\FlockSync-Raider-Only.zip` into its `Interface\AddOns`, yielding
   `FlockSync\FlockSync.toc`. Collectors may instead use
   `release\FlockSync-Addon-Bundle.zip`; AppHelper is unchanged.
2. Log in, complete setup, and enable Kill List, Personal, popup, sound and the
   local-only skull in `/fs killoptions`. Enable enemy nameplates and Master
   sound. Add one opposing player to the personal list; leave another unlisted.
3. Bring the listed player into exposed nameplate range without targeting them.
   Expect one box, sound and local skull; the unlisted player must never alert.
   Test same-server and cross-server targets. Confirm target/mouseover/focus,
   late name data, and already-visible players after `/reload`. Expect a
   60-second per-target alert cooldown. Hidden units cannot be detected.
4. Outside combat, click the alert and verify it selects that exact player.
   Start combat and expose a different listed player: popup/sound still work,
   but targeting must say unavailable, with no blocked-action warning and no
   invisible/stale click region. End combat while the alert is still visible
   (12 seconds): targeting should work again. Close/expire the alert and verify
   clicks no longer target anyone.
5. Fight a listed enemy. Verify your own proven killing blow adds one personal
   win; a groupmate's proven killing blow does not. When credit is unreadable,
   expect a confirmation after a recently engaged, previously alive enemy
   dies. **Skip / not sure** changes nothing; confirm only real victories.
   Repeated health/nameplate events must not duplicate the result.
6. Outside a battleground/arena, have an unlisted opposing player kill the test
   character. A readable fatal recap should offer that player; otherwise
   recent engaged opponents are explicitly unverified choices. Skip first:
   nothing should be added. Repeat and click **Personal only**: expect a
   personal entry with the full First Last name and one loss, no guild entry.
   Repeat with another killer and click **Add to guild**: expect a guild entry
   that guildmates receive. An already-listed proven killer shows **Record
   result** instead. No readable PvP evidence/candidate means no attribution.
   Repeat inside a battleground/arena: no death/add prompt should appear.
   Then open **Edit** on an existing personal entry: tick **Guild Shared** to
   share it, untick **Personal** to remove only the personal copy, and confirm
   unticking both is refused. On the Kill List tab, confirm names are in
   first-name A-Z order and that typing part of a name in **Search name**
   shows only matching entries.
7. Check personal totals and the rounded win percentage (e.g. 2W/1L = 67%).
   Reload/relog: totals persist. Switch characters and check they remain
   separate. A guildmate's received history must not alter their own totals;
   manual confirmations must not appear as shared verified battles.
8. Disable each alert option, personal list and Kill List in turn; confirm
   the intended opt-outs, preserved entries, removed skulls and no stale click
   regions. Restore settings after testing.
9. Report client build, test steps, exact expected/actual totals, server IDs,
   nameplate visibility, combat state, recap availability and any Lua/blocked
   action errors. Do not share real SavedVariables or credentials. Exit WoW
   before rollback; restore only the disposable test client's backed-up files.
   Keep production unchanged. No temporary server is started by these checks.

### 1.2.0 connected-realm and server-ID migration candidate acceptance

This is not release acceptance until the maintainer reports successful checks.
Use a disposable test guild, test accounts, a staging server, and an isolated
Desktop configuration; never test against production without explicit approval.

1. On an isolated staging copy, back up the database before installing the new
   API/web source. Confirm characters are assigned the server number extracted
   from their own `Player-<id>-...` GUIDs and guild data is keyed by name.
2. Start a disposable database whose legacy guild realm label is shared by
   characters on several server IDs, without `GUILD_SERVER_ID`. API startup
   must succeed and keep the label as the guild's displayed realm and as the
   realm of existing label kill targets.
3. With test accounts and WoW closed, back up SavedVariables and install the
   updated member/collector addon folders. Confirm the main addon reads the
   GUID server ID even when the client realm name is blank, then verify the
   one-time saved-data migration leaves ambiguous/unmapped labels unchanged.
4. Keep an authorized updated collector online while a member broadcasts.
   Log out the collector, wait for successful Desktop sync to staging, and
   check the character's Last Seen and displayed **Server <id>** on the
   staging website. Log in again to load server-returned helper data.
5. Confirm an older addon member can still send gear/Last Seen, that two
   updated collectors on different server IDs of the same guild are both
   authorized and see the same shared kill list, and that old/new addon
   kill-list peers do not interoperate until all peers update.
   Report tested server IDs and results without account names or SavedVariables.
6. Exit WoW, restore test SavedVariables/addon folders, and remove staging test
   data through the normal UI. Never run this checklist against production
   without explicit approval.

### Desktop AppHelper auto-update acceptance

Use a test client copy (not a linked development folder) and back up its
`Interface\AddOns\FlockSync_AppHelper` folder first.

1. Set that copy's `FlockSync_AppHelper.toc` `## Version:` lower than the
   published AppHelper version, point Desktop's WoW path at the copy, and
   leave the test client running. Start Desktop; within about 20 seconds the
   log must say the update will install after World of Warcraft closes, and
   the folder must be unchanged.
2. Close the client. Within about a minute the log must report the update,
   the TOC must match the release, and the old copy must be in
   `FlockSync-Updates\backup` beside `Interface`. SavedVariables and the main
   `FlockSync` folder must be unchanged.
3. With a junction/symlinked AppHelper folder, Desktop must log that automatic
   updates are skipped and leave the link and its target untouched.
4. With WoW closed, remove the helper from the test copy. Start the test
   client, then Desktop. Confirm the helper is not installed until the client
   closes, then appears with the published helper version within about a
   minute. Check the main addon and SavedVariables remain untouched.
5. Point Desktop at a nonexistent client path and confirm it logs an error
   without creating an AddOns folder. Restore the backed-up folder and Desktop
   WoW path afterwards.

This is a candidate check, not release acceptance. Use a disposable test guild,
test server and test WoW account. Back up the account's SavedVariables first;
do not test against production without explicit approval.

1. Note the numeric server ID in a test character's GUID (`Player-6930-...`)
   and confirm the website displays it as **Server 6930**.
2. With WoW closed, install the candidate `release\FlockSync-Addon-Bundle.zip`
   for the collector, or `release\FlockSync-Raider-Only.zip` for a test member.
   Preserve SavedVariables and install both folders at the proper AddOns level.
3. Confirm the addon detects the server ID from the player GUID even when
   WoW returns a blank realm name. Its one-time SavedVariables migration
   rewrites records whose GUID identifies a server and leaves unmappable or
   ambiguous legacy labels unchanged.
4. Log out, let Desktop sync succeed, then log in again. With the Kill List
   enabled, check that existing website targets appear. Select Guild Shared
   or Personal when adding a test target; OK should enable. Shared targets
   should reach an online test guildmate and, after logout and sync, the website.
   Personal targets must remain local.
5. Also check a member's guild catch-up, a different-guild/ruleset rejection,
   target edit/removal and any disabled-button feedback. Report the exact
   identity used, sync result, symptoms and errors, without credentials or
   SavedVariables contents.
6. Close WoW before restoring the test SavedVariables and previous addons.
   Remove test website targets through the normal UI, not direct database edits.
   No temporary test service is needed. Production use and distribution remain
   blocked until the live-server identity is confirmed and the maintainer
   reports successful in-game acceptance.

### Manual group visibility check

1. Use a non-production test guild and the refreshed
   `release\FlockSync-Addon-Bundle.zip` for collectors plus
   `release\FlockSync-Raider-Only.zip` for members. Back up the test accounts'
   SavedVariables, then replace addon files only while WoW is closed.
2. Log in with an authorized collector, complete the normal Desktop sync, and
   let its officer addon relay the snapshot to guild members.
3. Check the website with an ordinary signed-in member and the in-game Raid
   Schedule with a non-officer member. Both should show all guild lineups/raid
   teams, with no character-assignment controls or linking instructions.
4. Confirm snapshot sharing and member Kill List edits still work; check for no
   addon errors. Exit WoW before restoring the SavedVariables backup or removing
   the test addons. Report the client, account role, steps, and any errors.

## Live beta verification (development)

To repeat the older/current/newer version matrix against the published beta
without editing source versions or using production data, build isolated images:

```powershell
pnpm --filter @flocksync/api build
docker build -f Dockerfile.api -t flocksync-api:update-verification .
docker build -f Dockerfile.web -t flocksync-web:update-verification .
node scripts\test-updates-live.mjs
```

This opt-in check requires Docker and public GitHub access. It expects a beta
bundle, exercises the real GitHub catalog and HTTP endpoints with isolated
databases for all user roles, and tests matching, older, and newer component
versions/channels. Only temporary container copies of the API package version
are changed. Test containers, network, and temporary files are removed afterward.
It does not run automatically in the ordinary offline test suites.

To include the desktop updater's live GitHub check and native Electron transport
smoke test, run from the repository root:

```powershell
$env:FLOCKSYNC_LIVE_UPDATE_TEST = "1"
$loader = ([System.Uri](Resolve-Path .\apps\desktop\test\typescript-loader.mjs).Path).AbsoluteUri
try {
  node --experimental-transform-types --experimental-loader $loader --test .\apps\desktop\test\*.test.ts
} finally {
  Remove-Item Env:\FLOCKSYNC_LIVE_UPDATE_TEST
}
pnpm --filter @flocksync/desktop exec electron test\nativeElectronFetchSmoke.cjs
```

The desktop test targets `v0.3.1-beta` and simulates installed versions in an
isolated configuration directory. The scheduler test invokes timer callbacks
without waiting six hours. These checks do not launch the packaged desktop UI
or a WoW client; verify the visible desktop and in-game notices separately.

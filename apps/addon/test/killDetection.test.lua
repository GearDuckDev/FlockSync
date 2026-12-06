local net = assert(loadfile("apps/addon/test/helpers/killObservationNetwork.lua"))()
local localClient = net:client("Member One", "Player-1-P1", 5)
local officer = net:client("Officer Two", "Player-1-P2", 1)
local member = net:client("Member Three", "Player-1-P3", 5)
local item = net:addTarget(localClient, "Enemy Player")
net:addTarget(officer, "Enemy Player")
net:addTarget(member, "Enemy Player")
local private = net:addTarget(localClient, "Private Player", true)
local units = localClient.units
units.target = { name = "Enemy Player", guid = "Enemy-1", enemy = true, player = true }
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 1)
assert(#localClient.ns.KillObservationRows(item, false) == 1)
local labelKey = "legacy label\031label enemy"
localClient.ns.KillStore("personal")[labelKey] = { name = "Label Enemy", realm = "Legacy Label", note = "",
    createdAt = 1, updatedAt = 1, deleted = false }
localClient.ns.KillListChanged()
assert(localClient.ns.KillMatch("Label Enemy", "6932"), "Label targets match the name on any connected-realm server")
assert(not localClient.ns.KillMatch("Enemy Player", "6932"), "Server-id targets stay server-specific")
localClient.ns.KillStore("personal")[labelKey] = nil
localClient.ns.KillListChanged()
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 1, "Repeated unit events obey the exact per-target cooldown")
net:drain()
assert(officer.sounds == 0 and member.sounds == 0, "Remote sightings never trigger nearby alerts")
assert(#officer.ns.KillObservationRows(item, false) == 1)
net.now = 159
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 1, "59 seconds is still inside cooldown")
net.now = 160
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 2, "60-second boundary permits new local alert")
localClient.ns.SetKillSetting("soundEnabled", false)
net.now = 220
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 2, "Sound independent from popup")
localClient.ns.SetKillSetting("popupEnabled", false)
localClient.ns.SetKillSetting("soundEnabled", true)
net.now = 280
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 3, "Popup independent from sound")
localClient.ns.SetKillSetting("enabled", false)
net.now = 340
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 3, "Disabled feature cannot observe or alert")
localClient.ns.SetKillSetting("enabled", true)
units.target = { name = "Private Player", guid = "Private-1", enemy = true, player = true }
localClient:fire("PLAYER_TARGET_CHANGED")
assert(#localClient.ns.KillObservationRows(private, false) == 1)
net:drain()
for _, client in ipairs({ officer, member }) do
    for _, entry in pairs(client.ns.KillObservationStore("shared")) do assert(entry.name ~= "Private Player") end
end
localClient.ns.SetKillSetting("personalEnabled", false)
net.now = net.now + 60
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 4, "Personal-only target ignored when personal disabled")
units.target = { name = "Enemy Player", guid = "Enemy-1", enemy = { secret = true }, player = true }
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 4, "Secret hostility cannot identify an enemy")
units.target.enemy = true
units.target.guid = { secret = true }
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 4, "Secret GUID cannot be used")
units.target = { name = "Enemy Player", guid = "Enemy-1", enemy = false, player = true }
localClient:fire("PLAYER_TARGET_CHANGED")
assert(localClient.sounds == 4, "Friendly testing permits entry creation, never enemy alerts")
local plate = {}
units.nameplate1 = { name = "Enemy Player", guid = "Enemy-1", enemy = true, player = true, plate = plate }
localClient:fire("NAME_PLATE_UNIT_ADDED", "nameplate1")
localClient.ns.SetKillSetting("skullEnabled", true)
local icon
for _, widget in ipairs(localClient.widgets) do if widget.parent == plate then icon = widget end end
assert(icon and icon.shown, "Skull is a local nameplate child")
localClient:fire("NAME_PLATE_UNIT_REMOVED", "nameplate1")
assert(not icon.shown, "Removed plates cannot retain skull")
units.nameplate1.name = "Unlisted Player"
localClient:fire("NAME_PLATE_UNIT_ADDED", "nameplate1")
assert(not icon.shown, "Reused plate cannot mark another player")
units.nameplate1.name = "Enemy Player"
localClient:fire("NAME_PLATE_UNIT_ADDED", "nameplate1")
assert(icon.shown)
units.nameplate1.enemy = false
localClient:fire("UNIT_FACTION", "nameplate1")
assert(not icon.shown, "A unit that becomes friendly loses its skull on the faction event")
units.nameplate1.enemy = true
localClient:fire("UNIT_FACTION", "nameplate1")
assert(icon.shown)
localClient.ns.SetKillSetting("skullEnabled", false)
assert(not icon.shown, "Disabling skull removes it immediately")
localClient.ns.SetKillSetting("skullEnabled", true)
localClient.guild = "Other"
localClient:fire("PLAYER_GUILD_UPDATE")
assert(not icon.shown, "Guild changes clear visible skulls")
print("Local detection, exact cooldown, independent settings, privacy, secrets and skull lifecycle: passed")

local foreign = net:client("Foreign Observer", "Player-6930-A", 5)
foreign.ns.KillStore("personal")["6932\031cross enemy"] = {
    name = "Cross Enemy", realm = "6932", createdAt = 1, updatedAt = 1, note = "",
}
foreign.units.nameplate7 = { name = "Cross Enemy", fullName = "Cross Enemy-OtherRealm",
    guid = "Player-6932-B", enemy = true, player = true, plate = {} }
foreign:fire("UNIT_NAME_UPDATE", "nameplate7")
assert(foreign.sounds == 1, "Late name data detects cross-realm enemies without adding a realm suffix to their name")
local targetButton
for _, widget in ipairs(foreign.widgets) do
    if widget.secure then targetButton = widget end
end
assert(targetButton and targetButton.shown and targetButton.attributes.type == "macro")
assert(targetButton.attributes.macrotext == "/targetexact Cross Enemy-OtherRealm",
    "Click exactly targets the full realm-qualified name")
foreign:fire("PLAYER_REGEN_DISABLED")
assert(not targetButton.shown, "Combat securely hides click targeting rather than leaving an old target active")
net.now = net.now + 60
foreign:fire("UNIT_FLAGS", "nameplate7")
assert(foreign.sounds == 2, "New combat alerts still show and sound without changing protected attributes")
foreign:fire("PLAYER_REGEN_ENABLED")
assert(targetButton.shown, "Leaving combat rearms the currently displayed enemy")
net:drain()
assert(not targetButton.shown and targetButton.attributes.macrotext == nil, "Expired alerts cannot retain an invisible click target")
foreign.units.player.faction = "Alliance"
foreign.units.nameplate7.enemy, foreign.units.nameplate7.faction = false, "Horde"
net.now = net.now + 60
foreign:fire("UNIT_FACTION", "nameplate7")
assert(foreign.sounds == 3, "Opposing faction is detectable when the hostile flag is false")
foreign.units.nameplate7.name, foreign.units.nameplate7.fullName = "Unlisted Enemy", "Unlisted Enemy-OtherRealm"
net.now = net.now + 60
foreign:fire("UNIT_HEALTH", "nameplate7")
assert(foreign.sounds == 3, "Fallback hostility never enables alerts for unlisted enemies")
net:drain()
foreign.units.nameplate7.name, foreign.units.nameplate7.fullName = "Cross Enemy", "Cross Enemy-OtherRealm"
foreign:fire("PLAYER_ENTERING_WORLD")
net:drain()
assert(foreign.sounds == 4, "Entering the world scans already-visible units without waiting for a new nameplate event")
assert(not foreign.frames[1].events.COMBAT_LOG_EVENT_UNFILTERED)
for _, widget in ipairs(foreign.widgets) do assert(not widget.OnUpdate, "Detection must stay event-driven") end
local alreadyVisible = net:client("Visible Observer", "Player-1-C", 5)
alreadyVisible.units.target = { name = "Visible Enemy", guid = "Player-1-D", enemy = true, player = true }
alreadyVisible:fire("PLAYER_TARGET_CHANGED")
assert(alreadyVisible.sounds == 0)
assert(alreadyVisible.ns.SaveKillTarget("Visible Enemy", "1", "", false, true))
net:drain()
assert(alreadyVisible.sounds == 1, "Adding an already-visible target schedules one immediate event-driven rescan")
net:addTarget(alreadyVisible, "Reset Enemy")
assert(alreadyVisible.ns.KillMatch("Reset Enemy", "1"))
alreadyVisible.env.FlockSyncDB.killListGuilds = nil
assert(not alreadyVisible.ns.KillMatch("Reset Enemy", "1"), "A database reset cannot leave cached guild targets active")
print("Cross-realm identity, late data, combat-safe click targeting and existing nameplate discovery: passed")

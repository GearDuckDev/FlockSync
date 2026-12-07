local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, guild, officer, now = {}, "Guild", true, 1000
local player, inRaid = "Player-1-0001", true
local data = {
    { guid = "Player-1-0001", name = "Officer Person-Realm", online = true },
    { guid = "Player-1-0002", name = nil, online = nil },
}
local function entry(unit) return data[tonumber(unit:match("%d+"))] end
function UnitGUID(unit) return unit == "player" and player or entry(unit).guid end
function GetUnitName(unit) return entry(unit).name end
function UnitIsConnected(unit) return entry(unit).online end
function GetNumGroupMembers() return #data end
function IsInRaid() return inRaid end
function GetServerTime() return now end
ns.CurrentGuildName = function() return guild end
ns.IsPlayerOfficer = function() return officer end
ns.IsOwnGuildEvent = function(_, unit) return unit == nil or unit == "player" end
for _, name in ipairs({ "LootRollAdapter", "RaidHistoryStore", "RaidHistoryCapture" }) do
    assert(loadfile("apps/addon/FlockSync/" .. name .. ".lua"))("FlockSync", ns)
end
FlockSyncDB = {}
ui.fire("GROUP_ROSTER_UPDATE")
assert(FlockSyncDB.raidHistoryCapture == nil, "Joining a raid must not start tracking")
assert(not ns.StartManualRaidHistory("  "))
officer = false
assert(not ns.StartManualRaidHistory("Molten Core"), "Only officers can start")
officer = true
data[2].guid = nil
assert(not ns.StartManualRaidHistory("Molten Core"), "Incomplete rosters must not start")
data[2].guid = "Player-1-0002"
local ok, run = ns.StartManualRaidHistory(" Molten Core ")
assert(ok and run.instanceName == "Molten Core" and #run.rosterGuids == 2)
assert(run.rosterGuids[2] == "Player-1-0002", "Disconnected group members count")
assert(not ns.StartManualRaidHistory("Other"), "Only one local run can be active")
data = {
    { guid = "Player-1-0001", name = "Officer Person-Realm", online = true },
    { guid = "Player-1-0003", name = "New Person-Realm", online = true },
}
now = 1001
ui.fire("GROUP_ROSTER_UPDATE")
assert(#run.rosterGuids == 3 and run.rosterGuids[2] == "Player-1-0002",
    "Attendance is the union, not the current group")
data[2].guid = nil
ui.fire("GROUP_ROSTER_UPDATE")
assert(run.status == "PAUSED" and #run.rosterGuids == 3, "Incomplete rosters pause without losing data")
assert(not ns.ResumeRaidHistory())
data[2].guid = "Player-1-0003"
guild = "Other"
assert(not ns.ResumeRaidHistory(), "Another guild cannot resume the run")
guild = "Guild"
player = "Player-1-0004"
assert(not ns.ResumeRaidHistory(), "Another character cannot resume the run")
player = "Player-1-0001"
assert(ns.ResumeRaidHistory())
ui.fire("PLAYER_GUILD_UPDATE", "other")
assert(run.status == "ACTIVE", "Another unit's guild event must be ignored")
officer = false
ui.fire("PLAYER_GUILD_UPDATE", "player")
assert(run.status == "PAUSED" and not ns.ResumeRaidHistory(), "Authorization loss pauses capture")
officer = true
assert(ns.ResumeRaidHistory())
ui.fire("PLAYER_LOGOUT")
assert(run.status == "PAUSED" and FlockSyncDB.raidHistoryCapture.active == run)
ui.fire("PLAYER_LOGIN")
assert(run.status == "PAUSED", "Login must not silently resume")
assert(ns.ResumeRaidHistory())
data[2] = { guid = "Player-1-0005", name = "Last Person-Realm", online = false }
now = 1002
assert(ns.FinishRaidHistory())
assert(#run.rosterGuids == 4 and run.status == "COMPLETED" and run.endedAt == now)
assert(FlockSyncDB.raidHistoryCapture.completed[1] == run and not FlockSyncDB.raidHistoryCapture.active)
now = 1003
local started, resetRun = ns.StartManualRaidHistory("Molten Core")
assert(started and resetRun.id ~= run.id, "Runs need distinct stable local IDs")
FlockSyncDB.databaseResetAt = 1003
now = 1004
ui.fire("GROUP_ROSTER_UPDATE")
assert(resetRun.status == "PAUSED" and not ns.ResumeRaidHistory() and not ns.FinishRaidHistory(),
    "A reset must hold a pre-reset run for review")
assert(FlockSyncDB.raidHistoryCapture.completed[1] == run, "Reset must preserve queued records")
local saved = FlockSyncDB.raidHistoryCapture
FlockSyncDB.raidHistoryCapture = { version = 1, sequence = 0, completed = { [2] = run } }
assert(not ns.StartManualRaidHistory("Molten Core"), "Malformed queues must not be overwritten")
assert(FlockSyncDB.raidHistoryCapture.completed[2] == run)
FlockSyncDB.raidHistoryCapture = saved
FlockSyncDB.databaseResetAt = 0
assert(ns.ResumeRaidHistory())
inRaid = false
ui.fire("GROUP_ROSTER_UPDATE")
assert(resetRun.status == "PAUSED" and #resetRun.rosterGuids == 2, "Leaving the raid pauses tracking")
assert(ns.FinishRaidHistory(), "An officer may finish a paused run after leaving")
local secret = {}
function issecretvalue(value) return value == secret end
now = secret
assert(not ns.StartManualRaidHistory("Molten Core"), "Secret timestamps must fail closed")
now = 2000
inRaid = true
FlockSyncDB = {}
data = {}
data[1] = { guid = player }
for index = 1, 39 do data[index + 1] = { guid = "Player-1-" .. index } end
assert(ns.StartManualRaidHistory("Test"))
local maximum = FlockSyncDB.raidHistoryCapture.active
for batch = 1, 7 do
    data = { { guid = player } }
    for index = 1, math.min(39, 299 - batch * 39) do
        data[index + 1] = { guid = "Player-1-" .. (batch * 39 + index) }
    end
    ui.fire("GROUP_ROSTER_UPDATE")
end
assert(#maximum.rosterGuids == 300 and maximum.status == "ACTIVE")
data = { { guid = player }, { guid = "Player-1-301" } }
ui.fire("GROUP_ROSTER_UPDATE")
assert(maximum.status == "PAUSED" and #maximum.rosterGuids == 300,
    "An oversized union must pause without partially changing the roster")
FlockSyncDB = {}
data = { { guid = player }, { guid = player } }
assert(not ns.StartManualRaidHistory("Test"), "Duplicate live roster GUIDs must fail closed")
data = { { guid = "Player-1-other" } }
assert(not ns.StartManualRaidHistory("Test"), "A missing controller must fail closed")
print("Manual raid history capture regressions passed")

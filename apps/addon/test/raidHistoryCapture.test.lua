local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, guild, officer, now = {}, "Guild", true, 1000
local player, inRaid, inInstance = "Player-1-0001", true, true
local instanceType = "raid"
local data = {
    { guid = "Player-1-0001", name = "Officer Person-Realm", online = true },
    { guid = "Player-1-0002", name = nil, online = nil },
}
local function entry(unit) return data[tonumber(unit:match("%d+"))] end
function UnitGUID(unit)
    if unit == "player" then return player end
    if unit:match("^party") then
        local member = data[tonumber(unit:match("%d+")) + 1]
        return member and member.guid
    end
    return entry(unit).guid
end
function GetUnitName(unit) return entry(unit).name end
function UnitIsConnected(unit) return entry(unit).online end
function GetNumGroupMembers() return #data end
function IsInRaid() return inRaid end
function IsInInstance() return inInstance, instanceType end
function GetInstanceInfo() return "Molten Core" end
function GetServerTime() return now end
ns.CurrentGuildName = function() return guild end
ns.IsPlayerOfficer = function() return officer end
ns.IsOwnGuildEvent = function(_, unit) return unit == nil or unit == "player" end
for _, name in ipairs({ "LootRollAdapter", "RaidHistoryStore", "RaidHistoryCapture",
    "RaidHistoryScheduled", "RaidHistoryLootCapture" }) do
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
assert(ns.RecordRaidHistoryGameLoot({
    itemId = 123, itemLink = "|Hitem:123|h[Test]|h", recipientGuid = "Player-1-0002",
    recipientName = "Member", instanceName = "Molten Core", timestamp = now,
}))
assert(run.loot[1].source == "GAME_LOOT" and run.loot[1].recipientGuid == "Player-1-0002")
assert(ns.RecordRaidHistoryConfirmedAward({
    id = "controller:award:1", itemId = 124, recipientGuid = "Player-1-0002",
    recipientName = "Member", timestamp = now,
}))
assert(run.loot[2].source == "CONFIRMED_AWARD" and run.loot[2].itemLink == "")
assert(not ns.RecordRaidHistoryGameLoot({
    itemId = 123, itemLink = "", recipientGuid = "", recipientName = "Member",
    instanceName = "Other Raid", timestamp = now,
}), "Loot from another instance must not enter this run")
assert(run.status == "PAUSED" and #run.loot == 2, "Instance changes pause without losing captured loot")
assert(ns.ResumeRaidHistory())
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
assert(#run.loot == 2, "Completed runs preserve captured loot")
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
assert(resetRun.status == "ACTIVE" and #resetRun.rosterGuids == 2,
    "Leaving the raid keeps tracking with the party roster")
assert(ns.FinishRaidHistory(), "An officer may finish after leaving the raid")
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

-- Unscheduled tracking works outside raid groups and raid instances.
inRaid, inInstance, instanceType = false, true, "party"
FlockSyncDB = {}
data = { { guid = player }, { guid = "Player-1-0002" } }
local partyOk, partyRun = ns.StartManualRaidHistory("The Deadmines")
assert(partyOk and #partyRun.rosterGuids == 2 and partyRun.rosterGuids[2] == "Player-1-0002",
    "A dungeon party must support unscheduled tracking")
assert(ns.FinishRaidHistory())
inInstance, instanceType = false, nil
FlockSyncDB = {}
data = {}
local soloOk, soloRun = ns.StartManualRaidHistory("Elwynn Forest")
assert(soloOk and #soloRun.rosterGuids == 1 and soloRun.rosterGuids[1] == player,
    "A solo officer can start unscheduled tracking anywhere")
assert(ns.FinishRaidHistory())

now, inRaid, inInstance, instanceType = 3000, true, true, "raid"
player = "Player-1-0001"
data = { { guid = player } }
FlockSyncDB = {}
ns.Snapshot = { origin = "helper" }
local occurrence = {
    raidTeamId = "123e4567-e89b-42d3-a456-426614174000", localDate = "1970-01-01",
    status = "AVAILABLE", scheduledAt = 2900, endsAt = 3100, planUpdatedAt = 2800,
    schedule = {
        name = "Molten Core", instanceName = "Molten Core", scheduledDay = "THU",
        startTime = "00:48", endTime = "01:48", timezone = "UTC",
    },
    benchGuids = {}, snapshotHash = string.rep("a", 64),
}
FlockSyncHelperDB = {
    isAuthorizedOfficer = true, authorizedCollectorGuild = { name = guild },
    serverTimestamp = now, raidOccurrenceSync = { status = "AVAILABLE", occurrences = { occurrence } },
}
ns.GetSnapshotSource = function() return FlockSyncHelperDB end
assert(ns.GetRaidHistoryOccurrences()[1] == occurrence)
local scheduledOk, scheduledRun = ns.StartScheduledRaidHistory(occurrence)
assert(scheduledOk and scheduledRun.kind == "SCHEDULED"
    and scheduledRun.occurrence.snapshotHash == occurrence.snapshotHash,
    tostring(scheduledRun))
assert(not ns.StartScheduledRaidHistory(occurrence), "A second active run is not allowed")
assert(ns.FinishRaidHistory())
assert(not ns.StartScheduledRaidHistory(occurrence), "A completed local occurrence cannot be recaptured")
FlockSyncDB.raidHistoryCapture.completed = {}
FlockSyncHelperDB.serverTimestamp = now - 86401
assert(not ns.StartScheduledRaidHistory(occurrence), "Stale occurrence previews cannot start runs")
FlockSyncHelperDB.serverTimestamp = now
FlockSyncHelperDB.raidOccurrenceSync.occurrences[1].snapshotHash = "invalid"
assert(not ns.StartScheduledRaidHistory(occurrence), "Forged/stale preview snapshots cannot start runs")
print("Manual raid history capture regressions passed")

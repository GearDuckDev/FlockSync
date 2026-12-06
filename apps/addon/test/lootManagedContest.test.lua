local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, guild, officer, inRaid = {}, "Guild", true, true
local roster = {
    { guid = "one", name = "One Person-Realm", online = true },
    { guid = "two", name = "Two Person-Realm", online = true },
    { guid = "three", name = "Three Person-Realm", online = true },
}
local announcements, popup = {}, nil
date, CANCEL = os.date, "Cancel"
RANDOM_ROLL_RESULT = "%s rolls %d (%d-%d)"
function GetServerTime() return 1000 end
function IsInRaid() return inRaid end
function GetNumGroupMembers() return #roster end
local function entry(unit) return roster[tonumber(unit:match("%d+"))] end
function UnitGUID(unit) return unit == "player" and "Controller" or entry(unit).guid end
function GetUnitName(unit) return entry(unit).name end
function UnitIsConnected(unit) return entry(unit).online end
function SendChatMessage(message, channel)
    assert(channel == "RAID" and #message <= 255)
    announcements[#announcements + 1] = message
end
function StaticPopup_Show(name, first, second, data)
    popup = { name = name, first = first, second = second, data = data }
end
ns.CurrentGuildName = function() return guild end
ns.IsOwnGuild = function(value) return type(value) == "table" and value.name == guild end
ns.IsPlayerOfficer = function() return officer end
ns.IsOwnGuildEvent = function(event, unit)
    return event ~= "PLAYER_GUILD_UPDATE" or unit == nil or unit == "player"
end
for _, name in ipairs({ "LootSnapshotValidation", "LootSnapshots", "LootRollRules", "LootAwardStore",
    "LootAwardReview", "LootRollAdapter", "LootContestController", "UIList",
    "UILootContest", "UILootSnapshots" }) do
    assert(loadfile("apps/addon/FlockSync/" .. name .. ".lua"))("FlockSync", ns)
end
local raid = { revision = 2, snapshot = {
    guild = { name = "Guild", realm = "1" },
    session = { id = "raid", name = "Raid", instanceName = "Test", scheduledAt = 800,
        tiers = { { name = "First", picks = 1 }, { name = "Second", picks = 1 } } },
    raidTeam = { id = "team", name = "Team" },
    characters = {
        { guid = "one", name = "One Person", realm = "1" },
        { guid = "two", name = "Two Person", realm = "1" },
        { guid = "three", name = "Three Person", realm = "1" },
    },
    softReserves = {
        { id = "pick1", sessionId = "raid", characterGuid = "one", tierName = "First", itemId = 42, revision = 1 },
        { id = "pick2", sessionId = "raid", characterGuid = "two", tierName = "First", itemId = 42, revision = 1 },
        { id = "pick3", sessionId = "raid", characterGuid = "three", tierName = "Second", itemId = 42, revision = 1 },
    },
    excludedSoftReserveIds = {}, hardReserves = {},
} }
FlockSyncDB = { databaseResetAt = 0 }
FlockSyncHelperDB = { isAuthorizedOfficer = true, authorizedCollectorGuild = { name = "Guild", realm = "1" },
    serverTimestamp = 900, lootSync = { status = "AVAILABLE", raids = { raid } },
    lootAwardSync = { status = "AVAILABLE", awards = {} } }

local selection = ns.BuildLootSnapshotsPanel(UIParent)
selection.Refresh()
ui.click(selection.list.rows[1].select)
StaticPopupDialogs[popup.name].OnAccept(nil, popup.data)
ui.click(selection.manage)
local panel = selection.contests
panel.item:SetText("42")
ui.click(panel.start)
local current, marker = ns.GetLootContest()
assert(current.status == "OPEN" and marker.itemId == 42)
assert(#announcements == 2 and announcements[2]:find("One Person%-Realm"))
assert(not ns.StartLootContest(42), "A second contest is blocked")
ui.click(panel.cancel)
local staleCancellation = popup
ui.fire("CHAT_MSG_SYSTEM", "Three Person rolls 100 (1-100)")
ui.fire("CHAT_MSG_SYSTEM", "One Person rolls 99 (1-200)")
ui.fire("CHAT_MSG_SYSTEM", "One Person rolls 70 (1-100)")
ui.fire("CHAT_MSG_SYSTEM", "One Person rolls 100 (1-100)")
ui.fire("CHAT_MSG_SYSTEM", "Two Person rolls 70 (1-100)")
assert(current.rolls.one == 70 and current.rolls.two == 70 and not current.rolls.three)
StaticPopupDialogs[staleCancellation.name].OnAccept(nil, staleCancellation.data)
assert(FlockSyncDB.lootActiveContest == marker, "A changed contest invalidates cancellation")
ui.click(panel.close)
assert(current.status == "TIE" and announcements[#announcements]:find("Two Person"))
ui.fire("CHAT_MSG_SYSTEM", "Three Person rolls 100 (1-100)")
ui.fire("CHAT_MSG_SYSTEM", "One Person rolls 50 (1-100)")
ui.fire("CHAT_MSG_SYSTEM", "Two Person rolls 40 (1-100)")
ui.click(panel.close)
assert(current.status == "WINNER" and current.winnerGuid == "one")
assert(announcements[#announcements]:find("One Person%-Realm"))
assert(not FlockSyncDB.lootAwardQueues.Guild[1], "Announcement must not record a delivery")
ui.click(panel.confirm)
local confirmation = popup
assert(not FlockSyncDB.lootAwardQueues.Guild[1], "Popup must not record a delivery")
FlockSyncHelperDB.lootAwardSync.status = "UNAVAILABLE"
StaticPopupDialogs[confirmation.name].OnAccept(nil, confirmation.data)
assert(current.status == "WINNER" and FlockSyncDB.lootActiveContest == marker)
FlockSyncHelperDB.lootAwardSync.status = "AVAILABLE"
StaticPopupDialogs[confirmation.name].OnAccept(nil, confirmation.data)
assert(FlockSyncDB.lootAwardQueues.Guild[1].recipientGuid == "one")
assert(not ns.GetLootContest() and not FlockSyncDB.lootActiveContest)
StaticPopupDialogs[confirmation.name].OnAccept(nil, confirmation.data)
assert(#FlockSyncDB.lootAwardQueues.Guild == 1, "Stale confirmation cannot duplicate an award")

assert(ns.StartLootContest(42))
current = ns.GetLootContest()
assert(current.eligible.two and not current.eligible.one, "Confirmed reservation is consumed locally")
ui.click(panel.close)
assert(current.status == "OPEN" and current.tierIndex == 2, "Empty tier advances")
ui.fire("CHAT_MSG_SYSTEM", "Two Person rolls 100 (1-100)")
ui.fire("CHAT_MSG_SYSTEM", "Three Person rolls 75 (1-100)")
ui.click(panel.close)
assert(current.winnerGuid == "three")
ui.click(panel.cancel)
local cancellation = popup
officer = false
StaticPopupDialogs[cancellation.name].OnAccept(nil, cancellation.data)
assert(FlockSyncDB.lootActiveContest, "Lost authorization invalidates cancellation")
officer = true
StaticPopupDialogs[cancellation.name].OnAccept(nil, cancellation.data)
assert(not FlockSyncDB.lootActiveContest and #FlockSyncDB.lootAwardQueues.Guild == 1)

ui.click(panel.back)
ui.click(selection.list.rows[1].select)
StaticPopupDialogs[popup.name].OnAccept(nil, popup.data)
ui.click(selection.manage)
assert(ns.StartLootContest(42))
current = ns.GetLootContest()
inRaid = false
ui.fire("GROUP_ROSTER_UPDATE")
assert(current.status == "BLOCKED" and FlockSyncDB.lootActiveContest)
assert(not ns.ConfirmManagedLootDelivery(current, "two"))
inRaid = true
local interrupted = FlockSyncDB.lootActiveContest
assert(loadfile("apps/addon/FlockSync/LootContestController.lua"))("FlockSync", ns)
assert(not ns.GetLootContest() and not ns.StartLootContest(42),
    "Reload must require review instead of resuming or choosing a winner")
guild = "Other"
local _, _, _, generation = ns.GetLootContest()
assert(not ns.CancelManagedLootContest(interrupted, nil, generation))
guild = "Guild"
assert(ns.CancelManagedLootContest(interrupted, nil, generation))
assert(#FlockSyncDB.lootAwardQueues.Guild == 1)

raid.snapshot.hardReserves = { { id = "hard", sessionId = "raid", itemId = 99,
    recipient = { kind = "GUEST", name = "Two Person" } } }
FlockSyncHelperDB.serverTimestamp = 950
ns.RefreshLootSnapshots()
local updated = ns.RefreshLootSnapshots().raids[1]
local request = assert(ns.LootSelectionConfirmation(updated))
assert(ns.ConfirmLootSelection(request.id, request.source, request.timestamp, request.revision))
assert(ns.StartLootContest(99))
current, marker = ns.GetLootContest()
assert(current.status == "WINNER" and current.winnerGuid == "two")
local _, _, recipient, currentGeneration = ns.GetLootContest()
assert(recipient == "Two Person")
assert(ns.ConfirmManagedLootDelivery(current, "two", currentGeneration))
assert(FlockSyncDB.lootAwardQueues.Guild[2].kind == "HARD", "Hard reserve requires delivery confirmation")
assert(ns.StartLootContest(99))
current, marker = ns.GetLootContest()
assert(current.status == "FALLBACK", "Consumed hard reserve cannot be awarded again")
_, _, _, currentGeneration = ns.GetLootContest()
assert(ns.CancelManagedLootContest(marker, current, currentGeneration))

assert(ns.StartLootContest(42))
current = ns.GetLootContest()
roster[1].guid = nil
ui.fire("CHAT_MSG_SYSTEM", "Two Person rolls 10 (1-100)")
assert(current.status == "BLOCKED", "Unreadable roster must stop the window")
roster[1].guid = "one"
_, marker, _, currentGeneration = ns.GetLootContest()
assert(ns.CancelManagedLootContest(marker, current, currentGeneration))

local originalSend = SendChatMessage
SendChatMessage = function() return false end
assert(not ns.StartLootContest(42))
current, marker, _, currentGeneration = ns.GetLootContest()
assert(current.status == "BLOCKED" and marker, "Failed announcements need explicit review")
SendChatMessage = originalSend
assert(ns.CancelManagedLootContest(marker, current, currentGeneration))

assert(ns.StartLootContest(42))
current = ns.GetLootContest()
FlockSyncHelperDB.serverTimestamp = 975
raid.snapshot.softReserves[2].itemId = 77
ns.HandleManagedLootRoll("Two Person rolls 60 (1-100)")
assert(current.rolls.two == 60, "A new helper payload must not replace the pinned contest")
_, marker, _, currentGeneration = ns.GetLootContest()
assert(ns.CancelManagedLootContest(marker, current, currentGeneration))
local _, confirmed = ns.GetLootSelection()
assert(not confirmed and not ns.StartLootContest(42), "A new snapshot needs fresh confirmation")
print("Managed native rolls, officer confirmation and interruption regressions passed")

local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, now, guild, officer = {}, 2000, "Guild", true
date = os.date
CANCEL = "Cancel"
function GetServerTime() return now end
ns.CurrentGuildName = function() return guild end
ns.IsOwnGuild = function(value) return guild ~= nil and value.name == guild end
ns.IsPlayerOfficer = function() return officer end
ns.IsOwnGuildEvent = function(event, unit)
    return event ~= "PLAYER_GUILD_UPDATE" or unit == nil or unit == "player"
end
local popup
function StaticPopup_Show(name, first, second, data)
    popup = { name = name, first = first, second = second, data = data }
end
for _, name in ipairs({ "LootSnapshotValidation", "LootSnapshots", "UIList", "UILootSnapshots" }) do
    assert(loadfile("apps/addon/FlockSync/" .. name .. ".lua"))("FlockSync", ns)
end
FlockSyncDB = { databaseResetAt = 0 }

local function raid(id, revision, item)
    return { revision = revision, snapshot = {
        guild = { name = "Guild", realm = "1" },
        session = { id = id, name = "Raid " .. id, instanceName = "Test",
            scheduledAt = 1800, tiers = { { name = "First", picks = 1 } } },
        raidTeam = { id = "team", name = "Team" },
        characters = { { guid = "one", name = "One Person", realm = "1" } },
        softReserves = { { id = "pick", sessionId = id, characterGuid = "one",
            tierName = "First", itemId = item } },
        excludedSoftReserveIds = {},
        hardReserves = { { id = "hard", sessionId = id, itemId = 99,
            recipient = { kind = "GUEST", name = "Guest Person" } } },
    } }
end
local function helper(raids, timestamp)
    return { isAuthorizedOfficer = true, authorizedCollectorGuild = { name = "Guild", realm = "1" },
        serverTimestamp = timestamp or 1900, lootSync = { status = "AVAILABLE", raids = raids } }
end
FlockSyncHelperDB = helper({ raid("a", 1, 10), raid("b", 1, 20) })
local panel = ns.BuildLootSnapshotsPanel(UIParent)
panel.Refresh()
assert(#panel.list.items == 2 and panel.status:GetText():find("Last desktop sync (local time):", 1, true))
assert(not ns.BeginLootSnapshotRoll(), "Unconfirmed selection must not start a roll")
ui.click(panel.list.rows[1].select)
assert(popup.first == "Raid a" and popup.second ~= "")
assert(not ns.GetLootSelection(), "Popup alone must not select")
StaticPopupDialogs[popup.name].OnAccept(nil, popup.data)
local chosen, confirmed = ns.GetLootSelection()
assert(chosen.snapshot.session.id == "a" and confirmed)
assert(panel.list.rows[1].select:GetText() == "Selected")

local held = assert(ns.BeginLootSnapshotRoll())
assert(held.snapshot.softReserves[1].itemId == 10)
FlockSyncHelperDB = helper({ raid("a", 2, 11), raid("b", 1, 20) }, 1950)
panel.Refresh()
local updated, newConfirmed, active = ns.GetLootSelection()
assert(updated.revision == 2 and not newConfirmed and active)
assert(not panel.list.rows[1].select:IsEnabled(), "Cannot change selection during a roll")
assert(ns.GetLootSnapshotRoll().revision == 1 and held.snapshot.softReserves[1].itemId == 10)
assert(not ns.BeginLootSnapshotRoll(), "Only one snapshot can be pinned")
ns.EndLootSnapshotRoll()
assert(not ns.BeginLootSnapshotRoll(), "New revision requires confirmation")
panel.Refresh()
ui.click(panel.list.rows[1].select)
local outdated = popup
FlockSyncHelperDB = helper({ raid("a", 3, 12) }, 1960)
assert(not ns.ConfirmLootSelection(outdated.data.id, outdated.data.source,
    outdated.data.timestamp, outdated.data.revision), "Old popup must not authorize newer data")
panel.Refresh()
ui.click(panel.list.rows[1].select)
StaticPopupDialogs[popup.name].OnAccept(nil, popup.data)
assert(ns.GetLootSnapshotRoll() == nil)
assert(ns.BeginLootSnapshotRoll().revision == 3)
FlockSyncHelperDB = helper({}, 1970)
assert(ns.RefreshLootSnapshots().message:find("lock a linked draft", 1, true),
    "An empty loot list must explain the lock and sync prerequisite")
assert(ns.GetLootSnapshotRoll().revision == 3, "Removed raid stays pinned until roll ends")
ns.EndLootSnapshotRoll()
assert(not ns.GetLootSelection(), "Removed raid cannot remain selected")

FlockSyncHelperDB = helper({ raid("a", 1, 10) })
panel.Refresh()
ui.click(panel.list.rows[1].select)
StaticPopupDialogs[popup.name].OnAccept(nil, popup.data)
assert(ns.BeginLootSnapshotRoll())
guild = "Other"
assert(not ns.GetLootSnapshotRoll(), "Guild change revokes access to pinned snapshot")
assert(#ns.RefreshLootSnapshots().raids == 0)
guild = "Guild"
panel.Refresh()
ui.click(panel.list.rows[1].select)
StaticPopupDialogs[popup.name].OnAccept(nil, popup.data)
assert(ns.BeginLootSnapshotRoll())
FlockSyncDB.databaseResetAt = 1950
assert(not ns.GetLootSnapshotRoll(), "Database reset revokes a pre-reset pinned snapshot")
FlockSyncDB.databaseResetAt = 0
officer = false
assert(#ns.RefreshLootSnapshots().raids == 0, "Non-officers cannot access loot")
officer = true
FlockSyncHelperDB.lootSync = nil
assert(ns.RefreshLootSnapshots().message:find("did not provide", 1, true))
FlockSyncHelperDB.lootSync = { status = "UNAVAILABLE", reason = "SNAPSHOT_GUILD_UNKNOWN" }
assert(ns.RefreshLootSnapshots().message:find("reopen and relock", 1, true))
FlockSyncHelperDB = helper({ raid("a", 1, 10) })
FlockSyncHelperDB.lootSync.raids[1].snapshot.softReserves[1].sessionId = "wrong"
assert(ns.RefreshLootSnapshots().message:find("Invalid", 1, true))
FlockSyncHelperDB = helper({ raid("a", 1, 10), raid("a", 2, 11) })
assert(ns.RefreshLootSnapshots().message:find("Invalid", 1, true), "Duplicate raid IDs rejected")
FlockSyncHelperDB = helper({ raid("a", 1, 10) })
FlockSyncHelperDB.lootSync.raids[1].snapshot.softReserves = {
    [1] = { id = "pick", sessionId = "a", characterGuid = "one", tierName = "First", itemId = 10 },
    [3] = { id = "pick2", sessionId = "a", characterGuid = "one", tierName = "First", itemId = 11 },
    [5] = { id = "pick3", sessionId = "a", characterGuid = "one", tierName = "First", itemId = 12 },
}
assert(ns.RefreshLootSnapshots().message:find("Invalid", 1, true), "Sparse arrays rejected")
FlockSyncHelperDB = helper({ raid("a", 1, 10) }, now + 301)
assert(ns.RefreshLootSnapshots().message:find("invalid", 1, true), "Future sync time rejected")
FlockSyncHelperDB = helper({ raid("a", 1, 10) }, 1900)
FlockSyncDB.databaseResetAt = 1950
assert(ns.RefreshLootSnapshots().message:find("invalid", 1, true), "Pre-reset snapshot rejected")

ns.OnConfigChanged = function() end
ns.OnKillListChanged = function() end
ns.KillListEnabled = function() return true end
ns.IsEnabled = function() return true end
ns.IsOnboarded = function() return true end
ns.BuildSchedulePanel = function(container) return container end
assert(loadfile("apps/addon/FlockSync/UITabs.lua"))("FlockSync", ns)
assert(loadfile("apps/addon/FlockSync/UI.lua"))("FlockSync", ns)
assert(loadfile("apps/addon/FlockSync/Slash.lua"))("FlockSync", ns)
FlockSyncDB.databaseResetAt = 0
FlockSyncHelperDB = helper({ raid("a", 1, 10) })
ns.HandleSlashCommand("loot")
local window = ui.find(function(w) return w.globalName == "FlockSyncFeaturesFrame" end)
assert(window.tabs.selected == "loot" and window.tabs.IsBuilt("loot"), "/fs loot opens the panel")
assert(window.tabs.Find("loot").button.point[3] == -54, "Loot tab fits the second tab row")
print("Loot snapshot selection, confirmation and pinned-roll regressions passed")

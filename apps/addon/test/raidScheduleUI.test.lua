local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, officer, active = {}, true, nil

function UnitGUID() return "Player-1" end
function GetServerTime() return 1000 end
function IsInRaid() return true end
function IsInInstance() return true, "raid" end
function GetInstanceInfo() return "Test instance" end
C_DateAndTime = { GetCurrentCalendarTime = function() return { weekday = 1 } end }
ns.IsPlayerOfficer = function() return officer end
ns.GetRaidHistoryCaptureState = function() return active, {} end
ns.GetRaidHistoryOccurrences = function()
    return { { status = "AVAILABLE", raidTeamId = "raid", localDate = "2026-01-01",
        scheduledAt = 1000, endsAt = 2000 } }
end
ns.VisibleScheduleRaids = function() return {} end
ns.DescribeSnapshot = function() return "No guild snapshot yet." end
ns.HasSnapshot = function() return true end
ns.OnSnapshotChanged = function() end
ns.RequestGuildRoster = function() end
ns.IsOwnGuildEvent = function() return true end

assert(loadfile("apps/addon/FlockSync/UIList.lua"))("FlockSync", ns)
local addText = ns.AddPanelText
local texts = {}
ns.AddPanelText = function(parent, template, width)
    assert(template ~= "GameHighlightSmall", "Raid controls must use a valid font template")
    local text = addText(parent, template, width)
    texts[#texts + 1] = text
    return text
end
local listOptions
local createList = ns.CreateScrollList
ns.CreateScrollList = function(parent, options)
    if options.rowHeight == 64 then listOptions = options end
    return createList(parent, options)
end
for _, file in ipairs({ "UITabs", "UIRaidHistory", "UIRaidDetails", "UIRaids" }) do
    assert(loadfile("apps/addon/FlockSync/" .. file .. ".lua"))("FlockSync", ns)
end

local owner = CreateFrame("Frame", nil, UIParent)
local tabs = ns.CreateTabHost(owner, -78)
tabs.Add("schedule", "Schedule", 0, 0, 100, ns.BuildSchedulePanel)
tabs.Add("crafters", "Crafters", 0, 0, 100, function(parent)
    local panel = CreateFrame("Frame", nil, parent)
    local header = ns.AddPanelText(panel, "GameFontNormal")
    header:SetText("Search item, enchant, or crafter")
    return panel
end)
assert(tabs.Select("schedule") == "schedule")
local schedule = tabs.Find("schedule").panel
assert(schedule and schedule.list and schedule.empty, "Schedule panel must finish building")
assert(schedule.status.point[3] == -24 and schedule.status:GetHeight() == 26)
assert(schedule.empty.point[3] == -118 and listOptions.top == -114 and listOptions.rowCount == 4)
local history = ui.find(function(widget)
    return widget:GetText():find("No raid tracked", 1, true) ~= nil
end)
assert(history.point[3] == -54 and history:GetHeight() == 28)
local start = ui.find(function(widget) return widget:GetText() == "Start unscheduled" end)
assert(start.point[3] == -86 and start:IsShown(), "Tracking buttons need a separate row")
function IsInRaid() return false end
function IsInInstance() return false, nil end
schedule.Refresh()
assert(start:IsShown(), "The unscheduled button must stay visible outside raid groups and instances")
local row = listOptions.createRow(schedule.list)
listOptions.bindRow(row, { id = "raid", name = "Long raid name", instanceName = "Test",
    assignments = {}, scheduledDay = "SUN", startTime = "20:00" })
assert(row.track:IsShown() and row.title:GetWidth() == 230,
    "Tracking button must not overlap the raid title")
officer = false
listOptions.bindRow(row, { id = "raid", name = "Raid", assignments = {} })
assert(not row.track:IsShown() and row.title:GetWidth() == 370)
schedule.Refresh()
assert(not start:IsShown() and history:GetText():find("authorized guild officer", 1, true))
assert(tabs.Select("crafters") == "crafters")
assert(not schedule:IsVisible() and tabs.Find("crafters").panel:IsVisible(),
    "Switching tabs must hide the schedule and its text")
assert(tabs.Select("schedule") == "schedule" and schedule:IsVisible())
local assignments = {
    { characterGuid = "bench", characterName = "Aaron Bench", assignedRole = "DPS", isBench = true },
    { characterGuid = "z", characterName = "Zara Person", assignedRole = "HEALER", groupIndex = 1, slotIndex = 2 },
    { characterGuid = "a", characterName = "Alice Person", assignedRole = "TANK", groupIndex = 1, slotIndex = 1 },
}
for index = 2, 40 do
    assignments[#assignments + 1] = { characterGuid = "p" .. index, characterName = "Player " .. index,
        assignedRole = "DPS", groupIndex = index, slotIndex = 1 }
end
local raid = { id = "details", name = "Roster raid", instanceName = "Test instance",
    scheduledDay = "TUE", startTime = "20:00", assignments = assignments }
ns.VisibleScheduleRaids = function() return { raid } end
schedule.Refresh()
ui.click(schedule.list.rows[1])
assert(schedule.details:IsVisible() and not schedule.list:IsVisible(), "Click must open raid details")
assert(schedule.details.title:GetText() == "Roster raid - Test instance")
assert(schedule.details.when:GetText():find("plan time", 1, true))
assert(schedule.details.summary:GetText() == "41 assigned | 1 bench")
assert(#schedule.details.list.items == #assignments and #schedule.details.list.rows == 7,
    "Large rosters must retain every assignment in a scrollable list")
assert(schedule.details.list.items[1].characterName == "Alice Person")
assert(schedule.details.list.items[#assignments].isBench and assignments[1].isBench,
    "Bench sorts last without mutating snapshot order")
assert(schedule.details.list.rows[1].assignment:GetText():find("TANK", 1, true))
schedule.details.list.scripts.OnMouseWheel(schedule.details.list, -100)
assert(schedule.details.list.rows[7].name:GetText() == "Aaron Bench", "Bench must be reachable by scrolling")
ui.click(schedule.details.back)
assert(not schedule.details:IsVisible() and schedule.list:IsVisible(), "Back must restore schedule")
ui.click(schedule.list.rows[1])
ns.VisibleScheduleRaids = function() return {} end
schedule.Refresh()
assert(not schedule.details:IsVisible() and schedule.list:IsVisible(), "Removed raids must close stale details")
local replacement = { id = "replacement", name = "Replacement", instanceName = "Other", assignments = {} }
ns.VisibleScheduleRaids = function() return { replacement } end
schedule.Refresh()
ui.click(schedule.list.rows[1])
assert(schedule.details.title:GetText() == "Replacement - Other", "Recycled rows must open their current raid")
assert(schedule.details.summary:GetText() == "0 assigned | 0 bench")

ns.RefreshLootSnapshots = function()
    return { raids = {}, message = "No locked loot raids. Lock a linked draft, then log out, desktop sync, and log in." }
end
ns.GetLootSelection = function() return nil, false, nil end
assert(loadfile("apps/addon/FlockSync/UILootSnapshots.lua"))("FlockSync", ns)
local loot = ns.BuildLootSnapshotsPanel(host)
loot.Refresh()
assert(loot.status:GetHeight() == 76 and loot.selection.point[3] == -86)
assert(loot.list.point[1] == "BOTTOMRIGHT" and #loot.list.rows == 4)
assert(loot.status:GetText():find("Lock a linked draft", 1, true))
assert(loot.selection:GetText() == "No raid selected.")
print("Raid schedule fonts, spacing, tracking controls and tab switching passed")

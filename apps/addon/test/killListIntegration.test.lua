local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, guild, enemy, secret, player = {}, "Guild", true, nil, true
function UnitGUID() return "Player-1-0001" end
function UnitName() return "Enemy Name", nil end
function GetUnitName(unit) return unit == "player" and "Creator Name-Realm" or "Enemy Name-Realm" end
function GetNormalizedRealmName() return "Realm" end
function GetRealmName() return "Realm" end
function UnitIsPlayer() return player end
function UnitIsEnemy() return enemy end
function issecretvalue(value) return secret ~= nil and value == secret end
function GetGuildInfo() return guild, "Member", 5 end
function GetServerTime() return 100 end
ns.CurrentGuildName = function() return guild end
ns.LoadSnapshot = function() end
ns.KillGuildMember = function() return guild and { guid = "Player-1-0001", officer = false } or nil end
ns.KillLiveOfficer = function() return false end
local sharedSends = 0
ns.SendKillEntry = function() sharedSends = sharedSends + 1; return true end
ns.BuildSchedulePanel = function(container) return container end
local menus = {}
Menu = { ModifyMenu = function(tag, callback)
    menus[tag] = callback
end }
for _, name in ipairs({ "Config", "Ruleset", "RealmMigration", "Core", "KillListText", "KillListAuthority", "KillList", "KillListActions", "KillObservations", "KillPersonal", "UIList",
    "UITabs", "UISettings", "UIKillEditor", "UIKillList", "UIKillHistory", "UIOptions", "UI", "Slash", "KillListEntryPoints" }) do
    assert(loadfile("apps/addon/FlockSync/" .. name .. ".lua"))("FlockSync", ns)
end
ns.KillGuildMember = function()
    return guild and { guid = "Player-1-0001", officer = false } or nil
end
ui.fire("ADDON_LOADED", "FlockSync")
FlockSyncDB.config.hasCompletedOnboarding = true
assert(ns.KillListAllowFriendlyTesting == false, "Distributed addon must default to release mode")
ui.fire("PLAYER_LOGIN")
local menu = menus.MENU_UNIT_ENEMY_PLAYER
ns.HandleSlashCommand("killoptions")
local options = ui.find(function(w) return w.globalName == "FlockSyncOptionsFrame" end)
assert(options.tabs.selected == "killlist", "Disabled feature must still have accessible options")
ns.SetKillSetting("enabled", true)
ns.HandleSlashCommand("KiLl aDd enemy mixed case")
local dialog = ui.find(function(w) return w.note ~= nil and w.shared ~= nil end)
local registeredForEscape = 0
for _, name in ipairs(UISpecialFrames) do
    if name == dialog.globalName then registeredForEscape = registeredForEscape + 1 end
end
assert(registeredForEscape == 1, "Editor registers once for WoW Escape-close handling")
assert(dialog.name:GetText() == "Enemy Mixed Case")
assert(dialog.realm == nil and dialog.targetRealm == "1", "Realm is automatic, not editable")
assert(dialog.note:GetHeight() >= 96, "Empty reason box has a usable click area")
local outline = ui.find(function(w) return w.parent == dialog and w.backdrop ~= nil end)
assert(outline.backdrop.edgeFile, "Reason box has a visible border")
dialog.note.parent.scripts.OnMouseDown()
assert(dialog.note.focused, "Clicking the empty reason area focuses the editor")
assert(not dialog.ok:IsEnabled())
dialog.shared:SetChecked(true); dialog.personal:SetChecked(true); ui.click(dialog.shared)
assert(dialog.ok:IsEnabled())
ui.click(dialog.ok)
assert(#ns.KillEntries() == 2)
assert(sharedSends == 1, "OK sends Guild Shared target once without a Publish click")
assert(dialog.shared.text:GetText() == "Guild Shared (sends on save)")
assert(ns.KillEntries()[1].entry.name == "Enemy Mixed Case")
assert(ns.KillEntries()[1].entry.realm == "1", "Keep realm isolation internally")
assert(ns.ValidateKillTarget("first last", "1", "").name == "First Last",
    "Save validation applies the same capitalization for future sync")
assert(ns.FormatKillName("first McLast") == "First McLast", "Preserve existing internal capitalization")
ns.HandleSlashCommand("kill")
local window = ui.find(function(w) return w.globalName == "FlockSyncFeaturesFrame" end)
assert(window.tabs.selected == "killlist")
assert(window.tabs.Find("killlist").button.point[3] == -54, "Kill tab must wrap")
local row
for _, widget in ipairs(ui.widgets) do
    if widget.item and widget.item.destination == "shared" then row = widget; break end
end
assert(row and row.edit:IsEnabled() and row.remove:IsEnabled())
assert(not row.publish:IsShown(), "New automatically shared entry has no Publish button")
ns.OpenKillEditor(row.item)
assert(dialog.shared.enabled and dialog.personal.enabled, "Existing entries can change lists in the Edit window")
assert(dialog.shared:GetChecked() and dialog.personal:GetChecked(), "Edit shows every list the target is on")
dialog:Hide()
assert(row.name:GetText() == "Enemy Mixed Case", "List shows the full name without a realm suffix")
assert(ns.SaveKillTarget("zara Quinn", "1", "", false, true))
assert(ns.SaveKillTarget("aaron Bell", "2", "", false, true), "Other-realm entry checks name-first sorting")
local names = {}
for _, item in ipairs(ns.KillEntries()) do names[#names + 1] = item.entry.name end
assert(table.concat(names, ",") == "Aaron Bell,Enemy Mixed Case,Enemy Mixed Case,Zara Quinn",
    "Kill list sorts alphabetically by first name")
local killPanel = ui.find(function(w) return w.search ~= nil and w.list ~= nil and w.list.rows[1].history ~= nil end)
killPanel.search:SetText("  QUINN ")
assert(#killPanel.list.items == 1 and killPanel.list.items[1].entry.name == "Zara Quinn",
    "Search filters by any part of the name, ignoring case and spaces")
killPanel.search:SetText("nobody")
assert(#killPanel.list.items == 0)
killPanel.search:SetText("")
assert(#killPanel.list.items == 4, "Clearing search shows every entry again")
for _, key in ipairs({ "1\031zara quinn", "2\031aaron bell" }) do ns.KillStore("personal")[key] = nil end
ns.KillListChanged()
ui.click(row.history)
local history = ui.find(function(w) return w.footer ~= nil and w.list ~= nil end)
assert(history:IsShown() and history.footer:GetText():find("No verified battles"))
history.scripts.OnKeyDown(history, "ESCAPE")
assert(not history:IsShown(), "History window supports Escape without a global frame")
ui.click(row.history)
ns.SetKillSetting("historyEnabled", false)
assert(not history:IsShown(), "Hiding history immediately closes open window")
ns.SetKillSetting("historyEnabled", true)
local action
local root = { CreateButton = function(_, _, callback) action = callback end }
menu(nil, root, { unit = "target" })
assert(action); action()
assert(dialog.name:GetText() == "Enemy Name")
guild = "Other"
ui.fire("PLAYER_GUILD_UPDATE")
assert(not dialog:IsShown(), "Guild changes close stale editor")
guild = "Guild"
ui.fire("GUILD_ROSTER_UPDATE")
enemy, action = false, nil
ns.KillListAllowFriendlyTesting = true
menus.MENU_UNIT_PLAYER(nil, root, { unit = "target" })
assert(action and ns.KillUnitTarget("target"), "Test mode accepts friendly players")
ns.HandleSlashCommand("kill add")
assert(dialog.name:GetText() == "Enemy Name", "Target-based slash action supports friendly testing")
player = false
assert(not ns.KillUnitTarget("target"), "Test mode must still reject NPCs")
player = true
ns.KillListAllowFriendlyTesting = false
action = nil
menus.MENU_UNIT_PLAYER(nil, root, { unit = "target" }); assert(not action)
menu(nil, root, { unit = "target" }); assert(not action)
assert(not ns.KillUnitTarget("target"), "Release mode rejects friendly players")
enemy = true
menu(nil, root, { unit = "target" }); assert(action, "Release mode preserves enemy action")
enemy = {}; secret = enemy
assert(not ns.KillUnitTarget("target"), "Unreadable API values cannot identify targets")
enemy, secret = true, nil
ns.SetKillSetting("enabled", false)
assert(window.tabs.Find("killlist").hidden and window.tabs.selected == "schedule")
assert(#ns.KillEntries() == 0)
ns.SetKillSetting("enabled", true)
assert(#ns.KillEntries() == 2, "Master disable preserves entries")
ns.OpenKillEditor()
local registrations = 0
for _, name in ipairs(UISpecialFrames) do
    if name == dialog.globalName then registrations = registrations + 1 end
end
assert(registrations == 1, "Reopening must not duplicate Escape registration")
dialog.note.scripts.OnEscapePressed()
assert(not dialog:IsShown(), "Escape while editing a reason closes the editor")
GetRealmName = function() return "" end
GetNormalizedRealmName = function() return "" end
assert(ns.KillUnitTarget("target").realm == "1", "Blank client realm still scopes targets by GUID server id")
ns.HandleSlashCommand("realm Manual Realm")
assert(FlockSyncDB.config.realmIdentity == nil, "Manual realm identity command is retired")
print("Kill-list integration: tab wrapping, slash case, portrait guard, permissions and guild changes passed")

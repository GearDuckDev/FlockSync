local addonName, ns = ...
ns.KillListAllowFriendlyTesting = false

local function readable(value)
    if issecretvalue and issecretvalue(value) then return nil end
    return value
end
function ns.KillEnemyPlayer(unit)
    if readable(UnitIsPlayer(unit)) ~= true then return false end
    if readable(UnitIsEnemy("player", unit)) == true then return true end
    if UnitCanAttack and readable(UnitCanAttack("player", unit)) == true then return true end
    if UnitFactionGroup then
        local own, other = readable(UnitFactionGroup("player")), readable(UnitFactionGroup(unit))
        return type(own) == "string" and type(other) == "string"
            and own ~= "Neutral" and other ~= "Neutral" and own ~= other
    end
    return false
end
function ns.KillUnitTarget(unit)
    if type(unit) ~= "string" or not readable(UnitIsPlayer(unit)) then return nil end
    if not ns.KillEnemyPlayer(unit) and not ns.KillListAllowFriendlyTesting then return nil end
    local name, realm = UnitName(unit)
    name, realm = readable(name), readable(realm)
    local full = readable(GetUnitName and GetUnitName(unit, true))
    -- Forever's UnitName omits the surname; GetUnitName returns "First Last[-Realm]".
    if type(full) == "string" and full ~= "" then name = full end
    if type(name) ~= "string" or name == "" then return nil end
    name = name:match("^([^%-]+)") or name
    local server = ns.GuidServerId(readable(UnitGUID and UnitGUID(unit)))
    if not server and (type(realm) ~= "string" or realm == "") then server = ns.GetPlayerRealm() end
    if not server then return nil end
    return { name = name, realm = server, targetName = type(full) == "string" and full ~= "" and full or name }
end
function ns.KillSlash(message)
    local command, name = (message or ""):match("^%s*(%S*)%s*(.-)%s*$")
    if string.lower(command) == "add" then
        ns.OpenKillEditor(nil, false, name ~= "" and { name = ns.FormatKillName(name), realm = ns.GetPlayerRealm() }
            or ns.KillUnitTarget("target"))
    elseif command == "" then ns.OpenFeatures("killlist")
    elseif string.lower(command) == "sync" then ns.RequestKillSync()
    else print("FlockSync: Use /fs kill, /fs kill add [player name], /fs kill sync, or /fs killoptions.") end
end
local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:RegisterEvent("PLAYER_GUILD_UPDATE")
frame:RegisterEvent("GUILD_ROSTER_UPDATE")
frame:SetScript("OnEvent", function(_, event, unit)
    if not ns.IsOwnGuildEvent(event, unit) then return end
    if event ~= "PLAYER_LOGIN" then ns.KillListChanged(); return end
    if not Menu or not Menu.ModifyMenu then
        print("FlockSync: Portrait menu unavailable; use /fs kill add.")
        return
    end
    local function addAction(_, root, context)
        if not ns.IsOnboarded() or not ns.KillListEnabled() then return end
        local target = ns.KillUnitTarget(context and context.unit)
        local label = ns.KillListAllowFriendlyTesting and "FlockSync: Add kill-list target (TEST)"
            or "FlockSync: Add kill-list target"
        if target then root:CreateButton(label,
            function() ns.OpenKillEditor(nil, false, target) end) end
    end
    Menu.ModifyMenu("MENU_UNIT_ENEMY_PLAYER", addAction)
    for _, tag in ipairs({ "PLAYER", "PARTY", "RAID_PLAYER", "TARGET", "FOCUS" }) do
        Menu.ModifyMenu("MENU_UNIT_" .. tag, function(...)
            if ns.KillListAllowFriendlyTesting then addAction(...) end
        end)
    end
    if ns.KillListAllowFriendlyTesting then
        print("FlockSync: Kill List TEST mode allows friendly players. Remove test entries before release.")
    end
end)

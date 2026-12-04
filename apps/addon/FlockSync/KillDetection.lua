local addonName, ns = ...

local observed, lastSighting = {}, {}
local matches, labels, matchState, matchGuild, matchShared, matchPersonal, personalEnabled
local scanPending = false
function ns.KillReadable(value)
    if issecretvalue and issecretvalue(value) then return nil end
    return value
end
function ns.KillObservedGuid(guid)
    guid = ns.KillReadable(guid)
    if type(guid) ~= "string" then return nil end
    local entry = observed[guid]
    return entry and GetServerTime() - entry.at <= 300 and entry or nil
end
-- A target whose realm is a label (pre-1.2 or website entry on a connected
-- realm) is not tied to one server id, so it matches the name on any server.
local function targetMatches(entry, name, realm)
    return entry.name:lower() == name:lower()
        and (entry.realm == realm or not ns.IsServerRealm(entry.realm))
end
function ns.KillMatch(name, realm)
    local state, guild = ns.GetKillState(), ns.KillGuildKey()
    if not state or not state.enabled then return nil end
    local shared = ns.KillStore("shared")
    if not matches or state ~= matchState or guild ~= matchGuild or shared ~= matchShared
        or state.entries ~= matchPersonal or state.personalEnabled ~= personalEnabled then
        matches, labels, matchState, matchGuild = {}, {}, state, guild
        matchShared, matchPersonal, personalEnabled = shared, state.entries, state.personalEnabled
        for _, item in ipairs(ns.KillEntries()) do
            matches[item.key] = matches[item.key] or item
            local label = item.entry.name:lower()
            if not ns.IsServerRealm(item.entry.realm) then labels[label] = labels[label] or item end
        end
    end
    return matches[realm:lower() .. "\031" .. name:lower()] or labels[name:lower()]
end
function ns.KillZone()
    local zone = ns.KillReadable(GetRealZoneText and GetRealZoneText())
    return type(zone) == "string" and zone ~= "" and zone or "Unknown zone"
end
function ns.RecordKillObservation(kind, target, participants, timestamp)
    if not ns.IsOnboarded() or not ns.KillListEnabled() then return end
    local now, reporterGuid = timestamp or GetServerTime(), ns.KillReadable(UnitGUID("player"))
    local reporter = ns.GetPlayerFullName()
    if type(reporterGuid) ~= "string" or type(reporter) ~= "string" then return end
    for _, item in ipairs(ns.KillEntries()) do
        if targetMatches(item.entry, target.name, target.realm)
            and (item.destination ~= "shared" or item.entry.sharedLive) then
            local entry = {
                kind = kind, name = item.entry.name, realm = item.entry.realm, targetGuid = target.guid,
                targetCreatedAt = item.entry.createdAt, timestamp = now, zone = ns.KillZone(),
                reporterGuid = reporterGuid, reporter = reporter,
            }
            if participants then
                entry.actorGuid, entry.actor = participants.actorGuid, participants.actor
                entry.victimGuid, entry.victim = participants.victimGuid, participants.victim
            end
            entry.id = kind == "SIGHTING" and ("S:" .. target.guid)
                or (kind .. ":" .. now .. ":" .. reporterGuid .. ":" .. target.guid)
            if item.destination == "personal" then ns.MergeKillObservation(entry, "personal")
            elseif not ns.GetKillState().reportEnabled then ns.MergeKillObservation(entry, "local")
            elseif ns.MergeKillObservation(entry, "shared") then
                local ok, message = ns.SendKillMessage("OBS", entry)
                if not ok then print("FlockSync: Observation saved locally; delivery failed: " .. message) end
            end
        end
    end
end

function ns.ObserveKillUnit(unit)
    if not ns.IsOnboarded() or not ns.KillListEnabled() then return end
    if ns.UpdateKillSkull then ns.UpdateKillSkull(unit, true) end
    if not ns.KillEnemyPlayer(unit) then return end
    local target = ns.KillUnitTarget(unit)
    local guid = ns.KillReadable(UnitGUID(unit))
    if not target or type(guid) ~= "string" or guid == "" then return end
    target.guid, target.at = guid, GetServerTime()
    for key, entry in pairs(observed) do
        if target.at - entry.at > 300 then observed[key] = nil end
    end
    for key, stamp in pairs(lastSighting) do
        if target.at - stamp > 300 then lastSighting[key] = nil end
    end
    local count = 0
    for _ in pairs(observed) do count = count + 1 end
    if count >= 256 and not observed[guid] then return end
    observed[guid] = target
    if ns.TrackKillEncounter then ns.TrackKillEncounter(unit, target) end
    local item = ns.KillMatch(target.name, target.realm)
    if not item then return end
    if UnitIsDeadOrGhost and ns.KillReadable(UnitIsDeadOrGhost(unit)) == true then return end
    if not lastSighting[guid] or target.at - lastSighting[guid] >= 60 then
        lastSighting[guid] = target.at
        ns.RecordKillObservation("SIGHTING", target)
    end
    if ns.ShowKillAlert then ns.ShowKillAlert(target) end
end

function ns.ScanKillUnits()
    for _, unit in ipairs({ "target", "focus", "mouseover", "targettarget" }) do ns.ObserveKillUnit(unit) end
    for index = 1, 40 do ns.ObserveKillUnit("nameplate" .. index) end
    local raid = IsInRaid and IsInRaid()
    local count = GetNumGroupMembers and GetNumGroupMembers() or 0
    for index = 1, count do ns.ObserveKillUnit((raid and "raid" or "party") .. index .. "target") end
end

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_TARGET_CHANGED", "UPDATE_MOUSEOVER_UNIT", "PLAYER_FOCUS_CHANGED",
    "NAME_PLATE_UNIT_ADDED", "NAME_PLATE_UNIT_REMOVED", "PLAYER_ENTERING_WORLD", "PLAYER_GUILD_UPDATE",
    "UNIT_NAME_UPDATE", "UNIT_FACTION", "UNIT_FLAGS", "UNIT_HEALTH", "UNIT_TARGET", "GROUP_ROSTER_UPDATE",
    "PLAYER_REGEN_DISABLED" }) do
    frame:RegisterEvent(event)
end
frame:SetScript("OnEvent", function(_, event, unit)
    if not ns.IsOwnGuildEvent(event, unit) then return end
    if event == "PLAYER_GUILD_UPDATE" or event == "PLAYER_ENTERING_WORLD" then
        observed, lastSighting = {}, {}
        if ns.ResetKillAlerts then ns.ResetKillAlerts() end
        if ns.ResetKillEncounters then ns.ResetKillEncounters() end
        C_Timer.After(0, ns.ScanKillUnits)
        return
    end
    if event == "NAME_PLATE_UNIT_REMOVED" then
        ns.ObserveKillUnit(unit)
        if ns.UpdateKillSkull then ns.UpdateKillSkull(unit, false) end
        return
    end
    if event == "GROUP_ROSTER_UPDATE" or event == "PLAYER_REGEN_DISABLED" then ns.ScanKillUnits(); return end
    local token = event == "PLAYER_TARGET_CHANGED" and "target"
        or event == "UPDATE_MOUSEOVER_UNIT" and "mouseover"
        or event == "PLAYER_FOCUS_CHANGED" and "focus" or unit
    if type(token) == "string" then ns.ObserveKillUnit(token) end
    if event == "UNIT_TARGET" and type(unit) == "string" then ns.ObserveKillUnit(unit .. "target") end
end)
ns.OnKillListChanged(function()
    matches = nil
    if ns.RefreshKillSkulls then ns.RefreshKillSkulls() end
    if scanPending then return end
    scanPending = true
    C_Timer.After(0, function()
        scanPending = false
        ns.ScanKillUnits()
    end)
end)

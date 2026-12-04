local addonName, ns = ...

local encounters, generation = {}, 0
function ns.ResetKillEncounters()
    encounters, generation = {}, generation + 1
end
function ns.KillDeathCandidates()
    local result, now = {}, GetServerTime()
    for _, entry in pairs(encounters) do
        if entry.engagedAt and now - entry.engagedAt <= 20 then result[#result + 1] = entry.target end
    end
    table.sort(result, function(a, b)
        local left, right = encounters[a.guid].engagedAt, encounters[b.guid].engagedAt
        return left == right and a.name < b.name or left > right
    end)
    return result
end
function ns.TrackKillEncounter(unit, target)
    local now = GetServerTime()
    for guid, entry in pairs(encounters) do
        if now - entry.at > 60 then encounters[guid] = nil end
    end
    local entry = encounters[target.guid]
    if not entry then
        local count = 0
        for _ in pairs(encounters) do count = count + 1 end
        if count >= 256 then return end
        entry = {}
        encounters[target.guid] = entry
    end
    local dead = UnitIsDeadOrGhost and ns.KillReadable(UnitIsDeadOrGhost(unit))
    local died = dead == true and entry.dead == false
    entry.target, entry.at = target, now
    if type(dead) == "boolean" then entry.dead = dead end
    if UnitAffectingCombat and ns.KillReadable(UnitAffectingCombat("player")) == true and dead ~= true then
        local selected = ns.KillReadable(UnitGUID("target")) == target.guid
        local own = ns.KillReadable(UnitGUID("player"))
        local targetingMe = type(own) == "string" and ns.KillReadable(UnitGUID(unit .. "target")) == own
        if selected or targetingMe then entry.engagedAt = now end
    end
    if not died or not entry.engagedAt or now - entry.engagedAt > 20
        or not ns.KillMatch(target.name, target.realm) then return end
    if UnitIsDeadOrGhost and ns.KillReadable(UnitIsDeadOrGhost("player")) ~= false then return end
    local token = generation
    C_Timer.After(1, function()
        local record = ns.KillPersonalRecord(target)
        if token ~= generation or (record and record.lastWinAt and record.lastWinAt >= now - 5)
            or not ns.KillListEnabled() or not ns.KillMatch(target.name, target.realm) then return end
        ns.ShowKillResultPrompt("KILL", { target }, false, now)
    end)
end

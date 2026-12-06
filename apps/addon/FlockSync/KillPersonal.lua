local addonName, ns = ...

local function keyOf(target)
    return target.realm:lower() .. "\031" .. target.name:lower()
end
function ns.KillPersonalRecord(target)
    local state = ns.GetKillState()
    local records = state and state.pvpRecords
    if not records then return nil end
    if ns.IsServerRealm(target.realm) then return records[keyOf(target)] end
    local result, suffix = { wins = 0, losses = 0 }, "\031" .. target.name:lower()
    for key, record in pairs(records) do
        if key:sub(-#suffix) == suffix then
            result.wins, result.losses = result.wins + record.wins, result.losses + record.losses
            result.lastWinAt = math.max(result.lastWinAt or 0, record.lastWinAt or 0)
            result.lastLossAt = math.max(result.lastLossAt or 0, record.lastLossAt or 0)
        end
    end
    return result
end
function ns.KillPersonalText(target)
    local record = ns.KillPersonalRecord(target) or {}
    local wins, losses = record.wins or 0, record.losses or 0
    local rate = wins + losses > 0 and math.floor(100 * wins / (wins + losses) + 0.5) or 0
    return string.format("Personal: %dW / %dL (%d%% wins)", wins, losses, rate)
end
function ns.KillPersonalResult(target, kind, timestamp)
    if not ns.IsOnboarded() or not ns.KillListEnabled()
        or not ns.KillMatch(target.name, target.realm) then return false end
    if kind ~= "KILL" and kind ~= "DEATH" then
        print("FlockSync: Invalid personal battle result.")
        return false
    end
    local state, now = ns.GetKillState(), timestamp or GetServerTime()
    state.pvpRecords = state.pvpRecords or {}
    local key = keyOf(target)
    local record = state.pvpRecords[key] or { wins = 0, losses = 0 }
    local field = kind == "KILL" and "lastWinAt" or "lastLossAt"
    if record[field] and now - record[field] <= 5 then return false end
    record[kind == "KILL" and "wins" or "losses"] = record[kind == "KILL" and "wins" or "losses"] + 1
    record[field], record.updatedAt = now, math.max(now, record.updatedAt or 0)
    state.pvpRecords[key] = record
    ns.KillListChanged()
    return true
end

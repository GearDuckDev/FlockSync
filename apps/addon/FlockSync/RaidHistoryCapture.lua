local addonName, ns = ...

local function identity()
    local guild = ns.CurrentGuildName()
    local guid = UnitGUID and UnitGUID("player")
    if not ns.RaidHistoryText(guild, 100) or not ns.RaidHistoryText(guid, 80)
        or not ns.IsPlayerOfficer() then return nil, nil, "Officer and guild identity are required." end
    return guild, guid
end

local function nowAndReset()
    local now = GetServerTime and GetServerTime()
    if type(FlockSyncDB) ~= "table" then return nil, nil, "SavedVariables are unavailable." end
    local reset = FlockSyncDB.databaseResetAt
    if reset == nil then reset = 0 end
    if not ns.RaidHistoryInteger(now, 1) or not ns.RaidHistoryInteger(reset, 0)
        or now <= reset then return nil, nil, "Server time or the reset marker is unavailable." end
    return now, reset
end

local function readRoster(previous)
    if not GetNumGroupMembers or not UnitGUID then
        return nil, "Group roster APIs are unavailable."
    end
    local count = GetNumGroupMembers()
    if not ns.RaidHistoryInteger(count, 0) or count > 40 then
        return nil, "Group roster is unavailable."
    end
    -- Raids read raid1..N; parties read player plus party1..N-1; a solo
    -- officer records just themselves, so dungeon and world runs track too.
    local units = {}
    if ns.IsReadableLootRaid() then
        if count < 1 then return nil, "Raid roster is unavailable." end
        for index = 1, count do units[index] = "raid" .. index end
    else
        if count > 5 then return nil, "Group roster is unavailable." end
        units[1] = "player"
        for index = 1, count - 1 do units[index + 1] = "party" .. index end
    end
    local seen, current, result = {}, {}, {}
    for _, guid in ipairs(previous or {}) do seen[guid], result[#result + 1] = true, guid end
    for _, unit in ipairs(units) do
        local guid = UnitGUID(unit)
        if not ns.RaidHistoryText(guid, 80) or current[guid] then
            return nil, "Group roster is incomplete or unreadable; try again."
        end
        current[guid] = true
        if not seen[guid] then seen[guid], result[#result + 1] = true, guid end
    end
    local player = UnitGUID("player")
    if not ns.RaidHistoryText(player, 80) or not current[player] then
        return nil, "The controller is missing from the group roster."
    end
    if #result == 0 or #result > 300 then return nil, "The recorded raid roster is empty or full." end
    table.sort(result)
    return result
end

local function permitted(run)
    local guild, guid, reason = identity()
    if not guild then return false, reason end
    if guild ~= run.guildName or guid ~= run.controllerGuid then
        return false, "The original guild and controller are required."
    end
    local now, reset, timeError = nowAndReset()
    if not now then return false, timeError end
    if reset ~= run.resetAt then return false, "The database reset changed; preserve this run for review." end
    if now < run.startedAt then return false, "Server time is earlier than the run start." end
    return true, now
end

local function pause(run, reason)
    run.status, run.pauseReason = "PAUSED", reason
    print("FlockSync: Raid tracking paused: " .. reason .. " The local record was preserved.")
end

function ns.StartRaidHistoryRun(kind, details)
    if type(details) ~= "table" or (kind ~= "MANUAL" and kind ~= "SCHEDULED")
        or (kind == "MANUAL" and (not ns.RaidHistoryText(details.instanceName, 80)
            or details.occurrence ~= nil))
        or (kind == "SCHEDULED" and (details.instanceName ~= nil
            or not ns.IsValidRaidHistoryOccurrence(details.occurrence))) then
        return false, "Raid tracking details are invalid."
    end
    local guild, guid, reason = identity()
    if not guild then return false, reason end
    local now, reset, timeError = nowAndReset()
    if not now then return false, timeError end
    local members, rosterError = readRoster()
    if not members then return false, rosterError end
    local store, storeError = ns.GetRaidHistoryStore(true)
    if not store then return false, storeError end
    if store.active then return false, "A local raid is already active or paused." end
    if #store.completed >= 1000 then return false, "The local raid history queue is full." end
    if store.sequence >= 9007199254740991 then return false, "The local raid sequence is full." end
    local sequence = store.sequence + 1
    local id = guid .. ":" .. tostring(now) .. ":" .. tostring(sequence)
    if #id > 128 then return false, "The local raid ID is too long." end
    for _, run in ipairs(store.completed) do
        if run.id == id then return false, "The local raid ID already exists." end
        if kind == "SCHEDULED" and run.kind == kind
            and run.occurrence.raidTeamId == details.occurrence.raidTeamId
            and run.occurrence.localDate == details.occurrence.localDate then
            return false, "This scheduled occurrence is already captured locally; sync or review it first."
        end
    end
    store.version = 2
    local run = {
        id = id, kind = kind, guildName = guild, controllerGuid = guid,
        instanceName = details.instanceName, occurrence = details.occurrence,
        startedAt = now, resetAt = reset, status = "ACTIVE", rosterGuids = members, loot = {}
    }
    store.sequence, store.active = sequence, run
    return true, run
end

function ns.StartManualRaidHistory(instanceName)
    if not ns.RaidHistoryText(instanceName, 80) then return false, "An instance name is required." end
    -- Unscheduled runs may start anywhere: raid, dungeon party, or solo.
    return ns.StartRaidHistoryRun("MANUAL", {
        instanceName = instanceName:match("^%s*(.-)%s*$")
    })
end

function ns.ResumeRaidHistory()
    local store, reason = ns.GetRaidHistoryStore(false)
    if not store then return false, reason or "No local raid is paused." end
    local run = store.active
    if not run or run.status ~= "PAUSED" then return false, "No local raid is paused." end
    local allowed, errorMessage = permitted(run)
    if not allowed then return false, errorMessage end
    local members, rosterError = readRoster(run.rosterGuids)
    if not members then return false, rosterError end
    run.rosterGuids, run.status, run.pauseReason = members, "ACTIVE", nil
    return true, run
end

function ns.PauseRaidHistory()
    local store, reason = ns.GetRaidHistoryStore(false)
    if not store then return false, reason or "No local raid is active." end
    local run = store.active
    if not run or run.status ~= "ACTIVE" then return false, "No local raid is active." end
    local allowed, errorMessage = permitted(run)
    if not allowed then
        pause(run, errorMessage)
        return false, errorMessage
    end
    pause(run, "Paused by the officer.")
    return true, run
end

function ns.FinishRaidHistory()
    local store, reason = ns.GetRaidHistoryStore(false)
    if not store then return false, reason or "No local raid is active." end
    local run = store.active
    if not run then return false, "No local raid is active." end
    local allowed, now = permitted(run)
    if not allowed then return false, now end
    if #store.completed >= 1000 then return false, "The local raid history queue is full." end
    if run.status == "ACTIVE" then
        local members, rosterError = readRoster(run.rosterGuids)
        if not members then pause(run, rosterError); return false, rosterError end
        run.rosterGuids = members
    end
    run.status, run.pauseReason, run.endedAt = "COMPLETED", nil, now
    run.loot = run.loot or {}
    store.completed[#store.completed + 1], store.active = run, nil
    return true, run
end

function ns.GetRaidHistoryCaptureState()
    local store = ns.GetRaidHistoryStore(false)
    return store and store.active, store and store.completed or {}
end

local function capture()
    local store, reason = ns.GetRaidHistoryStore(false)
    if not store then
        if reason then print("FlockSync: " .. reason) end
        return
    end
    local run = store.active
    if not run or run.status ~= "ACTIVE" then return end
    local allowed, errorMessage = permitted(run)
    if not allowed then pause(run, errorMessage); return end
    local members, rosterError = readRoster(run.rosterGuids)
    if not members then pause(run, rosterError); return end
    run.rosterGuids = members
end

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_LOGOUT", "PLAYER_ENTERING_WORLD",
    "PLAYER_GUILD_UPDATE", "GROUP_ROSTER_UPDATE" }) do frame:RegisterEvent(event) end
frame:SetScript("OnEvent", function(_, event, unit)
    if event == "PLAYER_LOGIN" or event == "PLAYER_LOGOUT" then
        local store, reason = ns.GetRaidHistoryStore(false)
        if not store then
            if reason then print("FlockSync: " .. reason) end
        elseif store.active and store.active.status == "ACTIVE" then
            pause(store.active, "Reload or logout interrupted tracking.")
        end
    elseif event ~= "PLAYER_GUILD_UPDATE" or ns.IsOwnGuildEvent(event, unit) then
        capture()
    end
end)

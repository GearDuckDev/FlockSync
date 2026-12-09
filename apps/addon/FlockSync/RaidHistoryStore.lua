local addonName, ns = ...

local function text(value, limit)
    return type(value) == "string" and value ~= "" and #value <= limit
        and not value:find("[%c|]") and value:match("%S") ~= nil
end

local function integer(value, minimum)
    return type(value) == "number" and value >= minimum
        and value <= 9007199254740991 and value == math.floor(value)
end

local function guidArray(values, minimum)
    if type(values) ~= "table" then return false end
    local count, seen = 0, {}
    for key, guid in pairs(values) do
        if not integer(key, 1) or not text(guid, 80) or seen[guid] then return false end
        seen[guid], count = true, count + 1
    end
    if count < minimum or count > 300 then return false end
    for index = 1, count do if values[index] == nil then return false end end
    return true
end

local function roster(values)
    return guidArray(values, 1)
end

local function validLoot(values)
    if values == nil then return true end
    if type(values) ~= "table" then return false end
    local count, ids = 0, {}
    for key, entry in pairs(values) do
        if not integer(key, 1) or type(entry) ~= "table"
            or not text(entry.id, 128) or ids[entry.id]
            or not integer(entry.itemId, 1) or entry.itemId > 2147483647
            or type(entry.itemLink) ~= "string" or #entry.itemLink > 2048
            or type(entry.recipientGuid) ~= "string" or #entry.recipientGuid > 80
            or not text(entry.recipientName, 80)
            or (entry.source ~= "GAME_LOOT" and entry.source ~= "CONFIRMED_AWARD")
            or not integer(entry.timestamp, 0) then return false end
        ids[entry.id], count = true, count + 1
    end
    if count > 1000 then return false end
    for index = 1, count do if values[index] == nil then return false end end
    return true
end

local function validOccurrence(occurrence)
    return type(occurrence) == "table" and occurrence.status == "AVAILABLE"
        and text(occurrence.raidTeamId, 80) and text(occurrence.localDate, 10)
        and integer(occurrence.scheduledAt, 0) and integer(occurrence.endsAt, occurrence.scheduledAt)
        and integer(occurrence.planUpdatedAt, 0) and type(occurrence.schedule) == "table"
        and text(occurrence.schedule.name, 80) and text(occurrence.schedule.instanceName, 80)
        and text(occurrence.schedule.scheduledDay, 3) and text(occurrence.schedule.startTime, 5)
        and text(occurrence.schedule.endTime, 5) and text(occurrence.schedule.timezone, 64)
        and guidArray(occurrence.benchGuids, 0)
        and text(occurrence.snapshotHash, 64) and occurrence.snapshotHash:match("^[0-9a-f]+$") ~= nil
end

function ns.IsValidRaidHistoryOccurrence(occurrence)
    return validOccurrence(occurrence)
end

local function validRun(run, completed)
    if type(run) ~= "table" or (run.kind ~= "MANUAL" and run.kind ~= "SCHEDULED")
        or not text(run.id, 128) or not text(run.guildName, 100)
        or not text(run.controllerGuid, 80) or not integer(run.startedAt, 1)
        or not integer(run.resetAt, 0) or run.startedAt <= run.resetAt
        or not roster(run.rosterGuids) or not validLoot(run.loot)
        or (run.synced ~= nil and type(run.synced) ~= "boolean")
        or (run.syncStatus ~= nil and run.syncStatus ~= "ACCEPTED"
            and run.syncStatus ~= "ALREADY_SYNCED" and run.syncStatus ~= "DELETED" and run.syncStatus ~= "CONFLICT")
        or (run.syncMessage ~= nil and not text(run.syncMessage, 300)) then return false end
    if run.kind == "MANUAL" then
        if not text(run.instanceName, 80) or run.occurrence ~= nil then return false end
    elseif not validOccurrence(run.occurrence) or run.instanceName ~= nil then
        return false
    end
    if completed then
        return run.status == "COMPLETED" and integer(run.endedAt, run.startedAt)
    end
    return (run.status == "ACTIVE" and run.pauseReason == nil)
        or (run.status == "PAUSED" and text(run.pauseReason, 200))
end

function ns.RaidHistoryText(value, limit)
    if issecretvalue and issecretvalue(value) then return false end
    return text(value, limit)
end

function ns.RaidHistoryInteger(value, minimum)
    if issecretvalue and issecretvalue(value) then return false end
    return integer(value, minimum)
end

function ns.GetRaidHistoryStore(create)
    if type(FlockSyncDB) ~= "table" then return nil, "SavedVariables are unavailable." end
    local store = FlockSyncDB.raidHistoryCapture
    if store == nil then
        if not create then return nil end
        store = { version = 1, sequence = 0, completed = {} }
        FlockSyncDB.raidHistoryCapture = store
    end
    if type(store) ~= "table" or (store.version ~= 1 and store.version ~= 2) or not integer(store.sequence, 0)
        or type(store.completed) ~= "table" or (store.active ~= nil and not validRun(store.active, false)) then
        return nil, "Local raid history is invalid; all records were preserved."
    end
    local count, ids = 0, {}
    if store.active then ids[store.active.id] = true end
    for key, run in pairs(store.completed) do
        if not integer(key, 1) or not validRun(run, true) or ids[run.id] then
            return nil, "Local raid history is invalid; all records were preserved."
        end
        ids[run.id], count = true, count + 1
    end
    if count > 1000 then return nil, "Local raid history is invalid; all records were preserved." end
    for index = 1, count do
        if store.completed[index] == nil then
            return nil, "Local raid history is invalid; all records were preserved."
        end
    end
    return store
end

function ns.AcknowledgeRaidHistorySync(results)
    local store = ns.GetRaidHistoryStore(false)
    if not store or type(results) ~= "table" then return false end
    local byId = {}
    for _, result in ipairs(results) do
        if type(result) ~= "table" or not text(result.clientId, 128)
            or byId[result.clientId] then return false end
        byId[result.clientId] = result
    end
    for _, run in ipairs(store.completed) do
        local result = byId[run.id]
        if result then
            if result.status == "ACCEPTED" or result.status == "ALREADY_SYNCED"
                or result.status == "DELETED" then
                run.synced, run.syncStatus, run.syncMessage = true, result.status, nil
            elseif result.status == "CONFLICT" then
                run.synced, run.syncStatus = false, "CONFLICT"
                run.syncMessage = text(result.message, 300) and result.message or "The server rejected this run; review before retrying."
            else
                return false
            end
        end
    end
    return true
end

if ns.OnSnapshotChanged then
    ns.OnSnapshotChanged(function()
        if ns.Snapshot.origin ~= "helper" then return end
        local source = ns.GetSnapshotSource and ns.GetSnapshotSource()
        local sync = type(source) == "table" and source.raidHistorySync
        if type(sync) == "table" then ns.AcknowledgeRaidHistorySync(sync.results) end
    end)
end

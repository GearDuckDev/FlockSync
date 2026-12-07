local addonName, ns = ...

local function text(value, limit)
    return type(value) == "string" and value ~= "" and #value <= limit
        and not value:find("[%c|]") and value:match("%S") ~= nil
end

local function integer(value, minimum)
    return type(value) == "number" and value >= minimum
        and value <= 9007199254740991 and value == math.floor(value)
end

local function roster(values)
    if type(values) ~= "table" then return false end
    local count, seen = 0, {}
    for key, guid in pairs(values) do
        if not integer(key, 1) or not text(guid, 80) or seen[guid] then return false end
        seen[guid], count = true, count + 1
    end
    if count < 1 or count > 300 then return false end
    for index = 1, count do if values[index] == nil then return false end end
    return true
end

local function validRun(run, completed)
    if type(run) ~= "table" or run.kind ~= "MANUAL"
        or not text(run.id, 128) or not text(run.guildName, 100)
        or not text(run.controllerGuid, 80) or not text(run.instanceName, 80)
        or not integer(run.startedAt, 1) or not integer(run.resetAt, 0)
        or run.startedAt <= run.resetAt or not roster(run.rosterGuids) then return false end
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
    if type(store) ~= "table" or store.version ~= 1 or not integer(store.sequence, 0)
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

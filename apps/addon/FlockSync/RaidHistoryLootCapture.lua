local addonName, ns = ...

local function record(value, source)
    local store = ns.GetRaidHistoryStore(false)
    local run = store and store.active
    if not run or run.status ~= "ACTIVE" then return false, "No active raid capture is available." end
    if not ns.IsPlayerOfficer() or ns.CurrentGuildName() ~= run.guildName
        or UnitGUID("player") ~= run.controllerGuid then
        run.status, run.pauseReason = "PAUSED", "Officer or guild identity changed."
        print("FlockSync: Raid loot capture paused; the local run was preserved.")
        return false, run.pauseReason
    end
    local expectedInstance = run.kind == "MANUAL" and run.instanceName or run.occurrence.schedule.instanceName
    if value.instanceName and value.instanceName ~= expectedInstance then
        run.status, run.pauseReason = "PAUSED", "The active raid instance changed."
        print("FlockSync: Raid tracking paused because the raid instance changed.")
        return false, run.pauseReason
    end
    if type(value) ~= "table" or not ns.RaidHistoryInteger(value.itemId, 1)
        or value.itemId > 2147483647 or not ns.RaidHistoryText(value.recipientName, 80)
        or type(value.itemLink) ~= "string" or #value.itemLink > 2048
        or type(value.recipientGuid) ~= "string" or #value.recipientGuid > 80
        or not ns.RaidHistoryInteger(value.timestamp, run.startedAt)
        or value.timestamp > GetServerTime()
        or (source ~= "GAME_LOOT" and source ~= "CONFIRMED_AWARD") then
        return false, "The loot record is invalid; it was not added to raid history."
    end
    run.loot = run.loot or {}
    for _, existing in ipairs(run.loot) do
        if existing.id == value.id then return true end
    end
    if #run.loot >= 1000 then
        run.status, run.pauseReason = "PAUSED", "The run's loot history limit was reached."
        print("FlockSync: Raid loot capture paused at its safety limit; review the local run.")
        return false, run.pauseReason
    end
    run.loot[#run.loot + 1] = {
        id = value.id, itemId = value.itemId, itemLink = value.itemLink,
        recipientGuid = value.recipientGuid, recipientName = value.recipientName,
        source = source, timestamp = value.timestamp
    }
    return true
end

function ns.RecordRaidHistoryGameLoot(entry)
    local store = ns.GetRaidHistoryStore(false)
    local run = store and store.active
    if not run then return false end
    run.lootSequence = (run.lootSequence or #run.loot) + 1
    local saved = record({
        id = tostring(run.lootSequence), itemId = entry.itemId, itemLink = entry.itemLink,
        recipientGuid = entry.recipientGuid or "", recipientName = entry.recipientName,
        instanceName = entry.instanceName,
        timestamp = entry.timestamp
    }, "GAME_LOOT")
    if not saved then run.lootSequence = run.lootSequence - 1 end
    return saved
end

function ns.RecordRaidHistoryConfirmedAward(award)
    local store, reason = ns.GetRaidHistoryStore(false)
    if not store then return false, reason or "Local raid history is unavailable." end
    if not store.active then return true end
    return record({
        id = "award:" .. award.id, itemId = award.itemId, itemLink = "",
        recipientGuid = award.recipientGuid, recipientName = award.recipientName,
        timestamp = award.timestamp
    }, "CONFIRMED_AWARD")
end

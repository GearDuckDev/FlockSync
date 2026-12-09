local addonName, ns = ...

local awardFields = {
    "id", "sessionId", "snapshotRevision", "reservationId", "reservationRevision",
    "kind", "itemId", "recipientGuid", "recipientName", "controllerGuid", "timestamp",
}

local function validAward(value)
    if type(value) ~= "table" then return false end
    for _, key in ipairs({ "id", "sessionId", "reservationId", "recipientGuid",
        "recipientName", "controllerGuid" }) do
        if type(value[key]) ~= "string" or value[key] == "" then return false end
    end
    for _, key in ipairs({ "snapshotRevision", "reservationRevision", "itemId", "timestamp" }) do
        local number = value[key]
        if type(number) ~= "number" or number < 0 or number ~= math.floor(number)
            or number > 9007199254740991 then return false end
    end
    return value.snapshotRevision > 0 and value.itemId > 0
        and ((value.kind == "HARD" and value.reservationRevision == 0)
            or (value.kind == "SOFT" and value.reservationRevision > 0))
end

function ns.ValidLootAwards(values)
    if type(values) ~= "table" then return false end
    local count, ids = 0, {}
    for key, value in pairs(values) do
        if type(key) ~= "number" or key < 1 or key ~= math.floor(key)
            or not validAward(value) or ids[value.id] then return false end
        ids[value.id] = true
        count = count + 1
    end
    for index = 1, count do if values[index] == nil then return false end end
    return true
end

function ns.SameLootAward(a, b)
    if type(a) ~= "table" or type(b) ~= "table" then return false end
    for _, key in ipairs(awardFields) do
        if a[key] ~= b[key] then return false end
    end
    return true
end

local function helperAwards(guildName)
    local helper = FlockSyncHelperDB
    if type(helper) ~= "table" or helper.isAuthorizedOfficer ~= true
        or not ns.IsPlayerOfficer() or not ns.IsOwnGuild(helper.authorizedCollectorGuild)
        or type(helper.authorizedCollectorGuild) ~= "table"
        or helper.authorizedCollectorGuild.name ~= guildName
        or type(helper.serverTimestamp) ~= "number" or helper.serverTimestamp <= 0
        or helper.serverTimestamp > GetServerTime() + 300
        or helper.serverTimestamp < (FlockSyncDB.databaseResetAt or 0)
        or type(helper.lootAwardSync) ~= "table" or helper.lootAwardSync.status ~= "AVAILABLE"
        or not ns.ValidLootAwards(helper.lootAwardSync.awards) then
        return nil
    end
    return helper.lootAwardSync.awards
end

local function queue(guildName)
    if FlockSyncDB.lootAwardQueues == nil then FlockSyncDB.lootAwardQueues = {} end
    if type(FlockSyncDB.lootAwardQueues) ~= "table" then return nil end
    local queues = FlockSyncDB.lootAwardQueues
    if queues[guildName] == nil then queues[guildName] = {} end
    if not ns.ValidLootAwards(queues[guildName]) then return nil end
    return queues[guildName]
end

function ns.AcknowledgeLootAwards()
    local guildName = ns.CurrentGuildName()
    local awards = guildName and helperAwards(guildName)
    if not awards then return false end
    local pending, accepted = queue(guildName), {}
    if not pending then
        print("FlockSync: Local loot award queue is invalid; it was not cleared.")
        return false
    end
    for _, award in ipairs(awards) do
        if type(award) == "table" and type(award.id) == "string" then accepted[award.id] = award end
    end
    local remaining = {}
    for _, award in ipairs(pending) do
        if not ns.SameLootAward(award, accepted[award.id]) then remaining[#remaining + 1] = award end
    end
    FlockSyncDB.lootAwardQueues[guildName] = remaining
    return true
end

local function reservationRevision(contest)
    if contest.kind == "HARD" then return 0 end
    for _, pick in ipairs(contest.snapshot.softReserves) do
        if pick.id == contest.reservationId and pick.characterGuid == contest.winnerGuid
            and pick.itemId == contest.itemId and type(pick.revision) == "number"
            and pick.revision > 0 and pick.revision == math.floor(pick.revision) then
            return pick.revision
        end
    end
end

function ns.StoreConfirmedLootAward(contest, recipientName)
    local pinned = ns.GetLootSnapshotRoll()
    local guid, guildName, now = UnitGUID("player"), ns.CurrentGuildName(), GetServerTime()
    if type(contest) ~= "table" or contest.status ~= "WINNER" or not pinned
        or pinned.snapshot ~= contest.snapshot or not guildName or not helperAwards(guildName)
        or type(guid) ~= "string" or guid == "" or #guid > 80
        or type(recipientName) ~= "string" or recipientName == "" or #recipientName > 80
        or type(contest.winnerGuid) ~= "string" or contest.winnerGuid == "" or #contest.winnerGuid > 80 then
        return false, "Cannot confirm this award without an authorized pinned raid and award sync."
    end
    local revision = reservationRevision(contest)
    if revision == nil then return false, "The winning reservation revision is unavailable." end
    local pending = queue(guildName)
    if not pending then return false, "The local loot award queue is invalid." end
    if #pending >= 1000 then return false, "The loot award queue is full; log out and sync before confirming more awards." end
    local sequence = FlockSyncDB.lootAwardSequence or 0
    if type(sequence) ~= "number" or sequence < 0 or sequence ~= math.floor(sequence)
        or sequence >= 9007199254740991 then
        return false, "The local loot award sequence is invalid."
    end
    local id = guid .. ":" .. tostring(now) .. ":" .. tostring(sequence + 1)
    if #id > 128 then return false, "The local loot award ID is too long." end
    local award = {
        id = id, sessionId = pinned.snapshot.session.id, snapshotRevision = pinned.revision,
        reservationId = contest.reservationId, reservationRevision = revision,
        kind = contest.kind, itemId = contest.itemId, recipientGuid = contest.winnerGuid,
        recipientName = recipientName, controllerGuid = guid, timestamp = now,
    }
    local confirmed, reason = ns.ConfirmLootContestDelivery(contest)
    if not confirmed then return false, reason end
    pending[#pending + 1] = award
    FlockSyncDB.lootAwardSequence = sequence + 1
    FlockSyncDB.exportedAt = math.max(now, type(FlockSyncDB.exportedAt) == "number" and FlockSyncDB.exportedAt or 0)
    if ns.RecordRaidHistoryConfirmedAward then
        local captured, captureError = ns.RecordRaidHistoryConfirmedAward(award)
        if not captured then
            print("FlockSync: Award confirmed, but it was not added to raid history: "
                .. tostring(captureError))
        end
    end
    return true, award
end

function ns.GetLootConsumedForRaid(raid)
    local guildName = ns.CurrentGuildName()
    local awards = guildName and helperAwards(guildName)
    if not awards or type(raid) ~= "table" or type(raid.snapshot) ~= "table"
        or not ns.ValidateLootSnapshotRaid(raid, guildName) then
        return nil, "Award sync is unavailable; log out and sync before managing loot."
    end
    local pending = queue(guildName)
    if not pending then return nil, "The local loot award queue is invalid." end
    local held = ns.GetHeldLootAwards(guildName)
    if not held then return nil, "The local loot award review queue is invalid." end
    local consumed = {}
    local function merge(award)
        if type(award) ~= "table" or award.sessionId ~= raid.snapshot.session.id then return end
        if award.kind == "HARD" and award.reservationRevision == 0 then
            for _, reserve in ipairs(raid.snapshot.hardReserves) do
                if reserve.id == award.reservationId then consumed[reserve.id] = true end
            end
        elseif award.kind == "SOFT" then
            for _, pick in ipairs(raid.snapshot.softReserves) do
                if pick.id == award.reservationId and pick.revision == award.reservationRevision then
                    consumed[pick.id] = true
                end
            end
        end
    end
    for _, award in ipairs(awards) do merge(award) end
    for _, award in ipairs(pending) do merge(award) end
    for _, award in ipairs(held) do merge(award) end
    return consumed
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:RegisterEvent("PLAYER_GUILD_UPDATE")
frame:SetScript("OnEvent", function(_, event, unit)
    if ns.IsOwnGuildEvent(event, unit) then
        local helper = FlockSyncHelperDB
        if type(helper) == "table" and helper.isAuthorizedOfficer == true
            and ns.IsOwnGuild(helper.authorizedCollectorGuild)
            and type(helper.databaseResetAt) == "number"
            and type(helper.serverTimestamp) == "number"
            and helper.databaseResetAt <= helper.serverTimestamp
            and helper.serverTimestamp <= GetServerTime() + 300 then
            ns.QuarantineResetLootAwards(helper.databaseResetAt)
        end
        ns.AcknowledgeLootAwards()
    end
end)

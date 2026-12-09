local addonName, ns = ...

local function text(value)
    return type(value) == "string" and value ~= ""
end

local function integer(value, minimum)
    return type(value) == "number" and value == math.floor(value) and value >= minimum
        and value <= 9007199254740991
end

local function array(value, validate)
    if type(value) ~= "table" then return false end
    local count = 0
    for key, entry in pairs(value) do
        if not integer(key, 1) or not validate(entry) then return false end
        count = count + 1
    end
    for index = 1, count do
        if value[index] == nil then return false end
    end
    return true
end

local function validTier(tier)
    return type(tier) == "table" and text(tier.name) and integer(tier.picks, 1)
end

local function validCharacter(character)
    return type(character) == "table" and text(character.guid)
        and text(character.name) and text(character.realm)
end

local function validPick(pick, sessionId)
    return type(pick) == "table" and text(pick.id) and pick.sessionId == sessionId
        and text(pick.characterGuid) and text(pick.tierName) and integer(pick.itemId, 1)
end

local function validReserve(reserve, sessionId)
    if type(reserve) ~= "table" or not text(reserve.id) or reserve.sessionId ~= sessionId
        or not integer(reserve.itemId, 1) or type(reserve.recipient) ~= "table" then
        return false
    end
    local recipient = reserve.recipient
    return (recipient.kind == "GUEST" and text(recipient.name))
        or (recipient.kind == "ROSTER" and text(recipient.characterGuid)
            and text(recipient.name) and text(recipient.realm))
end

function ns.ValidateLootSnapshotRaid(raid, guildName)
    if type(raid) ~= "table" or not integer(raid.revision, 1)
        or type(raid.snapshot) ~= "table" then return false end
    local snapshot, session = raid.snapshot, raid.snapshot.session
    if type(session) ~= "table" or not text(session.id) or not text(session.name)
        or not text(session.instanceName) or not integer(session.scheduledAt, 0)
        or not array(session.tiers, validTier) or #session.tiers == 0
        or type(snapshot.guild) ~= "table" or snapshot.guild.name ~= guildName
        or not text(snapshot.guild.realm) or type(snapshot.raidTeam) ~= "table"
        or not text(snapshot.raidTeam.id) or not text(snapshot.raidTeam.name) then
        return false
    end
    return array(snapshot.characters, validCharacter)
        and array(snapshot.softReserves, function(pick) return validPick(pick, session.id) end)
        and array(snapshot.excludedSoftReserveIds, text)
        and array(snapshot.hardReserves, function(reserve) return validReserve(reserve, session.id) end)
end

function ns.ValidateLootSnapshotRaids(raids, guildName)
    local seen = {}
    return array(raids, function(raid)
        if not ns.ValidateLootSnapshotRaid(raid, guildName) then return false end
        local id = raid.snapshot.session.id
        if seen[id] then return false end
        seen[id] = true
        return true
    end)
end

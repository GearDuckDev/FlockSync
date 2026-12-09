local addonName, ns = ...

local function live(members, guid)
    local member = type(members) == "table" and members[guid]
    return type(member) == "table" and member.online == true
        and type(member.name) == "string" and member.name ~= ""
end

local function guestGuid(members, name)
    local match
    for guid, member in pairs(members) do
        if type(guid) == "string" and live(members, guid)
            and member.name:lower() == name:lower() then
            if match then return nil, "Guest name matches multiple raid members." end
            match = guid
        end
    end
    return match
end

local function block(contest, reason)
    contest.status, contest.reason = "BLOCKED", reason
    return contest
end

local function nextTier(contest, members)
    for index = contest.tierIndex + 1, #contest.snapshot.session.tiers do
        local eligible, any = {}, false
        for _, pick in ipairs(contest.snapshot.softReserves) do
            if pick.itemId == contest.itemId and not contest.consumed[pick.id]
                and not contest.excluded[pick.id]
                and pick.tierName == contest.snapshot.session.tiers[index].name then
                eligible[pick.characterGuid] = pick.id
                if live(members, pick.characterGuid) then any = true end
            end
        end
        if any then
            contest.tierIndex, contest.eligible, contest.rolls = index, eligible, {}
            contest.status, contest.reason = "OPEN", nil
            return contest
        end
    end
    contest.status, contest.reason = "FALLBACK", "No eligible reserved rolls; officer decides."
    contest.eligible, contest.rolls = {}, {}
    return contest
end

local function validatePicks(snapshot, itemId)
    local tiers, seen, ids, characters = {}, {}, {}, {}
    for _, tier in ipairs(snapshot.session.tiers) do
        if tiers[tier.name] then return false end
        tiers[tier.name] = true
    end
    for _, character in ipairs(snapshot.characters) do
        if characters[character.guid] then return false end
        characters[character.guid] = true
    end
    for _, pick in ipairs(snapshot.softReserves) do
        if not tiers[pick.tierName] or not characters[pick.characterGuid] or ids[pick.id] then return false end
        ids[pick.id] = true
        if pick.itemId == itemId then
            if seen[pick.characterGuid] then return false end
            seen[pick.characterGuid] = true
        end
    end
    local hard = 0
    for _, reserve in ipairs(snapshot.hardReserves) do
        if ids[reserve.id] then return false end
        ids[reserve.id] = true
        if reserve.itemId == itemId then hard = hard + 1 end
    end
    return hard <= 1
end

-- This engine does not inspect game events, distribute loot, or persist outcomes.
function ns.CreateLootContest(raid, itemId, members, consumed)
    if type(raid) ~= "table" or type(raid.snapshot) ~= "table"
        or type(raid.snapshot.guild) ~= "table"
        or not ns.ValidateLootSnapshotRaid(raid, raid.snapshot.guild.name)
        or type(itemId) ~= "number" or itemId ~= math.floor(itemId) or itemId < 1 or itemId > 2147483647
        or type(members) ~= "table" or type(consumed) ~= "table"
        or not validatePicks(raid.snapshot, itemId) then
        return nil, "Invalid contest data."
    end
    local contest = {
        snapshot = raid.snapshot, revision = raid.revision, itemId = itemId,
        consumed = consumed, excluded = {}, tierIndex = 0, rolls = {}, eligible = {},
    }
    for _, id in ipairs(raid.snapshot.excludedSoftReserveIds) do contest.excluded[id] = true end
    for _, reserve in ipairs(raid.snapshot.hardReserves) do
        if reserve.itemId == itemId and not consumed[reserve.id] then
            local recipient = reserve.recipient
            local guid, reason
            if recipient.kind == "ROSTER" then
                guid = recipient.characterGuid
            else
                guid, reason = guestGuid(members, recipient.name)
            end
            if reason then return block(contest, reason) end
            if guid and live(members, guid) then
                contest.status, contest.winnerGuid = "WINNER", guid
                contest.reservationId, contest.kind = reserve.id, "HARD"
                return contest
            end
        end
    end
    return nextTier(contest, members)
end

function ns.RecordLootContestRoll(contest, guid, value, low, high, members)
    if type(contest) ~= "table" or (contest.status ~= "OPEN" and contest.status ~= "TIE") then
        return false, "No roll window is open."
    end
    if type(guid) ~= "string" or not contest.eligible[guid] or not live(members, guid) then
        return false, "Character is not eligible and present."
    end
    if low ~= 1 or high ~= 100 or type(value) ~= "number"
        or value ~= math.floor(value) or value < 1 or value > 100 then
        return false, "Roll must be between 1 and 100."
    end
    if contest.rolls[guid] then return false, "First valid roll already counted." end
    contest.rolls[guid] = value
    return true
end

function ns.CloseLootContestRoll(contest, members)
    if type(contest) ~= "table" or (contest.status ~= "OPEN" and contest.status ~= "TIE")
        or type(members) ~= "table" then
        return false, "No roll window is open or raid roster is unavailable."
    end
    local best, winners = 0, {}
    for guid, value in pairs(contest.rolls) do
        if live(members, guid) and value >= best then
            if value > best then best, winners = value, {} end
            winners[#winners + 1] = guid
        end
    end
    if #winners == 0 then
        if contest.status == "TIE" then
            block(contest, "Tied reroll has no valid results; officer must resolve it.")
        else
            nextTier(contest, members)
        end
    elseif #winners == 1 then
        local guid = winners[1]
        contest.status, contest.winnerGuid = "WINNER", guid
        contest.reservationId, contest.kind, contest.winningRoll = contest.eligible[guid], "SOFT", best
    else
        local tied = {}
        for _, guid in ipairs(winners) do tied[guid] = contest.eligible[guid] end
        contest.status, contest.eligible, contest.rolls = "TIE", tied, {}
    end
    return true
end

function ns.ConfirmLootContestDelivery(contest)
    if type(contest) ~= "table" or contest.status ~= "WINNER"
        or type(contest.reservationId) ~= "string" or contest.reservationId == ""
        or type(contest.consumed) ~= "table" then
        return false, "No unconfirmed reserved award is available."
    end
    if contest.consumed[contest.reservationId] then
        return false, "This reservation was already consumed."
    end
    contest.consumed[contest.reservationId] = true
    contest.status = "CONFIRMED"
    return true
end

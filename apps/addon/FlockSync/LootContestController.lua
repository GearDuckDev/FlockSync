local addonName, ns = ...

local contest, winnerName, generation = nil, nil, 0
local listeners = {}

local function changed()
    generation = generation + 1
    for _, listener in ipairs(listeners) do listener() end
end

function ns.OnLootContestChanged(listener)
    listeners[#listeners + 1] = listener
end

function ns.GetLootContest()
    return contest, type(FlockSyncDB) == "table" and FlockSyncDB.lootActiveContest or nil,
        winnerName, generation
end

local function announce(message)
    if not ns.IsReadableLootRaid() or type(SendChatMessage) ~= "function" then
        return false, "Raid chat is unavailable."
    end
    local ok, err = pcall(SendChatMessage, message, "RAID")
    if not ok then return false, "Could not announce in raid chat: " .. tostring(err) end
    if err == false then return false, "Could not announce in raid chat." end
    return true
end

local function stop(reason)
    if contest and contest.status == "BLOCKED" and contest.reason == reason then return end
    if contest then contest.status, contest.reason = "BLOCKED", reason end
    print("FlockSync: Loot contest stopped: " .. reason)
    changed()
end

local function authorized()
    local pinned = ns.GetLootSnapshotRoll()
    return contest and pinned and pinned.snapshot == contest.snapshot and ns.IsPlayerOfficer()
end

local function publish(members)
    local text
    if contest.status == "OPEN" then
        local tier = contest.snapshot.session.tiers[contest.tierIndex].name
        text = "FlockSync: Item #" .. contest.itemId .. ", " .. tier .. " reserves: /roll 1-100."
    elseif contest.status == "TIE" then
        text = "FlockSync: Item #" .. contest.itemId .. " is tied. Only tied players reroll 1-100."
    elseif contest.status == "WINNER" then
        local winner = members[contest.winnerGuid]
        if not winner or not winner.online then return false, "The winner is no longer present." end
        winnerName = winner.name
        text = "FlockSync: Item #" .. contest.itemId .. " winner: " .. winner.fullName
            .. ". Loot master: deliver manually; officer confirms receipt."
    elseif contest.status == "FALLBACK" then
        text = "FlockSync: Item #" .. contest.itemId .. " has no eligible reserved roll. Officer decides."
    else
        text = "FlockSync: Item #" .. contest.itemId .. " needs officer review; no winner was selected."
    end
    if #text > 255 or text:find("[%c|]") then return false, "The raid announcement is invalid or too long." end
    local ok, reason = announce(text)
    if not ok then return false, reason end
    if contest.status == "OPEN" or contest.status == "TIE" then
        local names = {}
        for guid in pairs(contest.eligible) do
            if members[guid] and members[guid].online then names[#names + 1] = members[guid].fullName end
        end
        table.sort(names)
        local prefix, line = "FlockSync eligible: ", "FlockSync eligible: "
        for _, name in ipairs(names) do
            local separator = line == prefix and "" or ", "
            if #line + #separator + #name > 240 then
                ok, reason = announce(line)
                if not ok then return false, reason end
                line, separator = prefix, ""
            end
            line = line .. separator .. name
        end
        if line ~= prefix then return announce(line) end
    end
    return true
end

function ns.StartLootContest(itemId)
    if contest or FlockSyncDB.lootActiveContest ~= nil then
        return false, "A contest or interrupted contest already needs officer review."
    end
    local supported, reason = ns.CanReadNativeLootRolls()
    if not supported then return false, reason end
    local members
    members, reason = ns.ReadLootRaidMembers()
    if not members then return false, reason end
    local pinned = ns.BeginLootSnapshotRoll()
    if not pinned then return false, "Select a locked raid and confirm its sync time first." end
    local consumed
    consumed, reason = ns.GetLootConsumedForRaid(pinned)
    if not consumed then ns.EndLootSnapshotRoll(); return false, reason end
    local created
    created, reason = ns.CreateLootContest(pinned, itemId, members, consumed)
    if not created then ns.EndLootSnapshotRoll(); return false, reason end
    contest, winnerName = created, nil
    FlockSyncDB.lootActiveContest = {
        guild = ns.CurrentGuildName(), sessionId = pinned.snapshot.session.id, itemId = itemId,
    }
    local ok
    ok, reason = publish(members)
    if not ok then stop(reason); return false, reason end
    changed()
    return true
end

function ns.CloseManagedLootRoll()
    if not contest or (contest.status ~= "OPEN" and contest.status ~= "TIE") then
        return false, "No roll window is open."
    end
    if not authorized() then stop("Loot authorization or the pinned raid was lost."); return false, contest.reason end
    local members, reason = ns.ReadLootRaidMembers()
    if not members then return false, reason end
    local closed
    closed, reason = ns.CloseLootContestRoll(contest, members)
    if not closed then return false, reason end
    local ok
    ok, reason = publish(members)
    if not ok then stop(reason); return false, reason end
    changed()
    return true
end

function ns.ConfirmManagedLootDelivery(expectedContest, expectedWinner, expectedGeneration)
    if not contest or contest ~= expectedContest or contest.status ~= "WINNER"
        or contest.winnerGuid ~= expectedWinner or not winnerName or generation ~= expectedGeneration then
        return false, "The suggested winner changed; review the contest again."
    end
    if not authorized() then stop("Loot authorization or the pinned raid was lost."); return false, contest.reason end
    local ok, result = ns.StoreConfirmedLootAward(contest, winnerName)
    if not ok then return false, result end
    contest, winnerName, FlockSyncDB.lootActiveContest = nil, nil, nil
    ns.EndLootSnapshotRoll()
    changed()
    return true
end

function ns.CancelManagedLootContest(expected, expectedContest, expectedGeneration)
    local marker = FlockSyncDB.lootActiveContest
    if marker ~= expected or contest ~= expectedContest or generation ~= expectedGeneration
        or type(marker) ~= "table" or type(marker.guild) ~= "string"
        or marker.guild ~= ns.CurrentGuildName() or not ns.IsPlayerOfficer() then
        return false, "The contest changed or officer access is unavailable."
    end
    contest, winnerName, FlockSyncDB.lootActiveContest = nil, nil, nil
    ns.EndLootSnapshotRoll()
    changed()
    return true
end

function ns.HandleManagedLootRoll(message)
    if not contest or (contest.status ~= "OPEN" and contest.status ~= "TIE") then return end
    if not authorized() then stop("Loot authorization or the pinned raid was lost."); return end
    local roll, reason = ns.ParseNativeLootRoll(message)
    if reason then stop(reason); return end
    if not roll then return end
    local members
    members, reason = ns.ReadLootRaidMembers()
    if not members then stop(reason); return end
    local guid
    guid, reason = ns.FindLootRoller(roll.name, members)
    if reason then stop(reason); return end
    if guid then
        local accepted = ns.RecordLootContestRoll(contest, guid, roll.value, roll.low, roll.high, members)
        if accepted then changed() end
    end
end

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "CHAT_MSG_SYSTEM", "GROUP_ROSTER_UPDATE",
    "PLAYER_GUILD_UPDATE", "GUILD_ROSTER_UPDATE" }) do frame:RegisterEvent(event) end
frame:SetScript("OnEvent", function(_, event, argument)
    if event == "CHAT_MSG_SYSTEM" then
        ns.HandleManagedLootRoll(argument)
    elseif event == "PLAYER_LOGIN" and FlockSyncDB.lootActiveContest then
        print("FlockSync: An interrupted loot contest requires officer review before starting another.")
    elseif contest and ns.IsOwnGuildEvent(event, argument) then
        if not ns.IsReadableLootRaid() then stop("Raid membership was lost or is unreadable.")
        elseif not authorized() then stop("Loot authorization or the pinned raid was lost.")
        else changed() end
    end
end)

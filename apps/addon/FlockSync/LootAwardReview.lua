local addonName, ns = ...

local function localQueues(guild)
    local pending, held = FlockSyncDB.lootAwardQueues, FlockSyncDB.lootAwardReviewQueues
    if (pending ~= nil and type(pending) ~= "table") or (held ~= nil and type(held) ~= "table")
        or (pending and pending[guild] ~= nil and not ns.ValidLootAwards(pending[guild]))
        or (held and held[guild] ~= nil and not ns.ValidLootAwards(held[guild])) then
        return nil
    end
    return pending and pending[guild] or {}, held and held[guild] or {}
end

function ns.GetHeldLootAwards(guild)
    local _, held = localQueues(guild)
    return held
end

function ns.QuarantineResetLootAwards(resetAt)
    if type(resetAt) ~= "number" or resetAt <= 0 or resetAt ~= math.floor(resetAt) then return true end
    local guild = ns.CurrentGuildName()
    if not guild then
        print("FlockSync: Guild information is unavailable; pending loot awards were preserved.")
        return false
    end
    local queues, review, resets = FlockSyncDB.lootAwardQueues, FlockSyncDB.lootAwardReviewQueues,
        FlockSyncDB.lootAwardResetByGuild
    if (queues ~= nil and type(queues) ~= "table") or (review ~= nil and type(review) ~= "table")
        or (resets ~= nil and type(resets) ~= "table")
        or (resets and resets[guild] ~= nil and (type(resets[guild]) ~= "number"
            or resets[guild] < 0 or resets[guild] ~= math.floor(resets[guild]))) then
        print("FlockSync: Loot award queues are invalid; all records were preserved for review.")
        return false
    end
    local pending, held = localQueues(guild)
    if not pending then
        print("FlockSync: Local loot award data is invalid; all records were preserved.")
        return false
    end
    resetAt = math.max(resetAt, resets and resets[guild] or 0)
    local remaining, saved, ids, count = {}, {}, {}, 0
    for _, award in ipairs(held) do saved[#saved + 1], ids[award.id] = award, true end
    for _, award in ipairs(pending) do
        if award.timestamp <= resetAt then
            if ids[award.id] then
                print("FlockSync: A loot award appears twice; all records were preserved.")
                return false
            end
            saved[#saved + 1], ids[award.id], count = award, true, count + 1
        else
            remaining[#remaining + 1] = award
        end
    end
    FlockSyncDB.lootAwardResetByGuild = resets or {}
    FlockSyncDB.lootAwardResetByGuild[guild] = resetAt
    if count > 0 then
        FlockSyncDB.lootAwardQueues, FlockSyncDB.lootAwardReviewQueues = queues or {}, review or {}
        FlockSyncDB.lootAwardQueues[guild], FlockSyncDB.lootAwardReviewQueues[guild] = remaining, saved
        print("FlockSync: " .. count .. " pre-reset loot award(s) saved for review. Use /fs loot review.")
    end
    return true
end

function ns.ReviewLootAwards(page)
    local guild = ns.CurrentGuildName()
    if not guild or not ns.IsPlayerOfficer() then
        print("FlockSync: An officer and current guild are required to review local loot awards.")
        return
    end
    local pending, held = localQueues(guild)
    if not pending then
        print("FlockSync: Local loot award data is invalid and has been preserved; ask an officer for assistance.")
        return
    end
    local rows = {}
    for _, source in ipairs({ { "Held for review", held }, { "Pending upload", pending } }) do
        for _, award in ipairs(source[2]) do rows[#rows + 1] = { label = source[1], award = award } end
    end
    page = tonumber(page) or 1
    if page < 1 or page ~= math.floor(page) then page = 1 end
    local pages = math.max(1, math.ceil(#rows / 10))
    if page > pages then page = pages end
    print("FlockSync: Local loot awards, page " .. page .. " of " .. pages .. ". Nothing is automatically discarded.")
    for index = (page - 1) * 10 + 1, math.min(page * 10, #rows) do
        local row, award = rows[index], rows[index].award
        print(row.label .. ": item #" .. award.itemId .. " to " .. award.recipientName
            .. " | raid " .. award.sessionId .. " | award " .. award.id .. " | time " .. award.timestamp)
    end
    if #rows > 0 then print("FlockSync: After officer review, use /fs loot hold <award ID> or /fs loot retry <award ID>.") end
    if pages > 1 then print("FlockSync: Use /fs loot review <page> for more.") end
end

local function moveAward(data)
    local guild = ns.CurrentGuildName()
    if not guild or guild ~= data.guild or not ns.IsPlayerOfficer() then
        return false, "Guild or officer access changed."
    end
    local pending, held = localQueues(guild)
    if not pending then return false, "Local award data is invalid." end
    local source, target = data.action == "hold" and pending or held, data.action == "hold" and held or pending
    if data.action == "retry" then
        local resets = FlockSyncDB.lootAwardResetByGuild
        if resets ~= nil and (type(resets) ~= "table"
            or (resets[guild] ~= nil and (type(resets[guild]) ~= "number"
                or resets[guild] < 0 or resets[guild] ~= math.floor(resets[guild])))) then
            return false, "The guild's loot reset marker is invalid."
        end
        if data.award.timestamp <= (resets and resets[guild] or 0) then
            return false, "Pre-reset awards cannot be uploaded again."
        end
    end
    if data.action == "retry" and #target >= 1000 then return false, "The pending award queue is full." end
    local index
    for i, award in ipairs(source) do if ns.SameLootAward(award, data.award) then index = i; break end end
    if not index then return false, "The award changed or is no longer in that queue." end
    for _, award in ipairs(target) do
        if award.id == data.award.id then return false, "The award ID already exists in the other queue." end
    end
    FlockSyncDB.lootAwardQueues = FlockSyncDB.lootAwardQueues or {}
    FlockSyncDB.lootAwardReviewQueues = FlockSyncDB.lootAwardReviewQueues or {}
    FlockSyncDB.lootAwardQueues[guild], FlockSyncDB.lootAwardReviewQueues[guild] = pending, held
    target[#target + 1] = source[index]
    table.remove(source, index)
    return true
end

StaticPopupDialogs["FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION"] = {
    text = "%s",
    button1 = YES,
    button2 = NO,
    timeout = 0,
    whileDead = true,
    hideOnEscape = true,
    OnAccept = function(_, data)
        local ok, reason = moveAward(data)
        if ok then
            print("FlockSync: Loot award " .. (data.action == "hold" and "held for review" or "queued for retry")
                .. ". Log out and sync; no award was deleted.")
        else
            print("FlockSync: Loot award was not moved: " .. reason)
        end
    end,
}

function ns.RequestLootAwardReviewAction(action, id)
    local guild = ns.CurrentGuildName()
    if not guild or not ns.IsPlayerOfficer() then
        print("FlockSync: An officer and current guild are required to review local loot awards.")
        return
    end
    if (action ~= "hold" and action ~= "retry") or not id or id == "" then
        print("FlockSync: Use /fs loot hold <award ID> or /fs loot retry <award ID>.")
        return
    end
    local pending, held = localQueues(guild)
    if not pending then print("FlockSync: Local loot award data is invalid; nothing was changed."); return end
    for _, award in ipairs(action == "hold" and pending or held) do
        if award.id == id then
            local copy = {}
            for key, value in pairs(award) do copy[key] = value end
            local text = action == "hold" and "Hold this award for officer review instead of uploading it?"
                or "Retry uploading this held award after officer review?"
            StaticPopup_Show("FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION", text, nil,
                { guild = guild, action = action, award = copy })
            return
        end
    end
    print("FlockSync: Award not found in the selected queue. Use /fs loot review.")
end

local addonName, ns = ...

local cachedFormat, cachedPattern, cachedOrder, cachedError

local function readable(value)
    if issecretvalue and issecretvalue(value) then return nil end
    return value
end

local function rollPattern(format)
    if type(format) ~= "string" or format == "" then return nil, nil, "Native roll format is unavailable." end
    local pattern, order, seen, index, mode = { "^" }, {}, {}, 1, nil
    local cursor, previousCapture = 1, false
    while cursor <= #format do
        local character = format:sub(cursor, cursor)
        if character ~= "%" then
            pattern[#pattern + 1] = character:gsub("([%^%$%(%)%%%.%[%]%*%+%-%?])", "%%%1")
            previousCapture = false
            cursor = cursor + 1
        elseif format:sub(cursor + 1, cursor + 1) == "%" then
            pattern[#pattern + 1], cursor = "%%", cursor + 2
            previousCapture = false
        else
            local tail = format:sub(cursor + 1)
            local position, kind = tail:match("^(%d+)%$([sd])")
            local numbered = position ~= nil
            if not numbered then kind = tail:match("^([sd])") end
            if not kind or previousCapture or (mode ~= nil and mode ~= numbered) then
                return nil, nil, "Unsupported native roll format."
            end
            mode = numbered
            previousCapture = true
            local argument = numbered and tonumber(position) or index
            if argument < 1 or argument > 4 or seen[argument]
                or (argument == 1 and kind ~= "s") or (argument ~= 1 and kind ~= "d") then
                return nil, nil, "Unsupported native roll format."
            end
            seen[argument], order[#order + 1] = true, argument
            pattern[#pattern + 1] = kind == "s" and "(.+)" or "(%d+)"
            cursor = cursor + (numbered and #position + 3 or 2)
            index = index + 1
        end
    end
    if #order ~= 4 then return nil, nil, "Unsupported native roll format." end
    pattern[#pattern + 1] = "$"
    return table.concat(pattern), order
end

local function currentPattern()
    local format = readable(RANDOM_ROLL_RESULT)
    if format ~= cachedFormat or (not cachedPattern and not cachedError) then
        cachedFormat = format
        cachedPattern, cachedOrder, cachedError = rollPattern(format)
    end
    return cachedPattern, cachedOrder, cachedError
end

function ns.CanReadNativeLootRolls()
    local pattern, _, reason = currentPattern()
    return pattern ~= nil, reason
end

function ns.ParseNativeLootRoll(message)
    message = readable(message)
    if type(message) ~= "string" then return nil, "A system message is unreadable." end
    local pattern, order, reason = currentPattern()
    if not pattern then return nil, reason end
    local captures = { message:match(pattern) }
    if #captures == 0 then return nil end
    local values = {}
    for index, argument in ipairs(order) do values[argument] = captures[index] end
    if type(values[1]) ~= "string" or values[1] == "" or values[1]:find("[%c|]") then
        return nil, "A roll name is invalid."
    end
    return { name = values[1], value = tonumber(values[2]), low = tonumber(values[3]), high = tonumber(values[4]) }
end

local function shortName(name)
    return name:gsub("%-[^%-]+$", "")
end

function ns.IsReadableLootRaid()
    return IsInRaid and readable(IsInRaid()) == true
end

function ns.ReadLootRaidMembers()
    if not ns.IsReadableLootRaid() then return nil, "Raid membership is unavailable or not active." end
    if not GetNumGroupMembers or not UnitGUID or not GetUnitName or not UnitIsConnected then
        return nil, "Raid roster APIs are unavailable."
    end
    local count = readable(GetNumGroupMembers())
    if type(count) ~= "number" or count < 1 or count > 40 or count ~= math.floor(count) then
        return nil, "Raid roster is unavailable."
    end
    local members = {}
    for index = 1, count do
        local unit = "raid" .. index
        local guid, full, online = readable(UnitGUID(unit)), readable(GetUnitName(unit, true)),
            readable(UnitIsConnected(unit))
        if type(guid) ~= "string" or guid == "" or type(full) ~= "string" or full == ""
            or #full > 160 or full:find("[%c|]") or (online ~= true and online ~= false)
            or members[guid] then
            return nil, "Raid roster is incomplete or unreadable; try again."
        end
        local name = shortName(full)
        if name == "" or #name > 80 then return nil, "A raid member name is invalid." end
        members[guid] = { name = name, fullName = full, online = online }
    end
    return members
end

function ns.FindLootRoller(name, members)
    if type(name) ~= "string" or type(members) ~= "table" then return nil end
    local exact, partial, exactCount, partialCount = nil, nil, 0, 0
    for guid, member in pairs(members) do
        if member.fullName:lower() == name:lower() then
            exact, exactCount = guid, exactCount + 1
        end
        if member.name:lower() == name:lower() then
            partial, partialCount = guid, partialCount + 1
        end
    end
    if partialCount > 1 then return nil, "Roller name matches multiple raid members." end
    if partialCount == 1 then return partial end
    if exactCount == 1 then return exact end
    if exactCount > 1 then return nil, "Roller name matches multiple raid members." end
end

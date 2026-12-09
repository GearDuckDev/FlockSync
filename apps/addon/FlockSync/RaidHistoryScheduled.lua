local addonName, ns = ...

local function freshHelper()
    local helper = FlockSyncHelperDB
    local source = ns.GetSnapshotSource and ns.GetSnapshotSource()
    local now = GetServerTime and GetServerTime()
    local reset = type(FlockSyncDB) == "table" and FlockSyncDB.databaseResetAt or 0
    if not ns.RaidHistoryInteger(now, 1) or not ns.RaidHistoryInteger(reset, 0)
        or type(ns.Snapshot) ~= "table" or ns.Snapshot.origin ~= "helper"
        or source ~= helper or type(helper) ~= "table"
        or helper.isAuthorizedOfficer ~= true or type(helper.authorizedCollectorGuild) ~= "table"
        or helper.authorizedCollectorGuild.name ~= ns.CurrentGuildName() then
        return nil, "A same-guild authorized desktop sync is required."
    end
    if not ns.RaidHistoryInteger(helper.serverTimestamp, 1)
        or helper.serverTimestamp > now + 300 or helper.serverTimestamp < reset
        or now - helper.serverTimestamp > 86400 then
        return nil, "Dated previews are stale; log out, desktop sync, then log in."
    end
    return helper
end

local function copy(value)
    if type(value) ~= "table" then return value end
    local result = {}
    for key, entry in pairs(value) do result[key] = copy(entry) end
    return result
end

function ns.GetRaidHistoryOccurrences()
    local helper, reason = freshHelper()
    if not helper then return {}, reason end
    local sync = helper.raidOccurrenceSync
    if type(sync) ~= "table" or sync.status ~= "AVAILABLE" then
        return {}, "No validated scheduled occurrence preview is available."
    end
    for _, occurrence in ipairs(sync.occurrences) do
        if type(occurrence) ~= "table"
            or (occurrence.status == "AVAILABLE" and not ns.IsValidRaidHistoryOccurrence(occurrence))
            or (occurrence.status ~= "AVAILABLE" and occurrence.status ~= "UNAVAILABLE") then
            return {}, "The scheduled occurrence preview is invalid; sync and review it again."
        end
    end
    return sync.occurrences, nil
end

function ns.StartScheduledRaidHistory(occurrence)
    local helper, reason = freshHelper()
    if not helper then return false, reason end
    local sync = helper.raidOccurrenceSync
    if type(sync) ~= "table" or sync.status ~= "AVAILABLE" or type(occurrence) ~= "table" then
        return false, "No validated scheduled occurrence preview is available."
    end
    local selected
    for _, candidate in ipairs(sync.occurrences or {}) do
        if candidate.raidTeamId == occurrence.raidTeamId and candidate.localDate == occurrence.localDate
            and candidate.snapshotHash == occurrence.snapshotHash then
            selected = candidate
            break
        end
    end
    if not selected or selected.status ~= "AVAILABLE" then
        return false, "The selected occurrence is unavailable or no longer current."
    end
    if not ns.IsValidRaidHistoryOccurrence(selected) then
        return false, "The scheduled occurrence preview is invalid; sync and review it again."
    end
    local now = GetServerTime()
    if not ns.RaidHistoryInteger(selected.scheduledAt, 0)
        or not ns.RaidHistoryInteger(selected.endsAt, selected.scheduledAt)
        or now + 7200 < selected.scheduledAt or now > selected.endsAt then
        return false, "Tracking can start within two hours before the scheduled start and until its planned end."
    end
    return ns.StartRaidHistoryRun("SCHEDULED", { occurrence = copy(selected) })
end

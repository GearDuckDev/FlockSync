local addonName, ns = ...

local state = { raids = {}, message = "Sync with the desktop app to load locked loot raids." }
local source, selectedId, confirmed, pinned

local function clone(value, seen)
    if type(value) ~= "table" then return value end
    seen = seen or {}
    if seen[value] then return seen[value] end
    local result = {}
    seen[value] = result
    for key, entry in pairs(value) do result[key] = clone(entry, seen) end
    return result
end

local function clear(message)
    state.raids, state.timestamp, state.message = {}, nil, message
    source, selectedId, confirmed = nil, nil, nil
end

local function selectedRaid()
    for _, raid in ipairs(state.raids) do
        if raid.snapshot.session.id == selectedId then return raid end
    end
end

function ns.RefreshLootSnapshots()
    local helper = FlockSyncHelperDB
    local guild = type(helper) == "table" and helper.authorizedCollectorGuild
    if not ns.IsPlayerOfficer() or type(guild) ~= "table"
        or helper.isAuthorizedOfficer ~= true or not ns.IsOwnGuild(guild) then
        clear("An authorized same-guild desktop sync and officer status are required.")
        pinned = nil
        return state
    end
    local stamp, loot = helper.serverTimestamp, helper.lootSync
    local resetAt = type(FlockSyncDB) == "table" and FlockSyncDB.databaseResetAt or nil
    resetAt = type(resetAt) == "number" and resetAt or 0
    if pinned and pinned.timestamp < resetAt then pinned = nil end
    if type(stamp) ~= "number" or stamp ~= math.floor(stamp) or stamp <= 0
        or stamp > GetServerTime() + 300
        or stamp < resetAt then
        clear("The desktop sync time is missing or invalid; sync again.")
    elseif type(loot) ~= "table" then
        clear("This server did not provide locked loot snapshots; update and sync again.")
    elseif loot.status == "UNAVAILABLE" then
        local reasons = {
            GUILD_IDENTITY_REQUIRED = "Guild identity is missing.",
            GUILD_MISMATCH = "Collector guild does not match the server.",
            SNAPSHOT_GUILD_UNKNOWN = "A locked raid has no guild binding; verify its guild, then reopen and relock.",
            SNAPSHOT_GUILD_MISMATCH = "A locked raid belongs to a different guild.",
        }
        clear("Locked loot unavailable: " .. (reasons[loot.reason] or "unknown server reason."))
    elseif loot.status ~= "AVAILABLE" or not ns.ValidateLootSnapshotRaids(loot.raids, guild.name) then
        clear("Invalid locked loot data; sync with a compatible server and desktop app.")
    else
        if source ~= helper or state.timestamp ~= stamp then
            state.raids = clone(loot.raids)
            state.timestamp = stamp
            source, confirmed = helper, nil
            if not selectedRaid() then selectedId = nil end
        end
        state.message = #state.raids == 0 and
            "No locked loot raids. In website Loot Drafts, lock a linked draft; then log out, desktop sync, and log in. A schedule alone is not a loot raid."
            or "Select a raid and confirm its sync time before use."
    end
    return state
end

function ns.GetLootSelection()
    ns.RefreshLootSnapshots()
    return selectedRaid(), confirmed == true, pinned ~= nil
end

function ns.ConfirmLootSelection(id, expectedSource, expectedTimestamp, expectedRevision)
    ns.RefreshLootSnapshots()
    if pinned or source ~= expectedSource or state.timestamp ~= expectedTimestamp then return false end
    for _, raid in ipairs(state.raids) do
        if raid.snapshot.session.id == id and raid.revision == expectedRevision then
            selectedId, confirmed = id, true
            return true
        end
    end
    return false
end

function ns.LootSelectionConfirmation(raid)
    ns.RefreshLootSnapshots()
    if pinned or not source or not raid then return nil end
    for _, current in ipairs(state.raids) do
        if current == raid then
            return { id = raid.snapshot.session.id, source = source,
                timestamp = state.timestamp, revision = raid.revision }
        end
    end
end

-- A future roll must use this copy until it finishes, not the refreshed selection.
function ns.BeginLootSnapshotRoll()
    local raid, isConfirmed = ns.GetLootSelection()
    if pinned or not raid or not isConfirmed then return nil end
    pinned = { raid = clone(raid), timestamp = state.timestamp, guild = ns.CurrentGuildName() }
    return pinned.raid
end

function ns.GetLootSnapshotRoll()
    ns.RefreshLootSnapshots()
    if pinned and pinned.guild == ns.CurrentGuildName() then return pinned.raid end
end

function ns.EndLootSnapshotRoll()
    pinned = nil
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:RegisterEvent("PLAYER_GUILD_UPDATE")
frame:RegisterEvent("GUILD_ROSTER_UPDATE")
frame:SetScript("OnEvent", function(_, event, unit)
    if ns.IsOwnGuildEvent(event, unit) then ns.RefreshLootSnapshots() end
end)

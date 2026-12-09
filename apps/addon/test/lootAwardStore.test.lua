local ui = assert(loadfile("apps/addon/test/helpers/ui.lua"))()
local ns, guild = {}, "Guild"
function GetServerTime() return 1000 end
function UnitGUID() return "Player-1-0001" end
ns.CurrentGuildName = function() return guild end
ns.IsOwnGuild = function(value) return type(value) == "table" and value.name == guild end
ns.IsPlayerOfficer = function() return true end
ns.IsOwnGuildEvent = function() return true end
for _, name in ipairs({ "LootSnapshotValidation", "LootRollRules", "LootAwardStore", "LootAwardReview" }) do
    assert(loadfile("apps/addon/FlockSync/" .. name .. ".lua"))("FlockSync", ns)
end
local raid = { revision = 2, snapshot = {
    guild = { name = "Guild", realm = "1" },
    session = { id = "raid", name = "Raid", instanceName = "Test", scheduledAt = 800,
        tiers = { { name = "First", picks = 1 } } },
    raidTeam = { id = "team", name = "Team" },
    characters = { { guid = "one", name = "One Person", realm = "1" } },
    softReserves = { { id = "pick", sessionId = "raid", characterGuid = "one",
        tierName = "First", itemId = 42, revision = 1 } },
    excludedSoftReserveIds = {}, hardReserves = {},
} }
local members = { one = { name = "One Person", online = true } }
FlockSyncDB = { databaseResetAt = 0, exportedAt = 500 }
FlockSyncHelperDB = { isAuthorizedOfficer = true, authorizedCollectorGuild = { name = "Guild", realm = "1" },
    serverTimestamp = 900, lootAwardSync = { status = "AVAILABLE", awards = {} } }
ns.GetLootSnapshotRoll = function() return raid end
local historyAwards = {}
ns.RecordRaidHistoryConfirmedAward = function(value)
    historyAwards[#historyAwards + 1] = value
    return true
end
local consumed = assert(ns.GetLootConsumedForRaid(raid))
local contest = assert(ns.CreateLootContest(raid, 42, members, consumed))
assert(ns.RecordLootContestRoll(contest, "one", 80, 1, 100, members))
assert(ns.CloseLootContestRoll(contest, members) and contest.status == "WINNER")
local ok, award = ns.StoreConfirmedLootAward(contest, "One Person")
assert(ok and award.reservationRevision == 1 and award.snapshotRevision == 2)
assert(FlockSyncDB.lootAwardQueues.Guild[1].id == award.id and FlockSyncDB.exportedAt == 1000)
assert(historyAwards[1] == award, "Confirmed reserve deliveries are forwarded to raid-history capture")
assert(consumed.pick and assert(ns.GetLootConsumedForRaid(raid)).pick, "Pending award consumes locally")
assert(not ns.StoreConfirmedLootAward(contest, "One Person"), "Delivery cannot be confirmed twice")
ui.fire("PLAYER_LOGIN")
assert(#FlockSyncDB.lootAwardQueues.Guild == 1, "Unacknowledged award remains queued")
FlockSyncHelperDB.lootAwardSync.awards = { {
    id = award.id, sessionId = award.sessionId, snapshotRevision = award.snapshotRevision,
    reservationId = award.reservationId, reservationRevision = 1, kind = award.kind, itemId = 999,
    recipientGuid = award.recipientGuid, recipientName = award.recipientName,
    controllerGuid = award.controllerGuid, timestamp = award.timestamp,
} }
ui.fire("PLAYER_LOGIN")
assert(#FlockSyncDB.lootAwardQueues.Guild == 1, "Conflicting acknowledgement cannot clear pending data")
FlockSyncHelperDB.lootAwardSync.awards = { award }
ui.fire("PLAYER_LOGIN")
assert(#FlockSyncDB.lootAwardQueues.Guild == 0, "Matching acknowledgement clears only accepted award")
assert(assert(ns.GetLootConsumedForRaid(raid)).pick, "Server award keeps the pick consumed")
raid.snapshot.softReserves[1].revision = 2
assert(not assert(ns.GetLootConsumedForRaid(raid)).pick, "A new pick revision is not consumed by an old award")
guild = "Other"
assert(not ns.GetLootConsumedForRaid(raid), "Other guilds cannot load awards")
guild = "Guild"
FlockSyncHelperDB.lootAwardSync = nil
assert(not ns.GetLootConsumedForRaid(raid), "Legacy server cannot silently clear consumed awards")
FlockSyncHelperDB.lootAwardSync = { status = "AVAILABLE", awards = {} }
FlockSyncDB.lootAwardQueues.Guild = "invalid"
assert(not ns.GetLootConsumedForRaid(raid), "Malformed local queue cannot be silently discarded")
assert(not ns.AcknowledgeLootAwards() and FlockSyncDB.lootAwardQueues.Guild == "invalid")
local full = {}
for index = 1, 1000 do
    local entry = {}
    for key, value in pairs(award) do entry[key] = value end
    entry.id = "queued-" .. index
    full[index] = entry
end
FlockSyncDB.lootAwardQueues.Guild = full
local nextContest = assert(ns.CreateLootContest(raid, 42, members, {}))
assert(ns.RecordLootContestRoll(nextContest, "one", 90, 1, 100, members))
assert(ns.CloseLootContestRoll(nextContest, members))
assert(not ns.StoreConfirmedLootAward(nextContest, "One Person") and nextContest.status == "WINNER",
    "A full queue must not confirm an award it cannot upload")
local old = {}
for key, value in pairs(award) do old[key] = value end
old.timestamp = 800
local fresh = {}
for key, value in pairs(award) do fresh[key] = value end
fresh.id, fresh.timestamp, fresh.reservationRevision = "New-Award", 950, 2
FlockSyncDB.lootAwardQueues = { Guild = { old, fresh }, Other = { old } }
FlockSyncDB.lootAwardReviewQueues = nil
assert(ns.QuarantineResetLootAwards(900))
assert(#FlockSyncDB.lootAwardQueues.Guild == 1 and FlockSyncDB.lootAwardQueues.Guild[1] == fresh)
assert(FlockSyncDB.lootAwardReviewQueues.Guild[1] == old)
assert(FlockSyncDB.lootAwardQueues.Other[1] == old and FlockSyncDB.lootAwardReviewQueues.Other == nil,
    "A reset must not move another guild's awards")
assert(ns.QuarantineResetLootAwards(900) and #FlockSyncDB.lootAwardReviewQueues.Guild == 1,
    "Repeated reset handling must not duplicate records")
local previous = FlockSyncDB.lootAwardQueues
FlockSyncDB.lootAwardQueues.Guild = "malformed"
assert(not ns.QuarantineResetLootAwards(1000) and FlockSyncDB.lootAwardQueues == previous,
    "Malformed queues must not cause partial movement or loss")
FlockSyncDB.lootAwardQueues.Guild = { fresh }
local output, originalPrint = {}, print
print = function(message) output[#output + 1] = message end
ns.ReviewLootAwards(1)
print = originalPrint
assert(#output == 4 and output[2]:find("Held for review") and output[3]:find("Pending upload"))
assert(not table.concat(output, " "):find("Other"), "Review must be limited to the current guild")
local popup
function StaticPopup_Show(_, _, _, data) popup = data end
ns.IsOnboarded = function() return true end
assert(loadfile("apps/addon/FlockSync/Slash.lua"))("FlockSync", ns)
ns.HandleSlashCommand("loot hold New-Award")
assert(popup and #FlockSyncDB.lootAwardQueues.Guild == 1, "Holding requires confirmation")
fresh.recipientName = "Changed Person"
StaticPopupDialogs.FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION.OnAccept(nil, popup)
assert(#FlockSyncDB.lootAwardQueues.Guild == 1, "A changed award must not be moved by an old confirmation")
fresh.recipientName = "One Person"
StaticPopupDialogs.FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION.OnAccept(nil, popup)
assert(#FlockSyncDB.lootAwardQueues.Guild == 0 and #FlockSyncDB.lootAwardReviewQueues.Guild == 2)
assert(assert(ns.GetLootConsumedForRaid(raid)).pick, "Held awards remain locally consumed")
ns.RequestLootAwardReviewAction("retry", fresh.id)
StaticPopupDialogs.FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION.OnAccept(nil, popup)
assert(#FlockSyncDB.lootAwardQueues.Guild == 1 and #FlockSyncDB.lootAwardReviewQueues.Guild == 1)
FlockSyncDB.databaseResetAt = 900
ns.RequestLootAwardReviewAction("retry", old.id)
StaticPopupDialogs.FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION.OnAccept(nil, popup)
assert(#FlockSyncDB.lootAwardReviewQueues.Guild == 1, "Pre-reset awards cannot be replayed")
ns.RequestLootAwardReviewAction("hold", fresh.id)
guild = "Other"
StaticPopupDialogs.FLOCKSYNC_LOOT_AWARD_REVIEW_ACTION.OnAccept(nil, popup)
assert(#FlockSyncDB.lootAwardQueues.Guild == 1, "Guild changes invalidate a pending confirmation")
guild = "Guild"
ns.CacheAddonReleases = function() end
ns.RegisterAccountCharacter = function() end
assert(loadfile("apps/addon/FlockSync/Snapshot.lua"))("FlockSync", ns)
FlockSyncDB = { databaseResetAt = 0, lootAwardQueues = { Guild = { old, fresh } } }
assert(ns.ApplyDatabaseReset(900))
assert(#FlockSyncDB.lootAwardReviewQueues.Guild == 1 and FlockSyncDB.lootAwardReviewQueues.Guild[1] == old)
assert(#FlockSyncDB.lootAwardQueues.Guild == 1 and FlockSyncDB.lootAwardQueues.Guild[1] == fresh)
guild = nil
FlockSyncDB = { databaseResetAt = 0, lootAwardQueues = { Guild = { old }, Other = { old } } }
assert(ns.ApplyDatabaseReset(900) and FlockSyncDB.lootAwardReviewQueues == nil)
FlockSyncHelperDB.databaseResetAt, FlockSyncHelperDB.serverTimestamp = 900, 1000
guild = "Guild"
ui.fire("PLAYER_GUILD_UPDATE", "player")
assert(FlockSyncDB.lootAwardReviewQueues.Guild[1] == old, "Guild event completes a deferred reset")
assert(FlockSyncDB.lootAwardQueues.Other[1] == old, "Deferred recovery preserves other guilds")
print("Offline loot award persistence and acknowledgement regressions passed")

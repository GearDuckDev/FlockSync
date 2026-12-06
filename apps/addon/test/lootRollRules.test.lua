local ns = {}
for _, name in ipairs({ "LootSnapshotValidation", "LootRollRules" }) do
    assert(loadfile("apps/addon/FlockSync/" .. name .. ".lua"))("FlockSync", ns)
end

local function raid()
    return { revision = 1, snapshot = {
        guild = { name = "Guild", realm = "1" },
        session = { id = "raid", name = "Raid", instanceName = "Test", scheduledAt = 100,
            tiers = { { name = "First", picks = 1 }, { name = "Second", picks = 2 } } },
        raidTeam = { id = "team", name = "Team" },
        characters = {
            { guid = "a", name = "Alpha Person", realm = "1" },
            { guid = "b", name = "Beta Person", realm = "1" },
            { guid = "c", name = "Gamma Person", realm = "1" },
        },
        softReserves = {
            { id = "a-pick", sessionId = "raid", characterGuid = "a", tierName = "First", itemId = 42 },
            { id = "b-pick", sessionId = "raid", characterGuid = "b", tierName = "First", itemId = 42 },
            { id = "c-pick", sessionId = "raid", characterGuid = "c", tierName = "Second", itemId = 42 },
        },
        excludedSoftReserveIds = {}, hardReserves = {},
    } }
end
local function members()
    return {
        a = { name = "Alpha Person", online = true },
        b = { name = "Beta Person", online = true },
        c = { name = "Gamma Person", online = true },
    }
end
local function start(snapshot, roster, consumed)
    return assert(ns.CreateLootContest(snapshot or raid(), 42, roster or members(), consumed or {}))
end

local roster, contest = members(), start()
assert(contest.status == "OPEN" and contest.tierIndex == 1)
assert(not ns.ConfirmLootContestDelivery(contest), "No reservation is consumed before a winner")
assert(not ns.RecordLootContestRoll(contest, "c", 100, 1, 100, roster), "Lower tiers cannot compete")
assert(not ns.RecordLootContestRoll(contest, "a", 100, 1, 99, roster), "Wrong range rejected")
assert(ns.RecordLootContestRoll(contest, "a", 30, 1, 100, roster))
assert(not ns.RecordLootContestRoll(contest, "a", 99, 1, 100, roster), "First valid roll counts")
assert(ns.RecordLootContestRoll(contest, "b", 31, 1, 100, roster))
assert(ns.CloseLootContestRoll(contest, roster))
assert(contest.status == "WINNER" and contest.winnerGuid == "b"
    and contest.reservationId == "b-pick" and contest.winningRoll == 31)
assert(not contest.consumed["b-pick"], "A suggested winner does not consume a pick")
assert(ns.ConfirmLootContestDelivery(contest))
assert(contest.status == "CONFIRMED" and contest.consumed["b-pick"])
assert(not ns.ConfirmLootContestDelivery(contest), "An award cannot be confirmed twice")
local nextContest = start(nil, roster, contest.consumed)
assert(not nextContest.eligible.b and nextContest.eligible.a,
    "A confirmed pick is unavailable immediately to the controller")
assert(not ns.RecordLootContestRoll(contest, "a", 100, 1, 100, roster), "Late rolls rejected")

contest = start()
assert(ns.CloseLootContestRoll(contest, roster))
assert(contest.status == "OPEN" and contest.tierIndex == 2, "Empty tier advances")
assert(ns.CloseLootContestRoll(contest, roster))
assert(contest.status == "FALLBACK", "Unreserved fallback requires officer decision")
roster.a.online, roster.b.online = false, false
contest = start(nil, roster)
assert(contest.tierIndex == 2, "Offline players cannot keep higher tier open")
roster = members()
contest = start(nil, roster, { ["a-pick"] = true, ["b-pick"] = true })
assert(contest.tierIndex == 2, "Consumed picks cannot compete again")
local data = raid()
data.snapshot.excludedSoftReserveIds = { "a-pick", "b-pick" }
contest = start(data)
assert(contest.tierIndex == 2, "Excluded picks cannot compete")

contest = start()
assert(ns.RecordLootContestRoll(contest, "a", 87, 1, 100, roster))
assert(ns.RecordLootContestRoll(contest, "b", 87, 1, 100, roster))
assert(ns.CloseLootContestRoll(contest, roster) and contest.status == "TIE")
assert(not ns.RecordLootContestRoll(contest, "c", 99, 1, 100, roster), "Ties stay within tied group")
assert(ns.RecordLootContestRoll(contest, "a", 90, 1, 100, roster))
assert(ns.RecordLootContestRoll(contest, "b", 10, 1, 100, roster))
assert(ns.CloseLootContestRoll(contest, roster))
assert(contest.status == "WINNER" and contest.winnerGuid == "a")
contest = start()
assert(ns.RecordLootContestRoll(contest, "a", 50, 1, 100, roster))
assert(ns.RecordLootContestRoll(contest, "b", 50, 1, 100, roster))
assert(ns.CloseLootContestRoll(contest, roster) and contest.status == "TIE")
assert(ns.CloseLootContestRoll(contest, roster) and contest.status == "BLOCKED",
    "An empty tied reroll requires officer resolution")
contest = start()
assert(ns.RecordLootContestRoll(contest, "a", 100, 1, 100, roster))
roster.a.online = false
assert(ns.CloseLootContestRoll(contest, roster) and contest.tierIndex == 2,
    "A departed player cannot win")

data, roster = raid(), members()
data.snapshot.hardReserves = { { id = "hard", sessionId = "raid", itemId = 42,
    recipient = { kind = "ROSTER", characterGuid = "a", name = "Alpha Person", realm = "1" } } }
contest = start(data, roster)
assert(contest.status == "WINNER" and contest.kind == "HARD" and contest.reservationId == "hard")
assert(ns.ConfirmLootContestDelivery(contest))
assert(start(data, roster, contest.consumed).status == "OPEN",
    "A confirmed hard reserve is unavailable immediately")
local conflicting = start(data, roster)
conflicting.consumed.hard = true
assert(not ns.ConfirmLootContestDelivery(conflicting), "Previously consumed awards must not be confirmed")
roster.a.online = false
contest = start(data, roster)
assert(contest.status == "OPEN" and contest.tierIndex == 1, "Absent hard reserve is skipped")
roster.a.online = true
contest = start(data, roster, { hard = true })
assert(contest.status == "OPEN", "Consumed hard reserve is skipped")
data.snapshot.hardReserves[1].recipient = { kind = "GUEST", name = "Alpha Person" }
contest = start(data, roster)
assert(contest.status == "WINNER" and contest.winnerGuid == "a")
roster.other = { name = "ALPHA PERSON", online = true }
contest = start(data, roster)
assert(contest.status == "BLOCKED", "Ambiguous guest names cannot choose a recipient")
data = raid()
data.snapshot.softReserves[3].characterGuid = "a"
assert(not ns.CreateLootContest(data, 42, members(), {}), "Duplicate picks are rejected")
data = raid()
data.snapshot.softReserves[1].characterGuid = "unknown"
assert(not ns.CreateLootContest(data, 42, members(), {}), "Unknown picked characters are rejected")
assert(not ns.CreateLootContest(raid(), 0, members(), {}), "Invalid item IDs are rejected")
print("Loot roll rule regressions passed")

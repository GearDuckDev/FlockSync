local ns = {}
assert(loadfile("apps/addon/FlockSync/LootRollAdapter.lua"))("FlockSync", ns)

RANDOM_ROLL_RESULT = "%s rolls %d (%d-%d)"
assert(ns.CanReadNativeLootRolls())
local roll = assert(ns.ParseNativeLootRoll("Alpha Person-Realm rolls 87 (1-100)"))
assert(roll.name == "Alpha Person-Realm" and roll.value == 87 and roll.low == 1 and roll.high == 100)
assert(not ns.ParseNativeLootRoll("Alpha Person rolls 87 (1-100) trailing"))
RANDOM_ROLL_RESULT = "%2$d scored by %1$s [%3$d to %4$d]"
roll = assert(ns.ParseNativeLootRoll("42 scored by Alpha Person [1 to 100]"))
assert(roll.name == "Alpha Person" and roll.value == 42 and roll.high == 100)
RANDOM_ROLL_RESULT = "%s rolled %d and %d"
assert(not ns.CanReadNativeLootRolls(), "Unknown or incomplete formats must fail closed")
RANDOM_ROLL_RESULT = "%1$s rolls %d (%3$d-%4$d)"
assert(not ns.CanReadNativeLootRolls(), "Mixed positional formats must fail closed")
RANDOM_ROLL_RESULT = "%s%d (%d-%d)"
assert(not ns.CanReadNativeLootRolls(), "Adjacent captures are ambiguous")
RANDOM_ROLL_RESULT = "%s rolls %d (%d-%d)"

local data = {
    { guid = "one", name = "Alpha Person-RealmA", online = true },
    { guid = "two", name = "Alpha Person-RealmB", online = true },
    { guid = "three", name = "Beta Person-RealmA", online = false },
}
function IsInRaid() return true end
function GetNumGroupMembers() return #data end
local function entry(unit) return data[tonumber(unit:match("%d+"))] end
function UnitGUID(unit) return entry(unit).guid end
function GetUnitName(unit) return entry(unit).name end
function UnitIsConnected(unit) return entry(unit).online end
local members = assert(ns.ReadLootRaidMembers())
assert(members.one.name == "Alpha Person" and members.three.online == false)
assert(ns.FindLootRoller("Alpha Person-RealmA", members) == "one")
local guid, reason = ns.FindLootRoller("Alpha Person", members)
assert(not guid and reason:find("multiple"))
assert(ns.FindLootRoller("Beta Person", members) == "three")
data[1].name = "Alpha Person"
members = assert(ns.ReadLootRaidMembers())
assert(not ns.FindLootRoller("Alpha Person", members),
    "An exact unqualified name must not hide another matching realm")
data[1].guid = nil
assert(not ns.ReadLootRaidMembers(), "An incomplete roster cannot be treated as absence")
data[1].guid = "one"
function IsInRaid() return false end
assert(not ns.ReadLootRaidMembers(), "A party is not a raid")
local secret = {}
function issecretvalue(value) return value == secret end
function IsInRaid() return secret end
assert(not ns.IsReadableLootRaid(), "Secret raid state must not be used")
local _, errorMessage = ns.ParseNativeLootRoll(secret)
assert(errorMessage and errorMessage:find("unreadable"))
RANDOM_ROLL_RESULT = secret
assert(not ns.CanReadNativeLootRolls())
print("Native roll format and raid identity regressions passed")

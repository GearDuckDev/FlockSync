local net = assert(loadfile("apps/addon/test/helpers/killObservationNetwork.lua"))()
local member = net:client("Member One", "Player-1-P1", 5)
local peer = net:client("Member Two", "Player-1-P2", 5)
local item = net:addTarget(member, "Enemy Player")
net:addTarget(peer, "Enemy Player")
local target = { name = "Enemy Player", realm = "1" }
member.units.target = { name = target.name, guid = "Player-1-E", enemy = true, player = true }
member:fire("PLAYER_TARGET_CHANGED")
member:fire("PARTY_KILL", peer.guid, "Player-1-E")
assert(not member.ns.KillPersonalRecord(target), "A party member's killing blow is not my victory")
member:fire("PARTY_KILL", member.guid, "Player-1-E")
member:fire("PARTY_KILL", member.guid, "Player-1-E")
assert(member.ns.KillPersonalRecord(target).wins == 1, "Proven local victories count once")
net:drain()
local verifiedCount = #member.ns.KillObservationRows(item, true)
assert(not peer.ns.KillPersonalRecord(target), "Guild battle reports cannot change personal totals")
for _, message in ipairs(net.sent) do
    assert(not message.chunk:find("pvpRecords", 1, true) and not message.chunk:find("lastWinAt", 1, true))
end
local current = member.units.player
member.units.player = { name = "Alt Player", guid = "Player-1-ALT", player = true, enemy = false }
assert(not member.ns.KillPersonalRecord(target), "Each character has separate records")
member.units.player = current
assert(member.ns.KillPersonalRecord(target).wins == 1, "Returning to the main preserves its record")

local function prompt(client)
    for _, widget in ipairs(client.widgets) do
        if widget.request and widget.shown then return widget end
    end
end
member:fire("PLAYER_REGEN_DISABLED")
member:fire("UNIT_TARGET", "target")
net.now = net.now + 20
member.units.target.dead = true
member:fire("UNIT_HEALTH", "target")
net:drain()
local win = assert(prompt(member), "A recently engaged listed enemy's death offers confirmation")
assert(win.request.kind == "KILL")
assert(member.ns.KillPersonalRecord(target).wins == 1, "Seeing a death does not guess credit")
win.rows[1].record.OnClick()
assert(member.ns.KillPersonalRecord(target).wins == 2)
assert(member.ns.KillPersonalText(target) == "Personal: 2W / 0L (100% wins)")
assert(member.ns.KillPersonalText({ name = target.name, realm = "Legacy Realm" })
    == member.ns.KillPersonalText(target), "Legacy label entries display their name-matched personal record")
assert(#member.ns.KillObservationRows(item, true) == verifiedCount,
    "Confirmed uncertain wins are private, not shared battle evidence")
member:fire("PLAYER_REGEN_ENABLED")
member.env.C_DeathRecap = {
    GetRecapLink = function() return "death:5" end,
    GetRecapEvents = function() return { { timestamp = math.floor(net.now), overkill = 0,
        sourceGUID = "Player-1-E", destGUID = member.guid, hideCaster = false } } end,
}
assert(member.ns.RecordKillDeathRecap("4", math.floor(net.now)))
assert(member.ns.KillPersonalText(target) == "Personal: 2W / 1L (67% wins)",
    "Personal win rate divides wins by all confirmed results and rounds to the nearest percent")

local killer = net:client("Victim Player", "Player-1-V", 5)
killer.units.target = { name = "New", fullName = "New Killer-OtherRealm", guid = "Player-1-K",
    enemy = true, player = true }
killer:fire("PLAYER_TARGET_CHANGED")
killer.env.C_DeathRecap = {
    GetRecapLink = function() return "death:7" end,
    GetRecapEvents = function() return { { timestamp = math.floor(net.now), overkill = 0,
        sourceGUID = "Player-1-K", destGUID = "Player-1-V", hideCaster = false } } end,
}
assert(killer.ns.RecordKillDeathRecap("6", math.floor(net.now)))
local loss = assert(prompt(killer), "A proven, unlisted killer offers a personal add")
assert(loss.request.verified and #killer.ns.KillEntries() == 0, "The prompt never adds automatically")
assert(loss.rows[1].guild.shown and loss.rows[1].personal.shown and not loss.rows[1].record.shown,
    "Unlisted killers offer a guild or personal-only choice")
loss.rows[1].personal.OnClick()
local newTarget = { name = "New Killer", realm = "1" }
assert(killer.ns.KillEntries()[1].entry.name == "New Killer",
    "Death adds store the surname even though Forever's UnitName returns only the first name")
assert(killer.ns.KillMatch(newTarget.name, newTarget.realm).destination == "personal")
assert(killer.ns.KillPersonalRecord(newTarget).losses == 1)
assert(next(killer.ns.KillStore("shared")) == nil, "Personal only never publishes a guild target")
assert(not killer.ns.RecordKillDeathRecap("6", math.floor(net.now)), "The same recap cannot re-prompt")
killer.ns.ClearKillResultPrompts()
killer.instance = "pvp"
killer.ns.ShowKillResultPrompt("DEATH", { newTarget }, true, math.floor(net.now))
assert(not prompt(killer), "Battlegrounds suppress death/add prompts")
killer.instance = "arena"
killer.ns.ShowKillResultPrompt("DEATH", { newTarget }, false, math.floor(net.now))
assert(not prompt(killer), "Arenas suppress death/add prompts")
killer.instance = nil
killer:fire("PLAYER_ENTERING_WORLD")
net:drain()
killer.env.C_DeathRecap = nil
killer:fire("PLAYER_REGEN_DISABLED")
killer:fire("UNIT_TARGET", "target")
killer:fire("PLAYER_DEAD")
net:drain()
loss = assert(prompt(killer), "Missing recap evidence offers an explicitly unverified recent opponent")
assert(not loss.request.verified and killer.ns.KillPersonalRecord(newTarget).losses == 1)
loss:Hide()
assert(killer.ns.KillPersonalRecord(newTarget).losses == 1, "Skipping uncertain results changes nothing")
killer:fire("PLAYER_REGEN_ENABLED")
killer:fire("PLAYER_ENTERING_WORLD")
net:drain()
killer:fire("PLAYER_DEAD")
net:drain()
assert(not prompt(killer), "A death without recent PvP engagement is not attributed to a nearby player")

local victim = net:client("Guild Victim", "Player-1-GV", 5)
net:drain()
victim.units.target = { name = "Shared", fullName = "Shared Killer", guid = "Player-1-SK", enemy = true, player = true }
victim:fire("PLAYER_TARGET_CHANGED")
victim.env.C_DeathRecap = {
    GetRecapLink = function() return "death:9" end,
    GetRecapEvents = function() return { { timestamp = math.floor(net.now), overkill = 0,
        sourceGUID = "Player-1-SK", destGUID = "Player-1-GV", hideCaster = false } } end,
}
assert(victim.ns.RecordKillDeathRecap("8", math.floor(net.now)))
local guildLoss = assert(prompt(victim))
assert(guildLoss.rows[1].guild.enabled, "Guild members can add a killer to the guild list")
guildLoss.rows[1].guild.OnClick()
local sharedKiller = victim.ns.KillStore("shared")["1\031shared killer"]
assert(sharedKiller and sharedKiller.sharedLive and sharedKiller.name == "Shared Killer",
    "Add to guild shares the killer's full name with the guild")
assert(victim.ns.KillStore("personal")["1\031shared killer"] == nil, "Add to guild does not also add a personal copy")
assert(victim.ns.KillPersonalRecord({ name = "Shared Killer", realm = "1" }).losses == 1)

net.now = net.now + 2
local sharedItem = { key = "1\031shared killer", destination = "shared", entry = sharedKiller }
assert(victim.ns.UpdateKillTarget(sharedItem, "", true, true), "Editing can add an existing guild target to Personal")
assert(victim.ns.KillStore("personal")["1\031shared killer"], "Ticking Personal on an existing entry adds it")
assert(not victim.ns.UpdateKillTarget(sharedItem, "", false, false), "At least one list must stay ticked")
net.now = net.now + 2
local personalItem = { key = "1\031new killer", destination = "personal",
    entry = killer.ns.KillStore("personal")["1\031new killer"] }
assert(killer.ns.UpdateKillTarget(personalItem, "Camps flight paths", true, true),
    "Ticking Guild Shared on a death-prompt personal entry shares it")
local promoted = killer.ns.KillStore("shared")["1\031new killer"]
assert(promoted and promoted.sharedLive and promoted.note == "Camps flight paths")
assert(personalItem.entry.note == "Camps flight paths", "The reason updates on lists that stay ticked")
net.now = net.now + 2
assert(killer.ns.UpdateKillTarget(personalItem, "Camps flight paths", true, false))
assert(killer.ns.KillStore("personal")["1\031new killer"].deleted, "Unticking Personal removes only the personal copy")
assert(not killer.ns.KillStore("shared")["1\031new killer"].deleted)
print("Per-character personal results, privacy, attribution, confirmation, death adds and battleground exclusions: passed")

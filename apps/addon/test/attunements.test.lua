-- Attunement chain scanning: verified quest IDs, flag detection, and tier
-- inference (a flagged or in-log later quest proves earlier steps complete).
local ns = {}
local faction = "Alliance"
local completedQuests, questLog = {}, {}
function UnitFactionGroup() return faction end
function GetServerTime() return 1000 end
C_QuestLog = {
    IsQuestFlaggedCompleted = function(questId) return completedQuests[questId] == true end,
    IsOnQuest = function(questId) return questLog[questId] == true end,
}
assert(loadfile("apps/addon/FlockSync/Attunements.lua"))("FlockSync", ns)

local function chainById(chains, chainId)
    for _, chain in ipairs(chains) do
        if chain.chainId == chainId then return chain end
    end
    error("missing chain " .. chainId)
end
local function completedCount(chain)
    local count = 0
    for _, step in ipairs(chain.steps) do
        if step.completed then count = count + 1 end
    end
    return count
end

-- Nothing done yet: every chain reports zero progress.
local onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(#onyxia.steps == 16, "Alliance Onyxia chain must track all 16 quests")
assert(completedCount(onyxia) == 0 and not onyxia.isFullyAttuned, "Fresh character must show no progress")

-- Real Alliance chain quest IDs must be the tracked ones (regression for the
-- old data that mixed in Horde/unrelated quest IDs 4903/4904).
for _, questId in ipairs({ 4182, 4183, 4184, 4185, 4186, 4223, 4224, 4241,
    4242, 4264, 4282, 4322, 6402, 6403, 6501, 6502 }) do
    assert(ns.IsAttunementQuest(questId), "Alliance Onyxia quest must be tracked: " .. questId)
end
assert(not ns.IsAttunementQuest(4904), "Quest 4904 is not part of any chain")

-- Completing the whole Alliance chain marks the character fully attuned.
for _, step in ipairs(onyxia.steps) do completedQuests[step.questId] = true end
onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(onyxia.isFullyAttuned and completedCount(onyxia) == 16, "Flagged full chain must be fully attuned")

completedQuests = { [6502] = true }
onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(onyxia.isFullyAttuned and completedCount(onyxia) == 16,
    "Completing the final Alliance quest must prove earlier steps")

-- Tier inference: only a late quest flagged implies all earlier steps done.
completedQuests = {}
completedQuests[6403] = true -- The Great Masquerade (step 14)
onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(completedCount(onyxia) == 14, "Flagged step 14 must prove steps 1-13")
assert(not onyxia.isFullyAttuned, "Steps 15-16 remain outstanding")

-- Being ON a quest proves earlier tiers without completing the quest itself.
completedQuests = {}
questLog[6502] = true -- Drakefire Amulet in the quest log
onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(completedCount(onyxia) == 15, "In-log final quest must prove steps 1-15")
assert(not onyxia.steps[16].completed and not onyxia.isFullyAttuned, "Final quest is not complete yet")

-- Horde parallel Test of Skulls trio: one flagged skull must not complete the
-- other two, but proves everything before the trio.
faction, completedQuests, questLog = "Horde", {}, {}
completedQuests[6583] = true -- The Test of Skulls, Somnus
onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(#onyxia.steps == 14, "Horde Onyxia chain must track all 14 quests")
local byQuest = {}
for _, step in ipairs(onyxia.steps) do byQuest[step.questId] = step end
assert(byQuest[6570].completed, "Emberstrife precedes the trio and must be proven")
assert(byQuest[6583].completed, "Flagged skull quest is complete")
assert(not byQuest[6582].completed and not byQuest[6584].completed,
    "Parallel skull quests must not be inferred from a sibling")

completedQuests = { [6602] = true }
onyxia = chainById(ns.ScanAttunements(), "ONYXIA")
assert(onyxia.isFullyAttuned and completedCount(onyxia) == 14,
    "Completing the final Horde quest must prove the parallel quests")

-- Molten Core accepts either same-named faction variant quest ID.
completedQuests, questLog = { [7848] = true }, {}
local mc = chainById(ns.ScanAttunements(), "MC")
assert(mc.isFullyAttuned, "Horde MC must accept the alternate quest ID 7848")
faction, completedQuests = "Alliance", { [7487] = true }
mc = chainById(ns.ScanAttunements(), "MC")
assert(mc.isFullyAttuned, "Alliance MC must accept the alternate quest ID 7487")

-- Clients without quest APIs must degrade to no progress, not errors.
C_QuestLog = nil
local chains = ns.ScanAttunements()
assert(not chainById(chains, "BWL").isFullyAttuned, "Missing quest APIs must degrade safely")

print("attunements.test.lua passed")

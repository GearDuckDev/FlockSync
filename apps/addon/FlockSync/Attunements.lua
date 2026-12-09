local addonName, ns = ...

-- Quest chains use classic quest IDs; verify them on the Forever client.
-- `tier` expresses prerequisite depth: steps sharing a tier can be finished in any
-- order, while starting or finishing any step proves every lower tier is complete.
-- `anyOf` lists alternate quest IDs that satisfy the same step (faction variants).
local function step(tier, questId, name, anyOf)
    return { tier = tier, questId = questId, name = name, anyOf = anyOf }
end

local CHAINS = {
    {
        chainId = "ONYXIA",
        name = "Onyxia's Lair",
        steps = {
            Alliance = {
                step(1, 4182, "Dragonkin Menace"),
                step(2, 4183, "The True Masters"),
                step(3, 4184, "The True Masters"),
                step(4, 4185, "The True Masters"),
                step(5, 4186, "The True Masters"),
                step(6, 4223, "The True Masters"),
                step(7, 4224, "The True Masters"),
                step(8, 4241, "Marshal Windsor"),
                step(9, 4242, "Abandoned Hope"),
                step(10, 4264, "A Crumpled Up Note"),
                step(11, 4282, "A Shred of Hope"),
                step(12, 4322, "Jail Break!"),
                step(13, 6402, "Stormwind Rendezvous"),
                step(14, 6403, "The Great Masquerade"),
                step(15, 6501, "The Dragon's Eye"),
                step(16, 6502, "Drakefire Amulet"),
            },
            Horde = {
                step(1, 4903, "Warlord's Command"),
                step(2, 4941, "Eitrigg's Wisdom"),
                step(3, 4974, "For The Horde!"),
                step(4, 6566, "What the Wind Carries"),
                step(5, 6567, "The Champion of the Horde"),
                step(6, 6568, "The Testament of Rexxar"),
                step(7, 6569, "Oculus Illusions"),
                step(8, 6570, "Emberstrife"),
                step(9, 6582, "The Test of Skulls, Scryer"),
                step(9, 6583, "The Test of Skulls, Somnus"),
                step(9, 6584, "The Test of Skulls, Chronalis"),
                step(10, 6585, "The Test of Skulls, Axtroz"),
                step(11, 6601, "Ascension..."),
                step(12, 6602, "Blood of the Black Dragon Champion"),
            },
        },
    },
    {
        chainId = "MC",
        name = "Molten Core",
        steps = {
            -- Two same-named quest IDs exist; accept either so no faction or
            -- server-side variant is missed.
            Alliance = { step(1, 7848, "Attunement to the Core", { 7487 }) },
            Horde = { step(1, 7487, "Attunement to the Core", { 7848 }) },
        },
    },
    {
        chainId = "BWL",
        name = "Blackwing Lair",
        steps = {
            Alliance = { step(1, 7761, "Blackhand's Command") },
            Horde = { step(1, 7761, "Blackhand's Command") },
        },
    },
}

local TRACKED_QUESTS = {}
for _, chain in ipairs(CHAINS) do
    for _, steps in pairs(chain.steps) do
        for _, entry in ipairs(steps) do
            TRACKED_QUESTS[entry.questId] = true
            for _, questId in ipairs(entry.anyOf or {}) do
                TRACKED_QUESTS[questId] = true
            end
        end
    end
end

function ns.IsAttunementQuest(questId)
    return type(questId) == "number" and TRACKED_QUESTS[questId] == true
end

local function questDone(questId)
    if C_QuestLog and C_QuestLog.IsQuestFlaggedCompleted then
        return C_QuestLog.IsQuestFlaggedCompleted(questId) == true
    end
    if IsQuestFlaggedCompleted then
        return IsQuestFlaggedCompleted(questId) == true
    end
    return false
end

local function questInLog(questId)
    if C_QuestLog and C_QuestLog.IsOnQuest then
        return C_QuestLog.IsOnQuest(questId) == true
    end
    return false
end

local function matchesStep(entry, check)
    if check(entry.questId) then
        return true
    end
    for _, questId in ipairs(entry.anyOf or {}) do
        if check(questId) then
            return true
        end
    end
    return false
end

local function scanChain(defs)
    local flagged = {}
    -- Every tier at or below provenTier is complete even when individual quest
    -- flags are missing, because a later quest was flagged or is in the log.
    local provenTier = 0
    for index, entry in ipairs(defs) do
        flagged[index] = matchesStep(entry, questDone)
        if (flagged[index] or matchesStep(entry, questInLog))
            and entry.tier - 1 > provenTier then
            provenTier = entry.tier - 1
        end
    end
    local steps = {}
    local allDone = true
    for index, entry in ipairs(defs) do
        local completed = flagged[index] or entry.tier <= provenTier
        allDone = allDone and completed
        steps[index] = {
            stepId = index,
            questId = entry.questId,
            name = entry.name,
            completed = completed,
        }
    end
    return steps, allDone
end

function ns.ScanAttunements()
    local faction = UnitFactionGroup and UnitFactionGroup("player") or nil
    if faction ~= "Alliance" and faction ~= "Horde" then
        faction = "Alliance"
    end
    local timestamp = GetServerTime()
    local result = {}
    for _, chain in ipairs(CHAINS) do
        local steps, allDone = scanChain(chain.steps[faction])
        result[#result + 1] = {
            chainId = chain.chainId,
            name = chain.name,
            steps = steps,
            isFullyAttuned = allDone,
            updatedAt = timestamp,
        }
    end
    return result
end

-- Newest chain timestamp stands in for the whole list's epoch when merging.
function ns.AttunementsEpoch(chains)
    local newest = 0
    if type(chains) == "table" then
        for _, chain in ipairs(chains) do
            if type(chain) == "table" and type(chain.updatedAt) == "number"
                and chain.updatedAt > newest then
                newest = chain.updatedAt
            end
        end
    end
    return newest
end

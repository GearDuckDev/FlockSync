local addonName, ns = ...

local function say(text)
    print("|cff00c0ffFlockSync:|r " .. text)
end

local HELP = {
    { "/fs", "Open/close the FlockSync window (raids, crafters, LFG, professions)" },
    { "/fs options | config | setup", "Open FlockSync options" },
    { "/fs role | main", "Set this character's role/off-spec and your account Main" },
    { "/fs prof", "Professions & Gear Goals" },
    { "/fs craft", "Guild Crafter Search" },
    { "/fs raid | schedule", "Your raid schedule" },
    { "/fs loot", "Select a locked raid and manage loot rolls (officers)" },
    { "/fs loot review [page]", "Review local pending and pre-reset loot awards (officers)" },
    { "/fs loot hold | retry <award ID>", "Hold or retry a local loot award after officer review" },
    { "/fs kill | kill add [player name]", "View kill lists or add a target (local preview)" },
    { "/fs killoptions", "Enable Kill List and configure your personal list" },
    { "/fs availability", "Set timezone, days and hours for group play" },
    { "/fs minimap", "Show/hide the minimap button" },
    { "/fs debug officer [off]", "Force Officer Mode for this session (testing)" },
    { "/fs help", "Show this list" },
}

local function printHelp()
    local chat = DEFAULT_CHAT_FRAME
    local function line(text)
        if chat then
            chat:AddMessage(text)
        else
            print(text)
        end
    end
    line("|cff00c0ffFlockSync commands:|r")
    for _, entry in ipairs(HELP) do
        line("  |cffffd100" .. entry[1] .. "|r - " .. entry[2])
    end
end

-- Session-only: never saved, so a /reload or relog clears it.
local function setDebugOfficer(enabled)
    ns.debugOfficerOverride = enabled or nil
    ns.RefreshOfficerStatus()
    say(enabled and "Debug officer override ON for this session (/fs debug officer off to disable)."
        or "Debug officer override OFF.")
end

local function openOptions()
    ns.OpenOptions()
end

local function openRole()
    ns.OpenOptions("role")
end

local function openSchedule()
    ns.OpenFeatures("schedule")
end

local ROUTES = {
    [""] = function() ns.ToggleFeatures() end,
    options = openOptions,
    config = openOptions,
    setup = openOptions,
    role = openRole,
    main = openRole,
    prof = function() ns.OpenFeatures("professions") end,
    craft = function() ns.OpenFeatures("crafters") end,
    raid = openSchedule,
    schedule = openSchedule,
    loot = function() ns.OpenFeatures("loot") end,
    killoptions = function() ns.OpenOptions("killlist") end,
    availability = function() ns.OpenOptions("availability") end,
    help = printHelp,
    minimap = function()
        ns.SetConfigToggle("showMinimap", not ns.IsEnabled("showMinimap"))
    end,
}

function ns.HandleSlashCommand(msg)
    local words = {}
    for word in string.gmatch(string.lower(msg or ""), "%S+") do
        words[#words + 1] = word
    end
    -- Until the walkthrough is finished, every command opens it.
    if not ns.IsOnboarded() then
        ns.OpenWalkthrough()
        return
    end
    local command = words[1] or ""
    if command == "loot" and words[2] == "review" then
        ns.ReviewLootAwards(words[3])
        return
    end
    if command == "loot" and (words[2] == "hold" or words[2] == "retry") then
        local id = (msg or ""):match("^%s*%S+%s+%S+%s+(%S+)%s*$")
        ns.RequestLootAwardReviewAction(words[2], id)
        return
    end
    if command == "kill" then
        ns.KillSlash((msg or ""):match("^%s*%S+%s*(.-)%s*$") or "")
        return
    end
    if command == "debug" then
        if words[2] == "officer" then
            setDebugOfficer(words[3] ~= "off")
        else
            say("Usage: /fs debug officer [off]")
        end
        return
    end
    local route = ROUTES[command]
    if route then
        route()
    else
        say("Unknown command '" .. command .. "'.")
        printHelp()
    end
end

SLASH_FLOCKSYNC1 = "/flocksync"
SLASH_FLOCKSYNC2 = "/fs"
SlashCmdList.FLOCKSYNC = ns.HandleSlashCommand

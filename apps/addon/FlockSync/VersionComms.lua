local addonName, ns = ...

local PREFIX = "FLOCKVER"
local RESPONSE_COOLDOWN = 15
local announcedGuild, pendingGuild, pendingResponse
local lastResponseAt = 0

local function send(kind, guild)
    local version = ns.GetAddonVersion()
    if not ns.IsOnboarded() or ns.CurrentGuildName() ~= guild
        or not ns.AddonVersionAtLeast(version, version) then return end
    local message = kind .. "|" .. version .. "|" .. guild
    if #message > 250 then
        print("FlockSync: Guild version check skipped because the message is too long.")
        return
    end
    C_ChatInfo.SendAddonMessage(PREFIX, message, "GUILD")
end

function ns.StartVersionExchange()
    if not ns.IsOnboarded() then return end
    ns.WithGuildName(function(guild)
        if announcedGuild == guild or pendingGuild == guild then return end
        pendingGuild = guild
        C_Timer.After(5, function()
            if pendingGuild ~= guild then return end
            pendingGuild = nil
            if not ns.IsOnboarded() or ns.CurrentGuildName() ~= guild then return end
            announcedGuild = guild
            send("Q", guild)
        end)
    end)
end

local function scheduleResponse(guild)
    if pendingResponse then return end
    local response = { guild = guild }
    pendingResponse = response
    local delay = math.max(2 + math.random() * 4, lastResponseAt + RESPONSE_COOLDOWN - GetServerTime())
    C_Timer.After(delay, function()
        if pendingResponse ~= response then return end
        pendingResponse = nil
        if not ns.IsOnboarded() or ns.CurrentGuildName() ~= guild then return end
        lastResponseAt = GetServerTime()
        send("A", guild)
    end)
end

local frame = CreateFrame("Frame")
C_ChatInfo.RegisterAddonMessagePrefix(PREFIX)
frame:RegisterEvent("PLAYER_LOGIN")
frame:RegisterEvent("PLAYER_GUILD_UPDATE")
frame:RegisterEvent("CHAT_MSG_ADDON")
frame:SetScript("OnEvent", function(_, event, prefix, message, channel, sender)
    if event == "PLAYER_LOGIN" then
        ns.StartVersionExchange()
    elseif event == "PLAYER_GUILD_UPDATE" then
        if not ns.IsOwnGuildEvent(event, prefix) then return end
        local guild = ns.CurrentGuildName()
        if guild ~= announcedGuild and guild ~= pendingGuild then
            announcedGuild, pendingGuild, pendingResponse = nil, nil, nil
            ns.StartVersionExchange()
        end
    elseif prefix == PREFIX and channel == "GUILD" and ns.IsOnboarded()
        and type(message) == "string" and #message <= 250 then
        if type(sender) ~= "string" or ns.NormalizeCharacterName(sender)
            == ns.NormalizeCharacterName(ns.GetPlayerFullName()) then return end
        local kind, version, guild = message:match("^([QA])|([^|]+)|(.+)$")
        local installed = ns.GetAddonVersion()
        if not guild or guild ~= ns.CurrentGuildName()
            or not ns.AddonVersionAtLeast(version, version) then return end
        ns.NoticeGuildAddonVersion(version)
        if pendingResponse and pendingResponse.guild == guild and ns.AddonVersionAtLeast(version, installed)
            and (version == installed or ns.IsAddonVersionUpdate(version, installed)) then
            pendingResponse = nil
        end
        if kind == "Q" and ns.IsAddonVersionUpdate(installed, version) then
            scheduleResponse(guild)
        end
    end
end)

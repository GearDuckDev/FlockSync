local addonName, ns = ...

local dialog, pending = nil, {}
local function battleground()
    if not IsInInstance then return false end
    local _, kind = IsInInstance()
    kind = ns.KillReadable(kind)
    return kind == "pvp" or kind == "arena"
end
local function showNext()
    if dialog and dialog:IsShown() then return end
    local request = table.remove(pending, 1)
    if not request then return end
    if request.kind == "DEATH" and battleground() then return showNext() end
    if not ns.IsOnboarded() or not ns.KillListEnabled() then return end
    if not dialog then
        dialog = CreateFrame("Frame", nil, UIParent, "BackdropTemplate")
        dialog:SetSize(460, 290)
        dialog:SetPoint("CENTER")
        dialog:SetFrameStrata("DIALOG")
        dialog:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8X8",
            edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 12 })
        dialog:SetBackdropColor(0.06, 0.04, 0.04, 0.98)
        dialog.title = ns.AddPanelText(dialog, "GameFontNormalLarge", 420)
        dialog.title:SetPoint("TOPLEFT", 20, -18)
        dialog.detail = ns.AddPanelText(dialog, "GameFontHighlightSmall", 420)
        dialog.detail:SetPoint("TOPLEFT", 20, -48)
        dialog.rows = {}
        for index = 1, 5 do
            local y = -103 - (index - 1) * 28
            local row = { label = ns.AddPanelText(dialog, "GameFontHighlight", 180) }
            row.label:SetPoint("TOPLEFT", 20, y - 5)
            row.record = ns.AddPanelButton(dialog, "Record result", 220, function()
                ns.ConfirmKillResult(dialog.request, index)
            end)
            row.guild = ns.AddPanelButton(dialog, "Add to guild", 105, function()
                ns.ConfirmKillResult(dialog.request, index, "shared")
            end)
            row.personal = ns.AddPanelButton(dialog, "Personal only", 105, function()
                ns.ConfirmKillResult(dialog.request, index, "personal")
            end)
            row.record:SetPoint("TOPLEFT", 220, y)
            row.guild:SetPoint("TOPLEFT", 220, y)
            row.personal:SetPoint("TOPLEFT", 335, y)
            dialog.rows[index] = row
        end
        local cancel = ns.AddPanelButton(dialog, "Skip / not sure", 150, function() dialog:Hide() end)
        cancel:SetPoint("BOTTOM", 0, 12)
        dialog:SetScript("OnHide", function() C_Timer.After(0, showNext) end)
    end
    dialog.request = request
    dialog.title:SetText(request.kind == "KILL" and "Confirm your victory?" or "Killed by an opposing player?")
    dialog.detail:SetText(request.verified and "The death recap identifies this player. Add them to a kill list?"
        or "No proven killing blow. Confirm only if you know who won.")
    for index, row in ipairs(dialog.rows) do
        local target = request.targets[index]
        local adding = target ~= nil and request.kind == "DEATH" and not ns.KillMatch(target.name, target.realm)
        row.label:SetText(target and ns.KillDisplayText(target.name) or "")
        row.record:SetShown(target ~= nil and not adding)
        row.guild:SetShown(adding)
        row.personal:SetShown(adding)
        row.guild:SetEnabled(ns.KillGuildKey() ~= nil)
        row.personal:SetEnabled(ns.GetKillState().personalEnabled == true)
    end
    dialog:Show()
end
function ns.ShowKillResultPrompt(kind, targets, verified, timestamp)
    if #targets == 0 or (kind == "DEATH" and battleground()) then return end
    local selected = {}
    for index = 1, math.min(5, #targets) do selected[index] = targets[index] end
    if #pending >= 5 then
        print("FlockSync: Battle confirmation queue full; result not recorded.")
        return
    end
    pending[#pending + 1] = { kind = kind, targets = selected, verified = verified, timestamp = timestamp }
    showNext()
end
function ns.ConfirmKillResult(request, index, destination)
    if not dialog or request ~= dialog.request then return false end
    local target = request.targets[index]
    if not target or not ns.IsOnboarded() or not ns.KillListEnabled()
        or (request.kind == "DEATH" and battleground()) then dialog:Hide(); return false end
    if not ns.KillMatch(target.name, target.realm) then
        if request.kind ~= "DEATH" or (destination ~= "shared" and destination ~= "personal") then
            dialog:Hide(); return false
        end
        if not ns.SaveKillTarget(target.name, target.realm, "", destination == "shared",
            destination == "personal") then return false end
    end
    ns.KillPersonalResult(target, request.kind, request.timestamp)
    dialog:Hide()
    return true
end
function ns.ClearKillResultPrompts()
    pending = {}
    if dialog then dialog:Hide() end
end
local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD")
frame:RegisterEvent("PLAYER_DEAD")
frame:RegisterEvent("PLAYER_GUILD_UPDATE")
frame:SetScript("OnEvent", function(_, event, unit)
    if ns.IsOwnGuildEvent(event, unit) then ns.ClearKillResultPrompts() end
end)
ns.OnKillListChanged(function()
    if not ns.KillListEnabled() then ns.ClearKillResultPrompts() end
end)

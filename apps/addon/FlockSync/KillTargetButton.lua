local addonName, ns = ...

local button
local function locked()
    return InCombatLockdown and InCombatLockdown()
end
function ns.SetKillPopupTarget(target, visible)
    if locked() then return false end
    if not button then
        button = CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate,SecureHandlerStateTemplate")
        button:SetSize(300, 70)
        button:SetPoint("TOP", UIParent, "TOP", -8, -190)
        button:SetFrameStrata("DIALOG")
        button:SetFrameLevel(100)
        button:RegisterForClicks("AnyUp", "AnyDown")
        -- /targetexact avoids TargetUnit's partial-name matching selecting a different player.
        button:SetAttribute("type", "macro")
        -- Hide securely before any combat-time popup can replace the displayed enemy.
        button:SetAttribute("_onstate-combat", 'if newstate == "1" then self:Hide() end')
        RegisterStateDriver(button, "combat", "[combat] 1; 0")
    end
    local name = target and target.targetName
    if visible and type(name) == "string" and name ~= "" and not name:find("[%c|]") then
        button:SetAttribute("macrotext", "/targetexact " .. name)
        button:Show()
        return true
    end
    button:Hide()
    button:SetAttribute("macrotext", nil)
    return false
end
local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:RegisterEvent("PLAYER_REGEN_ENABLED")
frame:RegisterEvent("PLAYER_REGEN_DISABLED")
frame:SetScript("OnEvent", function(_, event)
    if event == "PLAYER_LOGIN" then ns.SetKillPopupTarget(nil, false)
    elseif ns.RefreshKillPopupTarget then ns.RefreshKillPopupTarget() end
end)

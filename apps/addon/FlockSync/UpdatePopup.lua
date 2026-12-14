local addonName, ns = ...

local popup, message
local acknowledged = false

local function showPending()
    if not message or InCombatLockdown() then return end
    if not popup then
        popup = CreateFrame("Frame", nil, UIParent, "BackdropTemplate")
        popup:SetSize(400, 180)
        popup:SetPoint("CENTER")
        popup:SetFrameStrata("DIALOG")
        popup:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8X8",
            edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 12 })
        popup:SetBackdropColor(0.06, 0.07, 0.12, 0.98)
        popup:EnableMouse(true)
        local title = popup:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
        title:SetPoint("TOP", 0, -18)
        title:SetText("FlockSync update")
        popup.detail = popup:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
        popup.detail:SetPoint("TOP", 0, -52)
        popup.detail:SetWidth(360)
        popup.detail:SetJustifyH("CENTER")
        local ok = CreateFrame("Button", nil, popup, "UIPanelButtonTemplate")
        ok:SetSize(100, 26)
        ok:SetPoint("BOTTOM", 0, 16)
        ok:SetText("OK")
        ok:SetScript("OnClick", function()
            acknowledged, message = true, nil
            popup:Hide()
        end)
    end
    popup.detail:SetText(message)
    popup:Show()
end

function ns.ShowAddonUpdateNotice(text)
    if acknowledged or message then return end
    message = text
    showPending()
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_REGEN_DISABLED")
frame:RegisterEvent("PLAYER_REGEN_ENABLED")
frame:SetScript("OnEvent", function(_, event)
    if event == "PLAYER_REGEN_DISABLED" then
        if popup then popup:Hide() end
    else
        showPending()
    end
end)

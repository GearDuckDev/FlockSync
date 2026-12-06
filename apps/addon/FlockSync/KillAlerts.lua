local addonName, ns = ...

local lastAlert, popup, icons, plates = {}, nil, {}, {}
local function createPopup()
    local frame = CreateFrame("Frame", nil, UIParent, "BackdropTemplate")
    frame:SetSize(360, 100)
    frame:SetPoint("TOP", UIParent, "TOP", 0, -180)
    frame:SetFrameStrata("DIALOG")
    frame:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8X8",
        edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 12 })
    frame:SetBackdropColor(0.18, 0.02, 0.02, 0.95)
    frame.title = ns.AddPanelText(frame, "GameFontNormalLarge", 320)
    frame.title:SetPoint("TOPLEFT", 18, -12)
    frame.detail = ns.AddPanelText(frame, "GameFontHighlightSmall", 320)
    frame.detail:SetPoint("TOPLEFT", 18, -38)
    frame.action = ns.AddPanelText(frame, "GameFontHighlightSmall", 320)
    frame.action:SetPoint("TOPLEFT", 18, -76)
    local close = CreateFrame("Button", nil, frame, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT")
    close:SetScript("OnClick", function() frame:Hide() end)
    frame:EnableKeyboard(true)
    frame:SetScript("OnKeyDown", function(self, key)
        if key == "ESCAPE" then self:SetPropagateKeyboardInput(false); self:Hide()
        else self:SetPropagateKeyboardInput(true) end
    end)
    frame:SetScript("OnHide", function() ns.SetKillPopupTarget(nil, false) end)
    frame:Hide()
    return frame
end
function ns.RefreshKillPopupTarget()
    if not popup or not popup:IsShown() then ns.SetKillPopupTarget(nil, false); return end
    local enabled = ns.SetKillPopupTarget(popup.target, true)
    popup.action:SetText(enabled and "Click this box to target"
        or "Click targeting unavailable until out of combat")
end
function ns.ShowKillAlert(target)
    local state, now = ns.GetKillState(), GetServerTime()
    if not state or not state.enabled or not ns.KillMatch(target.name, target.realm) then return end
    local key = target.realm .. "\031" .. target.name:lower()
    if lastAlert[key] and now - lastAlert[key] < 60 then return end
    lastAlert[key] = now
    for old, stamp in pairs(lastAlert) do if now - stamp >= 60 then lastAlert[old] = nil end end
    if state.popupEnabled then
        popup = popup or createPopup()
        popup.title:SetText("Kill-list enemy identified")
        popup.detail:SetText(ns.KillDisplayText(target.name) .. " - " .. ns.KillDisplayText(ns.KillZone())
            .. "\n" .. ns.KillPersonalText(target))
        popup.target = target
        popup:Show()
        ns.RefreshKillPopupTarget()
        popup.generation = (popup.generation or 0) + 1
        local generation = popup.generation
        C_Timer.After(12, function() if popup.generation == generation then popup:Hide() end end)
    end
    if state.soundEnabled then
        if PlaySound then PlaySound(SOUNDKIT and SOUNDKIT.RAID_WARNING or 8959, "Master")
        else print("FlockSync: Alert sound unavailable on this client; popup settings are independent.") end
    end
end
function ns.UpdateKillSkull(unit, visible)
    if type(unit) ~= "string" or not unit:match("^nameplate%d+$") then return end
    plates[unit] = visible and true or nil
    local icon = icons[unit]
    local state = ns.GetKillState()
    local target = visible and ns.KillUnitTarget(unit)
    local allowed = ns.IsOnboarded() and state and state.enabled and state.skullEnabled and target
        and ns.KillEnemyPlayer(unit) and ns.KillMatch(target.name, target.realm)
        and (not UnitIsDeadOrGhost or ns.KillReadable(UnitIsDeadOrGhost(unit)) ~= true)
    local plate = allowed and C_NamePlate and C_NamePlate.GetNamePlateForUnit(unit)
    if not plate then if icon then icon:Hide() end; return end
    if not icon then
        icon = CreateFrame("Frame", nil, plate)
        icon:SetSize(24, 24)
        local texture = icon:CreateTexture(nil, "OVERLAY")
        texture:SetAllPoints()
        texture:SetTexture("Interface\\TargetingFrame\\UI-RaidTargetingIcons")
        texture:SetTexCoord(0.75, 1, 0.25, 0.5)
        icons[unit] = icon
    end
    icon:SetParent(plate)
    icon:ClearAllPoints()
    icon:SetPoint("BOTTOM", plate, "TOP", 0, 4)
    icon:Show()
end
function ns.RefreshKillSkulls()
    for unit in pairs(plates) do ns.UpdateKillSkull(unit, true) end
    local state = ns.GetKillState()
    if popup and (not state or not state.enabled or not state.popupEnabled
        or not ns.KillMatch(popup.target.name, popup.target.realm)) then popup:Hide() end
end
function ns.ResetKillAlerts()
    lastAlert = {}
    plates = {}
    if popup then popup:Hide() end
    for _, icon in pairs(icons) do icon:Hide() end
end

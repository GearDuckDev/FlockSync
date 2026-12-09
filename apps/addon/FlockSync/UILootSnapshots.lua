local addonName, ns = ...

local panel

StaticPopupDialogs["FLOCKSYNC_CONFIRM_LOOT_SNAPSHOT"] = {
    text = "Use %s? Last desktop sync (local time): %s. The website may have changed since then.",
    button1 = "Use raid",
    button2 = CANCEL,
    timeout = 0,
    whileDead = true,
    hideOnEscape = true,
    OnAccept = function(_, data)
        if not ns.ConfirmLootSelection(data.id, data.source, data.timestamp, data.revision) then
            print("FlockSync: Loot snapshot changed or is unavailable; select and confirm it again.")
        end
        if panel then panel.Refresh() end
    end,
}

local function createRow(parent)
    local row = CreateFrame("Frame", nil, parent)
    row.title = ns.AddPanelText(row, "GameFontNormal", 280)
    row.title:SetPoint("TOPLEFT", 6, -6)
    row.details = ns.AddPanelText(row, "GameFontHighlightSmall", 280)
    row.details:SetPoint("TOPLEFT", 6, -26)
    row.select = ns.AddPanelButton(row, "Select", 90, function(self)
        local raid = self:GetParent().item
        local request = ns.LootSelectionConfirmation(raid)
        if not request then
            print("FlockSync: Loot snapshot changed or a roll is active; refresh and try again.")
            panel.Refresh()
            return
        end
        StaticPopup_Show("FLOCKSYNC_CONFIRM_LOOT_SNAPSHOT",
            raid.snapshot.session.name, date("%m-%d-%Y %H:%M", request.timestamp), request)
    end)
    row.select:SetPoint("TOPRIGHT", -4, -12)
    return row
end

local function bindRow(row, raid)
    local session = raid.snapshot.session
    row.title:SetText(session.name .. " - " .. session.instanceName)
    row.details:SetText("Revision " .. raid.revision .. " | Scheduled: "
        .. date("%m-%d-%Y %H:%M", session.scheduledAt))
    row.select:SetEnabled(not panel.active)
    row.select:SetText(panel.selected == raid and panel.confirmed and "Selected" or "Select")
end

function ns.BuildLootSnapshotsPanel(parent)
    panel = CreateFrame("Frame", nil, parent)
    panel:SetAllPoints(parent)
    panel.status = ns.AddPanelText(panel, "GameFontHighlightSmall", 410)
    panel.status:SetPoint("TOPLEFT", 18, -6)
    panel.status:SetHeight(76)
    panel.status:SetJustifyV("TOP")
    panel.selection = ns.AddPanelText(panel, "GameFontNormalSmall", 410)
    panel.selection:SetPoint("TOPLEFT", 18, -86)
    panel.list = ns.CreateScrollList(panel, {
        top = -112, bottom = 48, rowHeight = 50, rowCount = 4,
        createRow = createRow, bindRow = bindRow,
    })
    panel.manage = ns.AddPanelButton(panel, "Manage rolls", 120, function()
        panel.status:Hide()
        panel.selection:Hide()
        panel.list:Hide()
        panel.manage:Hide()
        if not panel.contests then
            panel.contests = ns.BuildLootContestPanel(panel, function()
                panel.contests:Hide()
                panel.status:Show()
                panel.selection:Show()
                panel.list:Show()
                panel.manage:Show()
                panel.Refresh()
            end)
        end
        panel.contests:Show()
        panel.contests.Refresh()
    end)
    panel.manage:SetPoint("BOTTOMLEFT", 18, 12)
    function panel.Refresh()
        local current = ns.RefreshLootSnapshots()
        local selected, confirmed, active = ns.GetLootSelection()
        panel.selected, panel.confirmed, panel.active = selected, confirmed, active
        local time = current.timestamp and ("Last desktop sync (local time): "
            .. date("%m-%d-%Y %H:%M", current.timestamp) .. ". ") or ""
        panel.status:SetText(time .. current.message)
        panel.selection:SetText(active and "A roll is using its original snapshot."
            or selected and ("Selected: " .. selected.snapshot.session.name
                .. (confirmed and " (confirmed)." or " (confirm again)."))
            or "No raid selected.")
        panel.list.SetItems(current.raids)
        if panel.contests and panel.contests:IsShown() then panel.contests.Refresh() end
    end
    panel:RegisterEvent("PLAYER_GUILD_UPDATE")
    panel:RegisterEvent("GUILD_ROSTER_UPDATE")
    panel:SetScript("OnEvent", function(_, event, unit)
        if ns.IsOwnGuildEvent(event, unit) and panel:IsVisible() then panel.Refresh() end
    end)
    return panel
end

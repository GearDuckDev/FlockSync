local addonName, ns = ...

local panel

local function report(ok, reason)
    if not ok then print("FlockSync: " .. (reason or "Loot action failed.")) end
    if panel then panel.Refresh() end
end

StaticPopupDialogs["FLOCKSYNC_CONFIRM_LOOT_DELIVERY"] = {
    text = "Confirm that %s actually received item #%s? This consumes the reservation.",
    button1 = "Received",
    button2 = CANCEL,
    timeout = 0, whileDead = true, hideOnEscape = true,
    OnAccept = function(_, data)
        report(ns.ConfirmManagedLootDelivery(data.contest, data.winner, data.generation))
    end,
}

StaticPopupDialogs["FLOCKSYNC_CANCEL_LOOT_CONTEST"] = {
    text = "Cancel item #%s? No award is recorded. If delivered, reconcile the reserve before another contest.",
    button1 = "Cancel contest",
    button2 = CANCEL,
    timeout = 0, whileDead = true, hideOnEscape = true,
    OnAccept = function(_, data)
        report(ns.CancelManagedLootContest(data.marker, data.contest, data.generation))
    end,
}

local function createRow(parent)
    local row = CreateFrame("Frame", nil, parent)
    row.text = ns.AddPanelText(row, "GameFontHighlightSmall", 380)
    row.text:SetPoint("TOPLEFT", 6, -4)
    return row
end

function ns.BuildLootContestPanel(parent, onBack)
    panel = CreateFrame("Frame", nil, parent)
    panel:SetAllPoints(parent)
    panel.warning = ns.AddPanelText(panel, "GameFontHighlightSmall", 410)
    panel.warning:SetPoint("TOPLEFT", 18, -4)
    panel.warning:SetText("Use ONE designated controller. Offline controllers cannot detect each other.")
    local label = ns.AddPanelText(panel, "GameFontNormal", 70)
    label:SetPoint("TOPLEFT", 18, -39)
    label:SetText("Item ID:")
    panel.item = CreateFrame("EditBox", nil, panel, "InputBoxTemplate")
    panel.item:SetSize(105, 20)
    panel.item:SetPoint("TOPLEFT", 91, -35)
    panel.item:SetAutoFocus(false)
    panel.item:SetMaxBytes(10)
    panel.item:SetScript("OnEscapePressed", panel.item.ClearFocus)
    panel.start = ns.AddPanelButton(panel, "Start", 90, function()
        local value = panel.item:GetText()
        if not value:match("^%d+$") then report(false, "Enter a numeric item ID."); return end
        report(ns.StartLootContest(tonumber(value)))
    end)
    panel.start:SetPoint("TOPLEFT", 222, -35)
    panel.status = ns.AddPanelText(panel, "GameFontNormalSmall", 410)
    panel.status:SetPoint("TOPLEFT", 18, -70)
    panel.detail = ns.AddPanelText(panel, "GameFontHighlightSmall", 410)
    panel.detail:SetPoint("TOPLEFT", 18, -102)
    panel.list = ns.CreateScrollList(panel, {
        top = -157, bottom = 78, rowHeight = 24, rowCount = 6,
        createRow = createRow, bindRow = function(row, item) row.text:SetText(item) end,
    })
    panel.close = ns.AddPanelButton(panel, "Close rolls", 100, function()
        report(ns.CloseManagedLootRoll())
    end)
    panel.close:SetPoint("BOTTOMLEFT", 18, 45)
    panel.confirm = ns.AddPanelButton(panel, "Confirm received", 125, function()
        local contest, _, name, generation = ns.GetLootContest()
        if not contest or contest.status ~= "WINNER" or not name then
            report(false, "No suggested winner is available."); return
        end
        StaticPopup_Show("FLOCKSYNC_CONFIRM_LOOT_DELIVERY", name, tostring(contest.itemId),
            { contest = contest, winner = contest.winnerGuid, generation = generation })
    end)
    panel.confirm:SetPoint("BOTTOMLEFT", 124, 45)
    panel.cancel = ns.AddPanelButton(panel, "Cancel / review", 118, function()
        local contest, marker, _, generation = ns.GetLootContest()
        if type(marker) ~= "table" or type(marker.itemId) ~= "number" then
            report(false, "The interrupted contest marker is invalid; it was not removed."); return
        end
        StaticPopup_Show("FLOCKSYNC_CANCEL_LOOT_CONTEST", tostring(marker.itemId), nil,
            { marker = marker, contest = contest, generation = generation })
    end)
    panel.cancel:SetPoint("BOTTOMLEFT", 255, 45)
    panel.back = ns.AddPanelButton(panel, "Back to raids", 100, onBack)
    panel.back:SetPoint("BOTTOMLEFT", 18, 12)

    function panel.Refresh()
        local current, marker, name = ns.GetLootContest()
        local selected, confirmed = ns.GetLootSelection()
        panel.start:SetEnabled(not marker and selected ~= nil and confirmed)
        panel.close:SetEnabled(current ~= nil and (current.status == "OPEN" or current.status == "TIE"))
        panel.confirm:SetEnabled(current ~= nil and current.status == "WINNER")
        panel.cancel:SetEnabled(marker ~= nil)
        local rows = {}
        if current then
            panel.status:SetText("Item #" .. current.itemId .. " - " .. current.status)
            if current.status == "OPEN" or current.status == "TIE" then
                local members, reason = ns.ReadLootRaidMembers()
                panel.detail:SetText(members and (current.status == "TIE" and "Tied players only."
                    or "Tier: " .. current.snapshot.session.tiers[current.tierIndex].name)
                    or ("Roster unavailable: " .. reason))
                for guid in pairs(current.eligible) do
                    local member = members and members[guid]
                    local label = member and member.fullName or guid
                    local roll = current.rolls[guid]
                    rows[#rows + 1] = label .. (member and member.online and "" or " (not online)")
                        .. (roll and (" - " .. roll) or " - no valid roll")
                end
                table.sort(rows)
            elseif current.status == "WINNER" then
                panel.detail:SetText("Suggested winner: " .. (name or "unavailable")
                    .. ". Deliver manually, then confirm receipt.")
            else
                panel.detail:SetText(current.reason or "Officer review required.")
            end
        elseif marker then
            local item = type(marker) == "table" and type(marker.itemId) == "number"
                and ("item #" .. marker.itemId) or "an unreadable item"
            local raid = type(marker) == "table" and type(marker.sessionId) == "string"
                and (" Raid ID: " .. marker.sessionId .. ".") or ""
            panel.status:SetText("Interrupted contest: " .. item .. ".")
            panel.detail:SetText("No award recorded." .. raid
                .. " Check delivery and reconcile the reserve before restarting.")
        else
            panel.status:SetText("No active contest.")
            panel.detail:SetText("Enter the dropped item's ID. The officer closes each roll window.")
        end
        panel.list.SetItems(rows)
    end
    ns.OnLootContestChanged(function()
        if panel:IsVisible() then panel.Refresh() end
    end)
    panel:Hide()
    return panel
end

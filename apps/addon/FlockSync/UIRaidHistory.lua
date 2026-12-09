local addonName, ns = ...

local function occurrencesFor(raid)
    if not ns.IsPlayerOfficer() or type(raid.id) ~= "string" then return nil end
    if ns.GetRaidHistoryCaptureState() then return nil end
    local occurrences = ns.GetRaidHistoryOccurrences()
    local now = GetServerTime()
    for _, occurrence in ipairs(occurrences) do
        if occurrence.status == "AVAILABLE" and occurrence.raidTeamId == raid.id
            and now + 7200 >= occurrence.scheduledAt and now <= occurrence.endsAt then
            return occurrence
        end
    end
end

function ns.CreateRaidHistoryTrackButton(parent, refresh)
    local button = ns.AddPanelButton(parent, "Start tracking", 150, function(self)
        if not self.occurrence then return end
        local ok, result = ns.StartScheduledRaidHistory(self.occurrence)
        if not ok then
            print("FlockSync: " .. tostring(result))
        else
            print("FlockSync: Scheduled raid tracking started. Finish it after the raid; reloads preserve the local queue.")
        end
        refresh()
    end)
    function button.Bind(raid)
        local occurrence = occurrencesFor(raid)
        button.occurrence = occurrence
        button:SetText(occurrence and ("Track " .. occurrence.localDate) or "")
        button:SetShown(occurrence ~= nil)
    end
    return button
end

function ns.BuildRaidHistoryControls(parent)
    local status = ns.AddPanelText(parent, "GameFontHighlightSmall", 410)
    status:SetPoint("TOPLEFT", 18, -54)
    status:SetHeight(28)
    status:SetJustifyV("TOP")
    local refresh

    local manual = ns.AddPanelButton(parent, "Start unscheduled", 130, function()
        local inInstance, instanceType = IsInInstance()
        if not IsInRaid() or not inInstance or instanceType ~= "raid" then
            print("FlockSync: Enter a raid instance with a raid group to start unscheduled tracking.")
            return
        end
        local ok, result = ns.StartManualRaidHistory(GetInstanceInfo())
        if not ok then print("FlockSync: " .. tostring(result)) end
        refresh()
    end)
    manual:SetPoint("TOPLEFT", 18, -86)

    local action = ns.AddPanelButton(parent, "Pause tracking", 110, function()
        local active = ns.GetRaidHistoryCaptureState()
        local ok, result
        if active and active.status == "PAUSED" then
            ok, result = ns.ResumeRaidHistory()
        else
            ok, result = ns.PauseRaidHistory()
        end
        if not ok then print("FlockSync: " .. tostring(result)) end
        refresh()
    end)
    action:SetPoint("TOPLEFT", 154, -86)

    local finish = ns.AddPanelButton(parent, "Finish raid", 100, function()
        local ok, result = ns.FinishRaidHistory()
        if not ok then print("FlockSync: " .. tostring(result)) end
        refresh()
    end)
    finish:SetPoint("TOPLEFT", 270, -86)

    refresh = function()
        local active, completed = ns.GetRaidHistoryCaptureState()
        local visible = ns.IsPlayerOfficer()
        if not visible then
            status:SetText("Raid history tracking requires an authorized guild officer.")
            manual:Hide()
            action:Hide()
            finish:Hide()
            return
        end
        local conflicts, unsynced = 0, 0
        for _, run in ipairs(completed) do
            if run.syncStatus == "CONFLICT" then conflicts = conflicts + 1 end
            if not run.synced then unsynced = unsynced + 1 end
        end
        if active then
            status:SetText(string.format("Tracking %s raid: %s (%d rostered, %d loot).",
                active.kind == "SCHEDULED" and "scheduled" or "unscheduled",
                active.kind == "MANUAL" and active.instanceName or active.occurrence.schedule.instanceName,
                #active.rosterGuids, #active.loot))
            manual:Hide()
            action:SetText(active.status == "PAUSED" and "Resume tracking" or "Pause tracking")
            action:Show()
            finish:Show()
        else
            status:SetText(string.format("No raid tracked. Local queue: %d pending; %d conflicts.",
                unsynced, conflicts))
            local inInstance, instanceType = IsInInstance()
            manual:SetShown(IsInRaid() and inInstance and instanceType == "raid")
            action:Hide()
            finish:Hide()
        end
    end

    return refresh
end

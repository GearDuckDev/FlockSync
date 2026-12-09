local addonName, ns = ...

local function sortedAssignments(raid)
    local rows = {}
    for _, assignment in ipairs(raid.assignments or {}) do
        rows[#rows + 1] = assignment
    end
    table.sort(rows, function(a, b)
        local ab, bb = a.isBench == true, b.isBench == true
        if ab ~= bb then return not ab end
        local ag, bg = a.groupIndex or 0, b.groupIndex or 0
        if ag ~= bg then return ag < bg end
        local an = string.lower(a.characterName or a.characterGuid or "")
        local bn = string.lower(b.characterName or b.characterGuid or "")
        if an ~= bn then return an < bn end
        return (a.characterGuid or "") < (b.characterGuid or "")
    end)
    return rows
end

local function createRow(parent)
    local row = CreateFrame("Frame", nil, parent)
    row.name = ns.AddPanelText(row, "GameFontNormalSmall", 380)
    row.name:SetPoint("TOPLEFT", 6, -2)
    row.name:SetWordWrap(false)
    row.assignment = ns.AddPanelText(row, "GameFontHighlightSmall", 380)
    row.assignment:SetPoint("TOPLEFT", 6, -17)
    return row
end

local function bindRow(row, assignment)
    row.name:SetText(assignment.characterName or assignment.characterGuid or "Unknown character")
    row.assignment:SetText((assignment.isBench and "Bench" or
        string.format("Group %d, slot %d", assignment.groupIndex or 0, assignment.slotIndex or 0))
        .. " | " .. (assignment.assignedRole or "Unknown role"))
end

function ns.BuildRaidDetailsPanel(parent, onBack)
    local panel = CreateFrame("Frame", nil, parent)
    panel:SetAllPoints(parent)
    panel.title = ns.AddPanelText(panel, "GameFontNormal", 410)
    panel.title:SetPoint("TOPLEFT", 18, -6)
    panel.title:SetHeight(36)
    panel.when = ns.AddPanelText(panel, "GameFontHighlightSmall", 410)
    panel.when:SetPoint("TOPLEFT", 18, -46)
    panel.when:SetHeight(34)
    panel.summary = ns.AddPanelText(panel, "GameFontHighlightSmall", 410)
    panel.summary:SetPoint("TOPLEFT", 18, -84)
    panel.list = ns.CreateScrollList(panel, {
        top = -112, bottom = 40, rowHeight = 32, rowCount = 7,
        createRow = createRow, bindRow = bindRow,
    })
    panel.back = ns.AddPanelButton(panel, "Back to schedule", 130, onBack)
    panel.back:SetPoint("BOTTOMLEFT", 18, 12)

    function panel.Bind(raid)
        panel.title:SetText(raid.name .. " - " .. (raid.instanceName or "?"))
        panel.when:SetText((raid.scheduledDay or "?") .. " " .. (raid.startTime or "?")
            .. " (plan time; see website for time zone).\nRoster from the last guild snapshot.")
        local assigned, bench = 0, 0
        for _, assignment in ipairs(raid.assignments or {}) do
            if assignment.isBench then bench = bench + 1 else assigned = assigned + 1 end
        end
        panel.summary:SetText(string.format("%d assigned | %d bench", assigned, bench))
        panel.list.SetItems(sortedAssignments(raid))
    end
    panel:Hide()
    return panel
end

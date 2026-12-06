local net = assert(loadfile("apps/addon/test/helpers/killNetwork.lua"))()
local baseClient = net.client
function net:client(name, guid, rank)
    local client = baseClient(self, name, guid, rank)
    local env, ns = client.env, client.ns
    client.units = { player = { name = name, guid = guid, enemy = false, player = true } }
    env.UnitGUID = function(unit) return client.units[unit] and client.units[unit].guid end
    env.UnitName = function(unit) return client.units[unit] and client.units[unit].name, nil end
    env.GetUnitName = function(unit)
        local value = client.units[unit]
        return value and (value.fullName or (value.name .. "-Realm"))
    end
    env.UnitIsPlayer = function(unit) return client.units[unit] and client.units[unit].player end
    env.UnitIsEnemy = function(_, unit) return client.units[unit] and client.units[unit].enemy end
    env.UnitCanAttack = function(_, unit) return client.units[unit] and client.units[unit].attackable end
    env.UnitFactionGroup = function(unit) return client.units[unit] and client.units[unit].faction end
    env.UnitIsDeadOrGhost = function(unit)
        local value = client.units[unit]
        if value then return value.dead == true end
    end
    env.UnitAffectingCombat = function() return client.combat == true end
    env.InCombatLockdown = function() return client.combat == true end
    env.IsInInstance = function() return client.instance ~= nil, client.instance or "none" end
    env.RegisterStateDriver = function(frame) frame.secure = true end
    env.GetRealZoneText = function() return "Test Zone" end
    env.issecretvalue = function(value) return type(value) == "table" and value.secret == true end
    env.issecrettable = env.issecretvalue
    client.sounds, client.widgets = 0, {}
    env.SOUNDKIT = { RAID_WARNING = 1 }
    env.PlaySound = function() client.sounds = client.sounds + 1 end
    local baseFrame = env.CreateFrame
    env.CreateFrame = function(...)
        local frame = baseFrame(...)
        frame.shown = false
        function frame:Show()
            assert(not self.secure or not client.combat, "Insecure protected Show in combat")
            self.shown = true
        end
        function frame:Hide()
            assert(not self.secure or not client.combat, "Insecure protected Hide in combat")
            local shown = self.shown
            self.shown = false
            if shown and self.OnHide then self:OnHide() end
        end
        function frame:IsShown() return self.shown end
        function frame:SetShown(value) if value then self:Show() else self:Hide() end end
        function frame:SetText(text) self.text = text end
        function frame:SetEnabled(value) self.enabled = value and true or false end
        function frame:SetAttribute(key, value)
            assert(not client.combat, "Protected attributes changed in combat")
            self.attributes = self.attributes or {}
            self.attributes[key] = value
        end
        function frame:SetParent(parent) self.parent = parent end
        function frame:SetScript(kind, callback)
            if kind == "OnEvent" then self.callback = callback else self[kind] = callback end
        end
        function frame:CreateTexture()
            local texture = {}
            for _, method in ipairs({ "SetAllPoints", "SetTexture", "SetTexCoord" }) do texture[method] = function() end end
            return texture
        end
        for _, method in ipairs({ "SetSize", "SetPoint", "SetFrameStrata", "SetBackdrop",
            "SetBackdropColor", "EnableKeyboard", "SetPropagateKeyboardInput", "ClearAllPoints",
            "SetFrameLevel", "RegisterForClicks" }) do
            frame[method] = function() end
        end
        client.widgets[#client.widgets + 1] = frame
        return frame
    end
    ns.AddPanelText = function()
        return { SetPoint = function() end, SetText = function(self, text) self.text = text end }
    end
    ns.AddPanelButton = function(_, text, _, callback)
        local button = env.CreateFrame("Button")
        button.text, button.OnClick = text, callback
        return button
    end
    ns.EnforceSnapshotGuild = function() end
    ns.LoadSnapshot = function() end
    env.C_NamePlate = { GetNamePlateForUnit = function(unit)
        return client.units[unit] and client.units[unit].plate or nil
    end }
    env.SetRaidTarget = function() error("Protected raid marking must never be called") end
    for _, module in ipairs({ "KillListEntryPoints", "KillObservations", "KillObservationSync",
        "KillDetection", "KillPersonal", "UIKillResults", "KillEncounters", "KillTargetButton",
        "KillAlerts", "KillBattles", "KillListBridge" }) do
        local chunk = assert(loadfile("apps/addon/FlockSync/" .. module .. ".lua"))
        setfenv(chunk, env)("FlockSync", ns)
    end
    local baseFire = client.fire
    function client:fire(event, ...)
        if event == "PLAYER_REGEN_DISABLED" then
            self.combat = true
            for _, widget in ipairs(self.widgets) do
                if widget.secure then widget.shown = false end
            end
        elseif event == "PLAYER_REGEN_ENABLED" then self.combat = false end
        baseFire(self, event, ...)
    end
    ns.SetKillSetting("enabled", true)
    return client
end
function net:addTarget(client, name, personal)
    local destination = personal and "personal" or "shared"
    local key = "1\031" .. name:lower()
    client.ns.KillStore(destination)[key] = {
        name = name, realm = "1", author = "Member One", authorGuid = "Player-1-P1",
        actorGuid = "Player-1-P1", createdAt = 90, updatedAt = 90, note = "Local note",
        sharedLive = not personal, deleted = false,
    }
    client.ns.KillListChanged()
    return { key = key, destination = destination, entry = client.ns.KillStore(destination)[key] }
end
return net

local frames, combat = {}, false
local oldCreateFrame, oldCombat = CreateFrame, InCombatLockdown
InCombatLockdown = function() return combat end
CreateFrame = function(kind, _, parent)
    local frame = { kind = kind, parent = parent, events = {}, scripts = {}, shown = false }
    function frame:RegisterEvent(event) self.events[event] = true end
    function frame:SetScript(name, callback) self.scripts[name] = callback end
    function frame:SetSize() end
    function frame:SetPoint() end
    function frame:SetFrameStrata() end
    function frame:SetBackdrop() end
    function frame:SetBackdropColor() end
    function frame:EnableMouse() end
    function frame:SetWidth() end
    function frame:SetJustifyH() end
    function frame:SetText(text) self.text = text end
    function frame:Show() assert(not combat, "Never show a popup in combat"); self.shown = true end
    function frame:Hide() self.shown = false end
    function frame:CreateFontString()
        return CreateFrame("FontString", nil, self)
    end
    frames[#frames + 1] = frame
    return frame
end
local function fire(event)
    for _, frame in ipairs(frames) do
        if frame.events[event] then frame.scripts.OnEvent(frame, event) end
    end
end
local function start()
    frames, combat = {}, false
    local ns = {}
    assert(loadfile("apps/addon/FlockSync/UpdatePopup.lua"))("FlockSync", ns)
    return ns
end
local function popup()
    for _, frame in ipairs(frames) do
        if frame.kind == "Button" and frame.text == "OK" then return frame.parent, frame end
    end
end

local ns = start()
combat = true
ns.ShowAddonUpdateNotice("Guildmate reports v1.6.0")
assert(not popup(), "Combat must defer creating and showing the popup")
ns.ShowAddonUpdateNotice("Another report")
combat = false
fire("PLAYER_REGEN_ENABLED")
local window, ok = popup()
assert(window and window.shown and window.detail.text == "Guildmate reports v1.6.0")
combat = true
fire("PLAYER_REGEN_DISABLED")
assert(not window.shown, "An unacknowledged popup must hide when combat starts")
combat = false
fire("PLAYER_REGEN_ENABLED")
assert(window.shown, "The same unacknowledged popup must return after combat")
ok.scripts.OnClick()
assert(not window.shown, "OK dismisses the popup")
fire("PLAYER_REGEN_ENABLED")
ns.ShowAddonUpdateNotice("Another report")
assert(not window.shown, "An acknowledged notice must not reopen during the session")

ns = start()
ns.ShowAddonUpdateNotice("Cached release v1.6.0")
window, ok = popup()
assert(window and window.shown and window.detail.text == "Cached release v1.6.0",
    "Out-of-combat notices must open immediately in a new session")
ok.scripts.OnClick()
CreateFrame, InCombatLockdown = oldCreateFrame, oldCombat
print("Addon update popup and combat deferral: passed")

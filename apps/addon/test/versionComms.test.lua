local function network()
    local net = { now = 1000, clients = {}, timers = {}, sent = {} }
    function net:client(name, version, guild, onboarded)
        local env = setmetatable({}, { __index = _G })
        local client = { name = name, version = version, guild = guild,
            onboarded = onboarded ~= false, frames = {}, output = {}, env = env }
        self.clients[#self.clients + 1] = client
        env.FlockSyncDB = {}
        env.FlockSyncHelperDB = nil
        env.print = function(message) client.output[#client.output + 1] = message end
        env.GetServerTime = function() return math.floor(self.now) end
        env.CreateFrame = function()
            local frame = { events = {} }
            function frame:RegisterEvent(event) self.events[event] = true end
            function frame:SetScript(_, callback) self.callback = callback end
            client.frames[#client.frames + 1] = frame
            return frame
        end
        env.C_Timer = { After = function(delay, callback)
            self.timers[#self.timers + 1] = { at = self.now + delay, callback = callback }
        end }
        env.C_ChatInfo = {
            RegisterAddonMessagePrefix = function() end,
            SendAddonMessage = function(prefix, message, channel)
                assert(#message <= 250 and channel == "GUILD")
                self.sent[#self.sent + 1] = { sender = name, message = message }
                for _, peer in ipairs(self.clients) do
                    if peer.guild == client.guild then
                        peer:fire("CHAT_MSG_ADDON", prefix, message, channel, name)
                    end
                end
            end,
        }
        local ns = {
            GetAddonVersion = function() return client.version end,
            ShowAddonUpdateNotice = function(message) client.popup = message end,
            IsOnboarded = function() return client.onboarded end,
            CurrentGuildName = function() return client.guild end,
            WithGuildName = function(callback) if client.guild then callback(client.guild) end end,
            IsOwnGuildEvent = function(_, unit) return unit == nil or unit == "player" end,
            NormalizeCharacterName = function(value) return value and value:lower() end,
            GetPlayerFullName = function() return name end,
        }
        client.ns = ns
        for _, module in ipairs({ "UpdateNotices", "VersionComms" }) do
            local chunk = assert(loadfile("apps/addon/FlockSync/" .. module .. ".lua"))
            setfenv(chunk, env)("FlockSync", ns)
        end
        function client:fire(event, ...)
            for _, frame in ipairs(self.frames) do
                if frame.events[event] then frame.callback(frame, event, ...) end
            end
        end
        return client
    end
    function net:drain()
        local count = 0
        while #self.timers > 0 do
            count = count + 1
            assert(count < 1000, "Version exchange must not loop")
            table.sort(self.timers, function(a, b) return a.at < b.at end)
            local timer = table.remove(self.timers, 1)
            self.now = timer.at
            timer.callback()
        end
    end
    return net
end

local net = network()
local old = net:client("Old", "1.5.0", "Guild")
old:fire("PLAYER_LOGIN")
net:drain()
local newer = net:client("New", "1.6.0", "Guild")
newer:fire("PLAYER_LOGIN")
net:drain()
assert(#old.output == 1 and old.output[1]:find("v1.6.0", 1, true),
    "Already-online older guildmate must see a later login")
assert(#newer.output == 0)
local latest = net:client("Latest", "1.7.0", "Guild")
latest:fire("PLAYER_LOGIN")
net:drain()
assert(#old.output == 1 and #newer.output == 1, "Warn only once per session")

net = network()
local current = net:client("Current", "1.6.0", "Guild")
current:fire("PLAYER_LOGIN")
net:drain()
local late = net:client("Late", "1.5.0", "Guild")
late:fire("PLAYER_LOGIN")
net:drain()
assert(#late.output == 1 and late.output[1]:find("v1.6.0", 1, true),
    "Late older guildmate must get a response")
assert(#net.sent == 3, "Replies must not trigger more replies")

net = network()
local first = net:client("First", "1.6.0", "Guild")
local second = net:client("Second", "1.6.0", "Guild")
local requester = net:client("Requester", "1.5.0", "Guild")
requester:fire("PLAYER_LOGIN")
net:drain()
assert(#requester.output == 1 and #net.sent == 2,
    "An equal-version reply must suppress redundant peer replies")

net = network()
local stable = net:client("Stable", "1.5.0", "Guild")
local beta = net:client("Beta", "1.6.0-beta.2", "Guild")
local foreign = net:client("Foreign", "9.0.0", "Elsewhere")
stable:fire("PLAYER_LOGIN")
beta:fire("PLAYER_LOGIN")
foreign:fire("PLAYER_LOGIN")
net:drain()
assert(#stable.output == 0 and #beta.output == 0, "Stable must ignore previews and other guilds")
stable:fire("CHAT_MSG_ADDON", "FLOCKVER", "Q|9.0.0|Elsewhere", "GUILD", "Foreign")
stable:fire("CHAT_MSG_ADDON", "FLOCKVER", "Q|9.0.0|Guild", "PARTY", "Foreign")
stable:fire("CHAT_MSG_ADDON", "FLOCKVER", "Q|9.0.0\nbad|Guild", "GUILD", "Foreign")
assert(#stable.output == 0, "Reject foreign guilds, other channels and malformed versions")
local preview = net:client("Preview", "1.6.0-alpha.1", "Guild")
preview:fire("PLAYER_LOGIN")
net:drain()
assert(#preview.output == 1 and preview.output[1]:find("v1.6.0-beta.2", 1, true),
    "Alpha installs should see a newer beta")

net = network()
local setup = net:client("Setup", "1.0.0", "Guild", false)
local peer = net:client("Peer", "2.0.0", "Guild")
setup:fire("PLAYER_LOGIN")
peer:fire("PLAYER_LOGIN")
net:drain()
assert(#setup.output == 0 and #net.sent == 1, "No exchange before setup")
setup.onboarded = true
setup.ns.StartVersionExchange()
net:drain()
assert(#setup.output == 1, "Finishing setup starts an exchange")

net = network()
local waiting = net:client("Waiting", "1.0.0", "Guild")
waiting:fire("PLAYER_LOGIN")
waiting.guild = nil
waiting:fire("PLAYER_GUILD_UPDATE", "player")
net:drain()
assert(#net.sent == 0, "Do not send a pending announcement after leaving")
waiting.guild = "Guild"
waiting:fire("PLAYER_GUILD_UPDATE", "player")
net:drain()
assert(#net.sent == 1, "Rejoining starts a new exchange")
print("Guild addon version exchange: passed")

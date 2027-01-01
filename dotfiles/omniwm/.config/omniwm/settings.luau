--!strict
local displays = require("./displays")

type Settings = OmniWMSettings

-- An empty list typed like a settings list, so the type checker matches rows
-- built below against OmniWMSettings.
local function listOf<T>(_: { T }?): { T }
    return {}
end

local workspaces = listOf(({} :: Settings).workspaces)
local function workspace(name: string, id: string, display: typeof(displays.side)?, displayName: string?)
    table.insert(workspaces, {
        id = id,
        name = name,
        displayName = displayName,
        layoutType = "default" :: "default",
        monitorAssignment = if display
            then {
                type = "specificDisplay" :: "specificDisplay",
                output = { name = display.name, displayUUID = display.displayUUID },
            }
            else { type = "main" :: "main" },
    })
end
workspace("1", "EDD3C012-F192-42EC-BFC9-3CA951C8CDC5")
workspace("2", "7A49524A-AE45-4C6E-B2D3-8F6E78B8F01E")
workspace("3", "17D3CC75-71A8-415A-817D-0EAC7BDA2932")
workspace("4", "0E7125B0-4B5C-4DD0-8FF7-55556EF269B6")
workspace("5", "F23491B6-30BA-4D1D-9147-AA285A633611")
workspace("6", "D98E8D6A-8D6E-47F2-8E34-182A2CFB51AB")
workspace("7", "BBCEE4CB-FB66-486A-91E7-FE7EF41F4A0E")
workspace("8", "C91CD893-40E3-40DD-B34E-CD32AE8594F3")
workspace("9", "754BF301-1F4D-4B8B-8D63-478A68E67BE8")
workspace("10", "1CA2FFBE-D182-4D42-9F5E-3F3A10DB174C")
workspace("11", "E522A2A4-C4C2-4597-BBFF-31600217E8AD", displays.builtIn)
workspace("12", "21382D5E-B227-43F7-ADDF-0F406090EEAC", displays.builtIn)
workspace("13", "1241A60F-D553-42B7-9AA4-2E7166C986D8", displays.builtIn)
workspace("21", "7D336ADB-E4E6-4E3B-BA8F-74F7C1421669", displays.side)
workspace("22", "A0F630EB-9EAB-48D2-96A8-73CA0B70B760", displays.side)
workspace("23", "FA8DDBD1-FA8E-4791-AA2E-3A139560E8AC", displays.side)
-- The 90s are for windows kept out of the way, on no monitor's keys: 91 holds
-- the window of dev herdr sandbox and reel's test copy. OmniWM drops workspaces whose name isn't a
-- positive integer.
workspace("91", "164D37EC-07CE-4373-A3ED-9827AB81EAB8", nil, "sandbox")

-- One chord per action: OmniWM rejects the whole file when an ID repeats.
-- init.luau binds Control+number and the chords that run functions. Actions
-- left out are unassigned, except undo and redo, so the keys stay with the apps.
local hotkeys = listOf(({} :: Settings).hotkeys)
local function bind(id: string, binding: string)
    table.insert(hotkeys, { id = id, binding = binding })
end
-- switchWorkspace.N and moveToWorkspace.N are zero-based: .10 is workspace 11.
for n = 1, 3 do
    bind(`switchWorkspace.{10 + n - 1}`, `Control+Option+Command+{n}`)
    bind(`moveToWorkspace.{10 + n - 1}`, `Control+Option+Shift+Command+{n}`)
    bind(`switchWorkspace.{20 + n - 1}`, `Control+Option+{n}`)
    bind(`moveToWorkspace.{20 + n - 1}`, `Control+Option+Shift+{n}`)
end
bind("focus.left", "Command+Shift+H")
bind("focus.down", "Command+Shift+J")
bind("focus.up", "Command+Shift+K")
bind("focus.right", "Command+Shift+L")
bind("undo", "Unassigned")
bind("redo", "Unassigned")

local settings: Settings = {
    general = {
        defaultLayoutType = "dwindle",
    },
    focus = {
        followsMouse = true,
        moveMouseToFocusedWindow = true,
    },
    -- New windows always open side by side: Dwindle stacks one only when
    -- height * splitWidthMultiplier > width.
    dwindle = {
        splitWidthMultiplier = 0,
    },
    -- The app switcher in the menu bar shows which windows share a tile.
    appearance = {
        tabRailMode = "hidden",
    },
    gaps = {
        size = 0,
    },
    -- the focus border also reserves space around tiled windows
    borders = {
        enabled = false,
    },
    -- shell/shell.luau has its look and widgets
    workspaceBar = {
        enabled = true,
        hoverPreviewsEnabled = false,
        hideInNativeFullscreen = true,
    },
    hotkeys = hotkeys,
    workspaces = workspaces,
    -- init.luau sends Firefox, Ghostty and Chrome to their workspaces, since a
    -- rule would also pull back tabs dragged to another display.
    appRules = {
        -- The tabs-juan mod sets this title in the sandbox window.
        { bundleId = "dev.herdr.app", titleRegex = "^Herdr sandbox$", assignToWorkspace = "91", assignToWorkspaceForAllWindows = true },
        { bundleId = "dev.herdr.app", assignToWorkspace = "2", assignToWorkspaceForAllWindows = true },
        { bundleId = "", appNameSubstring = "gitbutler-gpui", assignToWorkspace = "6", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.anthropic.claudefordesktop", assignToWorkspace = "5", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.tinyspeck.slackmacgap", assignToWorkspace = "4", assignToWorkspaceForAllWindows = true },
        { bundleId = "net.whatsapp.WhatsApp", assignToWorkspace = "3", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.hnc.Discord", assignToWorkspace = "3", assignToWorkspaceForAllWindows = true },
        { bundleId = "org.keepassxc.keepassxc", assignToWorkspace = "8", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.spotify.client", assignToWorkspace = "22", assignToWorkspaceForAllWindows = true },
        -- The copy ./app.sh --test starts in the reel repository.
        { bundleId = "com.juanibiapina.reeltest", assignToWorkspace = "91", assignToWorkspaceForAllWindows = true },
        -- The copy desktop/app.sh --test starts in the hasi-talk repository.
        { bundleId = "ai.hasi.talk.desktop.test", assignToWorkspace = "91", assignToWorkspaceForAllWindows = true },
        { bundleId = "", appNameSubstring = "pong", assignToWorkspace = "5", assignToWorkspaceForAllWindows = true },
        -- The copy ./test.sh starts in the games repository.
        { bundleId = "com.juanibiapina.gamestest", assignToWorkspace = "91", assignToWorkspaceForAllWindows = true },
        -- The copy ./app.sh --test starts in the vela repository.
        { bundleId = "com.juanibiapina.velatest", assignToWorkspace = "91", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.juanibiapina.reel", titleRegex = "^Sign in", layout = "float" },
        { bundleId = "com.juanibiapina.reel", layout = "tile", assignToWorkspace = "22", assignToWorkspaceForAllWindows = true },
        -- Steam draws its windows from its helper process
        { bundleId = "com.valvesoftware.steam.helper", assignToWorkspace = "10", assignToWorkspaceForAllWindows = true },
        { bundleId = "us.zoom.xos", assignToWorkspace = "11", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.obsproject.obs-studio", assignToWorkspace = "11", assignToWorkspaceForAllWindows = true },
        { bundleId = "com.apple.finder", layout = "float" },
        { bundleId = "com.juanibiapina.facecam", layout = "float" },
        { bundleId = "org.flameshot.Flameshot", layout = "float" },
        { bundleId = "com.factorio", layout = "float" },
    },
    routing = {
        arrangements = {
            {
                id = "02B40CAB-E6B1-454C-AD85-D111C8D13AF5",
                monitors = {
                    {
                        gridColumn = 1,
                        gridRow = 0,
                        monitorDisplayUUID = "6821A99D-9F2B-4C1A-9A3D-CD37947AB554",
                        monitorName = "LG ULTRAGEAR (2)",
                    },
                    {
                        gridColumn = 0,
                        gridRow = 0,
                        monitorDisplayUUID = "16D5F748-D226-444C-B0DD-7B583B03E58F",
                        monitorName = "LG ULTRAGEAR (1)",
                    },
                    {
                        gridColumn = 1,
                        gridRow = 1,
                        monitorDisplayUUID = "37D8832A-2D66-02CA-B9F7-8F30A301B230",
                        monitorName = "Built-in Retina Display",
                    },
                },
            },
        },
        mode = "custom",
    },
}

return settings

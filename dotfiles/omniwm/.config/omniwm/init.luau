--!strict
local wm = omniwm
local displays = require("./displays")

local finder = "com.apple.finder"
local firefox = "org.mozilla.firefoxdeveloperedition"
local herdr = "dev.herdr.app"

local function first<T>(rows: { read T }?, matches: (T) -> boolean): T?
    for _, row in rows or {} do
        if matches(row) then
            return row
        end
    end
    return nil
end

-- settings.luau binds Command+Shift+N to these; OmniWM's hotkeys list allows
-- one chord per action.
for n = 1, 10 do
    wm.keymap.set(`Control+Shift+{n % 10}`, wm.cmd.moveToWorkspace(n))
end

-- Monitors: S is the side LG (the built-in display when it's unplugged),
-- D the main display, F the built-in display.
local function isMain(monitor: ConfigMonitorRow): boolean
    return monitor.main == true
end
local function isSide(monitor: ConfigMonitorRow): boolean
    return monitor.uuid == displays.side.displayUUID
end
local function isBuiltIn(monitor: ConfigMonitorRow): boolean
    return monitor.uuid == displays.builtIn.displayUUID
end
local function findMonitor(ctx: ConfigContext, target: "side" | "main" | "builtIn"): ConfigMonitorRow?
    if target == "main" then
        return first(ctx.monitors, isMain)
    elseif target == "side" then
        return first(ctx.monitors, isSide) or first(ctx.monitors, isBuiltIn)
    end
    return first(ctx.monitors, isBuiltIn)
end

local monitorReads: { ConfigRead } = { "monitors", "workspaces", "details" }
for key, target in { S = "side", D = "main", F = "builtIn" } :: { [string]: "side" | "main" | "builtIn" } do
    wm.keymap.set(`Control+Option+Command+{key}`, function(ctx: ConfigContext)
        local monitor = findMonitor(ctx, target)
        if not monitor then
            return
        end
        local workspace = first(ctx.workspaces, function(row: ConfigWorkspaceRow)
            return row.monitor == monitor.id and row.visible == true
        end)
        if workspace then
            wm.dispatch("workspace", "focus-name", { id = workspace.id })
        end
    end, { reads = monitorReads })

    -- Focus follows the window, like AeroSpace's --focus-follows-window,
    -- without turning on focus.followsWindowToMonitor for workspace moves.
    wm.keymap.set(`Control+Option+Shift+Command+{key}`, function(ctx: ConfigContext)
        local monitor = findMonitor(ctx, target)
        local id = ctx.windowId
        if not monitor or not id then
            return
        end
        wm.dispatch("window", "move-to-workspace", id, { display = monitor.id })
        wm.dispatch("window", "focus", id)
    end, { reads = monitorReads })
end

-- Show or hide the Finder window, which the app rule in settings.luau keeps in
-- scratchpad 1. With none there, open ~/Downloads; a focused new window reveals
-- the scratchpad instead of being parked.
wm.keymap.set("Control+Option+Command+E", function(ctx: ConfigContext)
    if first(ctx.windows, function(row: ConfigWindowRow)
        return row.bundleId == finder and row.scratchpadSlot == 1
    end) then
        wm.dispatch(wm.cmd.scratchpad("toggle", 1))
        return
    end
    wm.launch({ "/bin/sh", "-c", 'exec open -b com.apple.finder "$HOME/Downloads"' })
end, { reads = { "windows", "details" } })

-- Focus the Herdr window used last, wherever it is, skipping the sandbox
-- window that dev herdr sandbox parks in a scratchpad.
wm.keymap.set("Control+Option+Command+R", function(ctx: ConfigContext)
    local best: ConfigWindowRow? = nil
    for _, window in ctx.windows or {} do
        if window.bundleId == herdr and not window.scratchpad then
            if not best or (window.focusRank or math.huge) < (best.focusRank or math.huge) then
                best = window
            end
        end
    end
    if best then
        wm.dispatch("window", "focus", best.id)
    else
        wm.openApp(herdr)
    end
end, { reads = { "windows", "details" } })

-- Swap Firefox windows between workspaces "0" (named "20") and 1.
wm.keymap.set("Control+Shift+Grave", function(ctx: ConfigContext)
    for _, window in ctx.windows or {} do
        if window.bundleId == firefox then
            if window.workspace == "20" then
                wm.dispatch("window", "move-to-workspace", window.id, 1)
            elseif window.workspace == "1" then
                wm.dispatch("window", "move-to-workspace", window.id, 20)
            end
        end
    end
end, { reads = { "windows" } })

-- New tiled windows of these apps opened on the main monitor go to their
-- workspace; an app rule can't test the monitor. window.open also fires for
-- every window OmniWM adopts at startup, which it puts back on their saved
-- workspaces, so only move windows on a workspace that is shown.
local mainMonitorHomes: { [string]: number } = {
    [firefox] = 1,
    ["com.mitchellh.ghostty"] = 2,
    ["com.google.Chrome"] = 10,
}
local mainMonitorApps: { string } = {}
for bundleId in mainMonitorHomes do
    table.insert(mainMonitorApps, bundleId)
end
wm.on("window.open", function(event: ConfigWindowEdge)
    local home = event.bundleId and mainMonitorHomes[event.bundleId]
    if not home or event.workspaceName == tostring(home) then
        return
    end
    local window = first(event.windows, function(row: ConfigWindowRow)
        return row.id == event.id
    end)
    if not window or window.floating then
        return
    end
    local workspace = first(event.workspaces, function(row: ConfigWorkspaceRow)
        return row.name == window.workspace
    end)
    local monitor = first(event.monitors, function(row: ConfigMonitorRow)
        return row.id == window.monitor
    end)
    if workspace and workspace.visible and monitor and monitor.main then
        wm.dispatch("window", "move-to-workspace", event.id, home)
    end
end, {
    filter = { bundleId = mainMonitorApps },
    reads = { "windows", "workspaces", "monitors", "details" },
})

--!strict
local wm = omniwm
local displays = require("./displays")

local finder = "com.apple.finder"
local firefox = "org.mozilla.firefoxdeveloperedition"
local herdr = "dev.herdr.app"

-- settings.luau binds Command+Shift+N to these; OmniWM's hotkeys list allows
-- one chord per action.
for n = 1, 10 do
    wm.keymap.set(`Control+Shift+{n % 10}`, wm.cmd.moveToWorkspace(n))
end

-- Monitors: S is the side LG (the built-in display when it's unplugged),
-- D the main display, F the built-in display.
local function findMonitor(ctx: ConfigContext, target: "side" | "main" | "builtIn"): ConfigMonitorRow?
    local monitors = ctx.monitors or {}
    if target == "main" then
        for _, monitor in monitors do
            if monitor.main then
                return monitor
            end
        end
        return nil
    end
    if target == "side" then
        for _, monitor in monitors do
            if monitor.uuid == displays.side.displayUUID then
                return monitor
            end
        end
    end
    for _, monitor in monitors do
        if monitor.uuid == displays.builtIn.displayUUID or monitor.name == displays.builtIn.name then
            return monitor
        end
    end
    return nil
end

local monitorReads: { ConfigRead } = { "monitors", "workspaces", "details" }
for key, target in { S = "side", D = "main", F = "builtIn" } :: { [string]: "side" | "main" | "builtIn" } do
    wm.keymap.set(`Control+Option+Command+{key}`, function(ctx: ConfigContext)
        local monitor = findMonitor(ctx, target)
        if not monitor then
            return
        end
        for _, workspace in ctx.workspaces or {} do
            if workspace.monitor == monitor.id and workspace.visible then
                wm.dispatch("workspace", "focus-name", { id = workspace.id })
                return
            end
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
-- scratchpad 1. Without one, open ~/Downloads; a focused new window reveals
-- the scratchpad instead of being parked.
wm.keymap.set("Control+Option+Command+E", function(ctx: ConfigContext)
    for _, window in ctx.windows or {} do
        if window.bundleId == finder then
            wm.dispatch(wm.cmd.scratchpad("toggle", 1))
            return
        end
    end
    wm.launch({ "/bin/sh", "-c", 'exec open -b com.apple.finder "$HOME/Downloads"' })
end, { reads = { "windows" } })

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
    local onZero: { string } = {}
    local onOne: { string } = {}
    for _, window in ctx.windows or {} do
        if window.bundleId == firefox then
            if window.workspace == "20" then
                table.insert(onZero, window.id)
            elseif window.workspace == "1" then
                table.insert(onOne, window.id)
            end
        end
    end
    for _, id in onZero do
        wm.dispatch("window", "move-to-workspace", id, 1)
    end
    for _, id in onOne do
        wm.dispatch("window", "move-to-workspace", id, 20)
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
wm.on("window.open", function(event: ConfigWindowEdge)
    local home = event.bundleId and mainMonitorHomes[event.bundleId]
    if not home or event.workspaceName == tostring(home) then
        return
    end
    local window: ConfigWindowRow? = nil
    for _, row in event.windows or {} do
        if row.id == event.id then
            window = row
            break
        end
    end
    if not window or window.floating then
        return
    end
    local shown = false
    for _, workspace in event.workspaces or {} do
        if workspace.name == window.workspace then
            shown = workspace.visible == true
            break
        end
    end
    local onMain = false
    for _, monitor in event.monitors or {} do
        if monitor.id == window.monitor then
            onMain = monitor.main == true
            break
        end
    end
    if shown and onMain then
        wm.dispatch("window", "move-to-workspace", event.id, home)
    end
end, {
    filter = { bundleId = { firefox, "com.mitchellh.ghostty", "com.google.Chrome" } },
    reads = { "windows", "workspaces", "monitors", "details" },
})

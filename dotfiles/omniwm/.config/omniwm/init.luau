--!strict
local wm = omniwm
local displays = require("./displays")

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

    -- Focus follows the moved window, without turning on
    -- focus.followsWindowToMonitor, which would also make workspace moves follow.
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

-- Focus the Herdr window used last, wherever it is, except the sandbox's.
wm.keymap.set("Control+Option+Command+R", function(ctx: ConfigContext)
    local best: ConfigWindowRow? = nil
    for _, window in ctx.windows or {} do
        if window.bundleId == herdr and window.title ~= "Herdr sandbox" then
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

-- Discord goes left of WhatsApp on workspace 7. Dwindle orders them by which
-- opened first, so the split is fixed once after either opens. Swap Split needs
-- 7 shown and one of them focused, so it waits for focus. A Dwindle tree
-- replacement refuses when the windows' minimum widths overflow the display,
-- as they do on the laptop.
local chatWorkspace = "7"
local discord = "com.hnc.Discord"
local whatsapp = "net.whatsapp.WhatsApp"
local chatsOpened = false

wm.on("window.open", function()
    chatsOpened = true
end, { filter = { bundleId = { discord, whatsapp }, workspace = chatWorkspace } })

wm.on("window.active", function(event: ConfigWindowEvent)
    local tree = event.dwindle
    if not chatsOpened or not tree or not event.id then
        return
    end
    local workspace = first(event.workspaces, function(row: ConfigWorkspaceRow)
        return row.id == tree.workspaceId
    end)
    if not workspace or workspace.name ~= chatWorkspace or not workspace.current then
        return
    end
    local bundleIds: { [string]: string } = {}
    for _, window in event.windows or {} do
        if window.bundleId then
            bundleIds[window.id] = window.bundleId
        end
    end
    local function shown(node: ConfigDwindleNode?): string?
        if node and node.kind == "leaf" then
            return node.members[node.active]
        end
        return nil
    end
    for index, node in tree.nodes do
        local left, right = shown(tree.nodes[index + 1]), shown(tree.nodes[index + 2])
        if
            node.kind == "split"
            and node.orientation == "horizontal"
            and left
            and right
            and (event.id == left or event.id == right)
        then
            if bundleIds[left] == discord and bundleIds[right] == whatsapp then
                chatsOpened = false
                return
            elseif bundleIds[left] == whatsapp and bundleIds[right] == discord then
                chatsOpened = false
                wm.dispatch(wm.cmd.swapSplit())
                return
            end
        end
    end
end, {
    filter = { bundleId = { discord, whatsapp } },
    reads = { "dwindle", "windows", "workspaces", "details" },
})

-- These workspaces show one app at a time: all their tiled windows share one
-- tile, and focus up and down switch between them. The app switcher in the menu
-- bar reads which app is in front from the front-<workspace> shell variable.
-- A Dwindle tree replacement needs the workspace shown and its focused window
-- active, so it waits for focus. It refuses while a window is minimized, hidden
-- or fullscreen.
local groupedWorkspaces: { [string]: boolean } = { ["23"] = true }
wm.on("window.active", function(event: ConfigWindowEvent)
    local tree = event.dwindle
    if not tree then
        return
    end
    local workspace = first(event.workspaces, function(row: ConfigWorkspaceRow)
        return row.id == tree.workspaceId
    end)
    if not workspace or not workspace.current or not groupedWorkspaces[workspace.name] then
        return
    end
    local ready: { [string]: boolean } = {}
    for _, window in event.windows or {} do
        ready[window.id] = not (window.minimized or window.appHidden or window.fullscreen)
    end
    local members: { string } = {}
    local active: number? = nil
    local allReady = true
    for _, node in tree.nodes do
        if node.kind == "leaf" then
            for _, id in node.members do
                allReady = allReady and ready[id] == true
                table.insert(members, id)
                if id == event.id then
                    active = #members
                end
            end
        end
    end
    if not active then
        return
    end
    if event.bundleId then
        wm.dispatch("shell", "set", `front-{workspace.name}`, event.bundleId)
    end
    if #tree.nodes > 1 and allReady then
        wm.dispatch("dwindle", "replace", {
            workspaceId = tree.workspaceId,
            revision = tree.revision,
            preselect = nil,
            nodes = { { kind = "leaf", members = members, active = active } },
        })
    end
end, { reads = { "dwindle", "windows", "workspaces", "details" } })

-- The first tiled window of these apps goes to their workspace. Later ones stay
-- where they open, so a dragged tab stays where it is dropped; an app rule would
-- move those too. window.open also fires for every window OmniWM adopts at
-- startup, which it puts back on their saved workspaces, so only move windows on
-- a workspace that is shown.
local appHomes: { [string]: number } = {
    [firefox] = 1,
    ["com.mitchellh.ghostty"] = 2,
    ["com.google.Chrome"] = 21,
}
wm.on("window.open", function(event: ConfigWindowEdge)
    local home = event.bundleId and appHomes[event.bundleId]
    if not home then
        return
    end
    local window = first(event.windows, function(row: ConfigWindowRow)
        return row.id == event.id
    end)
    local other = first(event.windows, function(row: ConfigWindowRow)
        return row.bundleId == event.bundleId and row.id ~= event.id and not row.floating
    end)
    if not window or window.floating or other then
        return
    end
    local workspace = first(event.workspaces, function(row: ConfigWorkspaceRow)
        return row.name == window.workspace
    end)
    if workspace and workspace.visible then
        wm.dispatch("window", "move-to-workspace", event.id, home)
    end
end, { reads = { "windows", "workspaces", "details" } })

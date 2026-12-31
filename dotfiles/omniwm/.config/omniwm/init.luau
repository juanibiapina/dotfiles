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

-- Control+number goes to the monitor's own first, second, ... workspace, so the
-- keys are the same on every monitor. The monitor is the one last used, by the
-- mouse or the keyboard. Command+Shift+number takes the focused window along.
for n = 1, 10 do
    wm.keymap.set(`Control+{n % 10}`, wm.cmd.switchWorkspace("slot", n))
    wm.keymap.set(`Command+Shift+{n % 10}`, function(ctx: ConfigContext)
        local id = ctx.windowId
        if id then
            wm.dispatch(wm.cmd.moveToWorkspace("slot", n))
            wm.dispatch("window", "focus", id)
        end
    end)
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

local function focusMonitor(ctx: ConfigContext, monitor: ConfigMonitorRow?)
    local workspace = monitor and first(ctx.workspaces, function(row: ConfigWorkspaceRow)
        return row.monitor == monitor.id and row.visible == true
    end)
    if workspace then
        wm.dispatch("workspace", "focus-name", { id = workspace.id })
    end
end

-- Focus follows the moved window, without turning on
-- focus.followsWindowToMonitor, which would also make workspace moves follow.
local function moveToMonitor(ctx: ConfigContext, monitor: ConfigMonitorRow?)
    local id = ctx.windowId
    if monitor and id then
        wm.dispatch("window", "move-to-workspace", id, { display = monitor.id })
        wm.dispatch("window", "focus", id)
    end
end

local monitorReads: { ConfigRead } = { "monitors", "workspaces", "details" }
for key, target in { S = "side", D = "main", F = "builtIn" } :: { [string]: "side" | "main" | "builtIn" } do
    wm.keymap.set(`Control+Option+Command+{key}`, function(ctx: ConfigContext)
        focusMonitor(ctx, findMonitor(ctx, target))
    end, { reads = monitorReads })
    wm.keymap.set(`Control+Option+Shift+Command+{key}`, function(ctx: ConfigContext)
        moveToMonitor(ctx, findMonitor(ctx, target))
    end, { reads = monitorReads })
end

-- Control+F hops between the main and the side monitor, and from the built-in
-- display to the main one.
local function otherMonitor(ctx: ConfigContext): ConfigMonitorRow?
    local current = first(ctx.monitors, function(row: ConfigMonitorRow)
        return row.current == true
    end)
    return findMonitor(ctx, if current and isMain(current) then "side" else "main")
end
wm.keymap.set("Control+F", function(ctx: ConfigContext)
    focusMonitor(ctx, otherMonitor(ctx))
end, { reads = monitorReads })
wm.keymap.set("Control+Shift+F", function(ctx: ConfigContext)
    moveToMonitor(ctx, otherMonitor(ctx))
end, { reads = monitorReads })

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

-- Discord goes left of WhatsApp on workspace 3. Dwindle orders them by which
-- opened first, so the split is fixed once after either opens. Swap Split needs
-- 3 shown and one of them focused, so it waits for focus. A Dwindle tree
-- replacement refuses when the windows' minimum widths overflow the display,
-- as they do on the laptop.
local chatWorkspace = "3"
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

-- Workspaces show one window at a time: all their tiled windows share one tile,
-- focus up and down switch between them, and so does the app switcher in the
-- menu bar. The chats stay side by side; shell/shell.luau leaves the switcher
-- out of their workspace too. A Dwindle tree replacement needs the workspace
-- shown and its focused window active, so it waits for focus. It refuses while
-- a window is minimized, hidden or fullscreen.
wm.on("window.active", function(event: ConfigWindowEvent)
    local tree = event.dwindle
    if not tree or #tree.nodes < 2 then
        return
    end
    local workspace = first(event.workspaces, function(row: ConfigWorkspaceRow)
        return row.id == tree.workspaceId
    end)
    if not workspace or workspace.name == chatWorkspace then
        return
    end
    local ready: { [string]: boolean } = {}
    for _, window in event.windows or {} do
        ready[window.id] = not (window.minimized or window.appHidden or window.fullscreen)
    end
    local members: { string } = {}
    local active: number? = nil
    for _, node in tree.nodes do
        if node.kind == "leaf" then
            for _, id in node.members do
                if not ready[id] then
                    return
                end
                table.insert(members, id)
                if id == event.id then
                    active = #members
                end
            end
        end
    end
    if active then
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

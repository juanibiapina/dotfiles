--!strict
-- The windows of a workspace that has several, over the macOS menu bar. The one
-- in front has its icon in a pill, which glides to the next one on a switch.

local ICON = 21
local HEIGHT = 24
local WIDTH = 34
local GLIDE = { response = 0.34, bounce = 0.18 }

-- The bar marks a window only while it has focus, so remember which was in
-- front when focus leaves the workspace.
local front: { [string]: string } = {}

local function shownWorkspace(ctx: Context): BarWorkspace?
    local exclude = ctx.data.settings and ctx.data.settings.exclude or {}
    for _, workspace in ctx.data.bar.workspaces do
        if workspace.focused then
            return if table.find(exclude, workspace.name) then nil else workspace
        end
    end
    return nil
end

local function tooltip(item: BarItem): string
    local window = item.windows[1]
    if window and window.title ~= "" and window.title ~= item.name then
        return item.name .. ": " .. window.title
    end
    return item.name
end

function render(ctx: Context)
    local workspace = shownWorkspace(ctx)
    if not workspace then
        return ui.box{ w = 0, h = 0 }
    end
    local items: { BarItem } = {}
    local inUse = false
    for _, item in workspace.windows do
        if not item.floating then
            table.insert(items, item)
            if item.focused then
                front[workspace.id] = item.id
                inUse = true
            end
        end
    end
    if #items < 2 then
        return ui.box{ w = 0, h = 0 }
    end

    local icons: { [any]: any } = { gap = 0 }
    local pill: Element? = nil
    for index, item in items do
        local active = front[workspace.id] == item.id
        if active then
            pill = ui.box{
                key = "pill " .. workspace.id,
                align = "leading",
                dx = (index - 1) * WIDTH,
                w = WIDTH,
                h = HEIGHT,
                radius = HEIGHT / 2,
                fill = "#FFFFFF26",
                border = "#FFFFFF33",
                borderWidth = 0.5,
                animate = GLIDE,
            }
        end
        table.insert(icons, ui.stack{
            key = item.id,
            w = WIDTH,
            h = HEIGHT,
            onClick = "window focus " .. item.id,
            help = tooltip(item),
            pressScale = 0.94,
            ui.icon{
                key = "icon",
                window = item.id,
                w = ICON,
                h = ICON,
                opacity = if active then 1 else 0.6,
                hoverOpacity = 1,
                hoverScale = 1.12,
                animate = GLIDE,
            },
        })
    end

    local layers: { [any]: any } = {
        w = #items * WIDTH,
        h = HEIGHT,
        opacity = if inUse then 1 else 0.45,
        animate = 0.2,
    }
    if pill then
        table.insert(layers, pill)
    end
    table.insert(layers, ui.row(icons))
    -- Level with the menu titles, which macOS sets 1.5 points above the middle.
    return ui.column{ gap = 0, ui.stack(layers), ui.box{ w = 1, h = 3 } }
end

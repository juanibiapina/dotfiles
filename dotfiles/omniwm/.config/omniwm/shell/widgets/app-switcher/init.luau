--!strict
-- The apps of a grouped workspace, over the macOS menu bar. The app in front
-- has its icon and name in a pill, which glides to the next one on a switch.
-- init.luau groups the workspaces and says which app is in front.

local ICON = 21
local HEIGHT = 24
local EDGE = 6
local GAP = 6
local RESTING = EDGE + ICON + EDGE
local NAME = { size = 13, weight = "semibold" :: Weight }
local GLIDE = { response = 0.34, bounce = 0.18 }

local function shownApps(ctx: Context): ({ BarItem }, string?)
    for _, workspace in ctx.data.bar.workspaces do
        local front = ctx.data.vars[`front-{workspace.name}`]
        if workspace.focused and front then
            local apps: { BarItem } = {}
            for _, item in workspace.windows do
                if not item.floating then
                    table.insert(apps, item)
                end
            end
            return apps, front
        end
    end
    return {}, nil
end

function render(ctx: Context)
    local apps, front = shownApps(ctx)
    if #apps < 2 then
        return ui.box{ w = 0, h = 0 }
    end

    local nameWidths: { number } = {}
    local widest = 0
    local inUse = false
    for index, app in apps do
        nameWidths[index] = math.ceil((ctx.format.measure(app.name, NAME)))
        widest = math.max(widest, nameWidths[index])
        inUse = inUse or app.focused
    end

    -- As wide as the longest name needs, so the bar keeps its size on a switch.
    local total = #apps * RESTING + GAP + widest + 2
    local layers: { [any]: any } = { w = total, h = HEIGHT, opacity = if inUse then 1 else 0.45, animate = 0.2 }
    local x = 0
    for index, app in apps do
        local active = app.bundle == front
        local width = if active then RESTING + GAP + nameWidths[index] + 2 else RESTING
        if active then
            table.insert(layers, 1, ui.box{
                key = "pill",
                align = "leading",
                dx = x,
                w = width,
                h = HEIGHT,
                radius = HEIGHT / 2,
                fill = "#FFFFFF26",
                border = "#FFFFFF33",
                borderWidth = 0.5,
                animate = GLIDE,
            })
        end
        table.insert(layers, ui.stack{
            key = app.id,
            align = "leading",
            dx = x,
            w = width,
            h = HEIGHT,
            onClick = "window focus " .. app.id,
            help = app.name,
            pressScale = 0.94,
            animate = GLIDE,
            ui.icon{
                key = "icon",
                window = app.id,
                align = "leading",
                dx = EDGE,
                w = ICON,
                h = ICON,
                opacity = if active then 1 else 0.6,
                hoverOpacity = 1,
                hoverScale = 1.12,
                animate = GLIDE,
            },
            ui.text{
                key = "name",
                text = app.name,
                size = NAME.size,
                weight = NAME.weight,
                color = "#FFFFFFFF",
                align = "leading",
                dx = EDGE + ICON + GAP,
                opacity = if active then 1 else 0,
                animate = if active then 0.25 else 0.08,
            },
        })
        x += width
    end
    -- macOS sets its titles 1.5 points above the middle of its bar.
    return ui.column{ gap = 0, ui.stack(layers), ui.box{ w = 1, h = 3 } }
end

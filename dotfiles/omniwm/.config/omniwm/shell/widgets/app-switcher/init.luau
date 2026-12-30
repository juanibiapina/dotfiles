--!strict
-- The apps of a grouped workspace, over the macOS menu bar. The app in front
-- has its icon in a pill, which glides to the next one on a switch.
-- init.luau groups the workspaces and says which app is in front.

local ICON = 21
local HEIGHT = 24
local WIDTH = 34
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

    local inUse = false
    local icons: { [any]: any } = { gap = 0 }
    local pill: Element? = nil
    for index, app in apps do
        local active = app.bundle == front
        inUse = inUse or app.focused
        if active then
            pill = ui.box{
                key = "pill",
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
            key = app.id,
            w = WIDTH,
            h = HEIGHT,
            onClick = "window focus " .. app.id,
            help = app.name,
            pressScale = 0.94,
            ui.icon{
                key = "icon",
                window = app.id,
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
        w = #apps * WIDTH,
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

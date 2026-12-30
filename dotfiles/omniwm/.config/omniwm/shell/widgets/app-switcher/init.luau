--!strict
-- The apps of a grouped workspace, drawn like the titles in the macOS menu bar:
-- the app in front is bold, and all are dimmed while another display is in use.

-- The bar marks a window only while it has focus, so remember which was in
-- front when focus leaves the display.
local front: { [string]: string } = {}

local function shownWorkspace(ctx: Context): BarWorkspace?
    local names = ctx.data.settings and ctx.data.settings.workspaces or {}
    for _, workspace in ctx.data.bar.workspaces do
        if workspace.focused and table.find(names, workspace.name) then
            return workspace
        end
    end
    return nil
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
    local titles: { [any]: any } = { gap = 0, opacity = if inUse then 1 else 0.35 }
    for _, item in items do
        table.insert(titles, ui.row{
            key = item.id,
            h = 24,
            radius = 12,
            hover = "#FFFFFF26",
            onClick = "window focus " .. item.id,
            help = item.name,
            ui.box{ w = 10.5, h = 1 },
            ui.text{
                text = item.name,
                size = 13,
                weight = if front[workspace.id] == item.id then "bold" else "regular",
                color = "#FFFFFFFF",
            },
            ui.box{ w = 10.5, h = 1 },
        })
    end
    -- macOS sets its titles 1.5 points above the middle of its bar.
    return ui.column{ gap = 0, ui.row(titles), ui.box{ w = 1, h = 3 } }
end

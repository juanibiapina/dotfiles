-- The bar draws only the app switcher, see through and centered over the macOS
-- menu bar, which stays. fullWidth would make macOS hide its menu bar.
return {
    profile = "default",
    profiles = {
        default = {
            leading = {},
            center = { "app-switcher" },
            trailing = {},
            widgets = {
                -- init.luau keeps the chats on 7 side by side.
                ["app-switcher"] = { exclude = { "7" } },
            },
            workspaceBar = {
                position = "overlappingMenuBar",
                fullWidth = false,
                notchMode = "rightOfNotch",
                height = 30,
                reserveLayoutSpace = false,
                transparentBackground = true,
                showItemBackgrounds = false,
                systemStatsButton = false,
            },
        },
    },
}

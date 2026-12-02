---
name: home-assistant
description: Reads, controls and administers Juan's Home Assistant with the `hass` CLI and its MCP server, covering sensors, lights, plugs, rooms, floors, devices, entities, integrations, automations, dashboards and history. Use when the user mentions Home Assistant, the house automation, smart home devices, Zigbee, sensors, temperature in a room, lights, heating, or rooms and areas in the house.
---

# Home Assistant

Home Assistant runs as the podman container `homeassistant` on `mini` (NixOS service `podman-homeassistant`) and answers at https://juanibiapina.mywire.org. Zigbee devices go through Zigbee2MQTT and the Mosquitto broker on mini, and reach Home Assistant through its MQTT integration; pairing and device names are in the `Zigbee` section of `docs/mini.md` in the dotfiles.

The house, its rooms and where devices sit are in the `Smart Home` and `Lovely Girl House` notes (load the `notes` skill).

## hass

`hass` reaches everything the web UI can do: the UI itself runs on the websocket API. It prints JSON and exits non-zero with the error on stderr, so pipe it through `jq`. The token is an admin long-lived token at `~/.config/home-assistant/token`.

```
hass ws TYPE [JSON|-]          websocket command; JSON is the body without type/id, - reads stdin
hass api METHOD PATH [JSON|-]  REST under /api/
hass template TEMPLATE         render a Jinja template
```

Templates answer most read questions in one call: `states()`, `area_entities()`, `area_devices()`, `floor_areas()`, `device_attr()`, `integration_entities()`.

Websocket commands for admin work:

| Thing | Commands |
|---|---|
| Floors | `config/floor_registry/list`, `create {name, level}`, `update {floor_id, ...}`, `delete {floor_id}` |
| Rooms | `config/area_registry/list`, `create {name, floor_id}`, `update {area_id, name, floor_id}`, `delete {area_id}` |
| Devices | `config/device_registry/list`, `update {device_id, name_by_user, area_id}`, `remove_config_entry {device_id, config_entry_id}` |
| Entities | `config/entity_registry/list`, `get {entity_id}`, `update {entity_id, name, area_id, new_entity_id, disabled_by, hidden_by}`, `remove {entity_id}` |
| Actions | `call_service {domain, service, service_data, target}` |
| Dashboards | `lovelace/dashboards/list`, `lovelace/config {url_path}`, `lovelace/config/save {url_path, config}` |
| Assist exposure | `homeassistant/expose_entity {assistants: ["conversation"], entity_ids, should_expose}` |
| Logs | `system_log/list` |

REST covers the rest:

<example>
hass api GET config/config_entries/entry | jq '.[] | {entry_id, domain, title, state}'
hass api DELETE config/config_entries/entry/<entry_id>
hass api POST config/config_entries/flow '{"handler": "mcp_server"}'   # then POST config/config_entries/flow/<flow_id> with the step's fields
hass api GET config/automation/config/<id>
hass api POST config/automation/config/<id> - < automation.json        # saves and reloads
hass api GET 'history/period/2026-11-29T00:00:00+01:00?filter_entity_id=sensor.x&minimal_response'
</example>

Back up before bulk changes: `ssh mini sudo systemctl start home-assistant-backup`, which replaces the single archive described in the `Home Assistant backup` section of `docs/mini.md` in the dotfiles.

## MCP

The `mcp__home_assistant` server (Home Assistant's built-in MCP, Assist API) is a quick path for reads and device control from codemode: `homeassistant__render_template`, `history__get_history`, `homeassistant__call_action`. It sees only entities exposed to Assist and has no admin tools. Sign in again with `pi mcp login home-assistant` when it reports an auth error.

## Gotchas

- Area ids keep the name they were created with; check `config/area_registry/list` for the id behind a room name.
- Entity ids stay fixed when a device is renamed; rename entity ids only when asked, since automations and dashboards refer to them.
- The FRITZ!Box integration refuses device removal; it recreates trackers for devices on the network.
- Restart: `ssh mini sudo systemctl restart podman-homeassistant`. Log: `ssh mini sudo podman exec homeassistant tail -n 100 /config/home-assistant.log`.

import Cogl from 'gi://Cogl';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

// Height of the title strip Chrome draws on top of an app window, with the line below it.
const STRIP = 24;
const YOUTUBE = 'chrome-www.youtube.com__results-Default';

// The top bar's look is in stylesheet.css, which the shell loads by itself. This hides the title strip
// of YouTube: its content moves up under the top bar and the strip is cut off. The dock closes it.
export default class GlassExtension extends Extension {
    enable() {
        this._windows = new Map();
        global.window_manager.connectObject('map', (_wm, actor) => this._add(actor), this);
        global.get_window_actors().forEach(actor => this._add(actor));
    }

    disable() {
        global.window_manager.disconnectObject(this);
        for (const [actor, window] of this._windows) {
            window.disconnectObject(this);
            actor.disconnectObject(this);
            this._reset(actor);
        }
        this._windows = null;
    }

    _add(actor) {
        const window = actor.meta_window;
        if (window.get_wm_class() !== YOUTUBE || this._windows.has(actor))
            return;

        this._windows.set(actor, window);
        const sync = () => this._sync(actor, window);
        window.connectObject('size-changed', sync, 'notify::fullscreen', sync, this);
        // Going full screen and back replaces the layers inside the window.
        actor.connectObject('child-added', sync, 'child-removed', sync,
            'destroy', () => this._windows.delete(actor), this);
        sync();
    }

    _sync(actor, window) {
        if (window.is_fullscreen() || !window.is_maximized()) {
            this._reset(actor);
            return;
        }
        const {width, height} = window.get_buffer_rect();
        // An opaque window makes the shell skip drawing the wallpaper where the window was before the move.
        actor.get_children().forEach(child => child.set({translation_y: -STRIP, opacity: 254}));
        actor.set_clip(0, 0, width, height);
        // Fills the gap the move leaves at the bottom with the color of the page.
        actor.set_background_color(new Cogl.Color({red: 255, green: 255, blue: 255, alpha: 255}));
    }

    _reset(actor) {
        actor.get_children().forEach(child => child.set({translation_y: 0, opacity: 255}));
        actor.remove_clip();
        actor.set_background_color(null);
    }
}

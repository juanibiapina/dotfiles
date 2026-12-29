# fseventsd uses gigabytes of memory

`fseventsd` tells apps which files changed. It normally uses a few MB. A macOS bug, still open in 27.3.1, makes it [stop clearing old events](https://github.com/talkstream/fseventsd-runaway/blob/main/docs/cause.md) after enough activity. Test runs and coding agents bring that on sooner. Memory and CPU then climb until it is restarted: it reached 39 GB on mb5p in December 2026, five days after a boot.

Every Mac checks it every 30 minutes and shows a notification while it uses more than 1 GB (`nix/modules/homemanager/fseventsd-check.nix`).

## Fix

Restart the Mac. When that has to wait, restart only the service:

```bash
sudo kill -TERM "$(pgrep -x fseventsd)"
```

macOS starts a new one within seconds. `kill -9` also works, but erases the history of file events.

Some apps that were open [stop seeing file changes](https://github.com/andymboyle/stalewatch/blob/main/docs/COMPATIBILITY.md) after this, without an error:

- Restart deltoids, and dev servers and test watchers that run on Node or Bun.
- Syncthing registers its folders again by itself.
- Herdr is not tested. It uses the same watcher library as deltoids.

# Piano recordings

The Macs record everything played on the Yamaha ARIUS while it is connected over USB and the Mac is awake. The launchd agent `piano-recorder` ([`recorder.c`](../piano/recorder.c), [`piano-recorder.nix`](../nix/modules/homemanager/piano-recorder.nix)) runs on macm1 and mb5p. CoreMIDI wakes it when a message arrives. Its log is `~/Library/Logs/piano-recorder.log`.

`dev piano sessions` lists what was played, and `dev piano export` turns a session into a `.mid` file.

## Data

The data lives in the Syncthing folder `~/Sync/piano`, shared by mini, macm1 and mb5p. mini keeps replaced and deleted files in `.stversions`, and its nightly backup includes the folder.

`events/<host>/<YYYY-MM-DD>.tsv` has one line per event, written as it happens: time in Unix microseconds, event (`connect`, `disconnect` or `midi`), and the MIDI bytes in hex. A `midi` line can hold several messages. Clock and active sensing bytes are left out.

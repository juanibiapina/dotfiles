{ pkgs }:

pkgs.runCommandCC "piano-recorder" { meta.platforms = pkgs.lib.platforms.darwin; } ''
  mkdir -p $out/bin
  $CC -Wall -Werror -O2 ${../../piano/recorder.c} -o $out/bin/piano-recorder \
    -framework CoreMIDI -framework CoreFoundation
''

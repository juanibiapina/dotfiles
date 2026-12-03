{ ... }:

{
  services.wyoming.faster-whisper.servers.main = {
    enable = true;
    uri = "tcp://127.0.0.1:10300";
    language = "en";
    sttLibrary = "faster-whisper";
    model = "base-int8";
    beamSize = 1;
  };

  services.wyoming.faster-whisper.servers.tiny = {
    enable = true;
    uri = "tcp://127.0.0.1:10301";
    language = "en";
    sttLibrary = "faster-whisper";
    model = "tiny.en";
    beamSize = 1;
  };

  services.wyoming.piper.servers.main = {
    enable = true;
    uri = "tcp://127.0.0.1:10200";
    voice = "en_US-lessac-medium";
  };
}

{
  lib,
  stdenv,
  fetchurl,
  autoPatchelfHook,
  zlib,
}:

let
  version = "0.23.5";
  build = "3373";
  hash = "sha256-Xkx0YgESHuw77eQeZUDWbzQePm0Fx7oIdENd/XpCIko=";
in
stdenv.mkDerivation {
  pname = "gitbutler-cli";
  inherit version;

  src = fetchurl {
    url = "https://releases.gitbutler.com/releases/release/${version}-${build}/linux/x86_64/but";
    inherit hash;
  };

  dontUnpack = true;

  nativeBuildInputs = [ autoPatchelfHook ];
  buildInputs = [
    zlib
    stdenv.cc.cc.lib
  ];

  installPhase = ''
    runHook preInstall
    install -Dm755 $src $out/bin/but
    runHook postInstall
  '';

  meta = {
    description = "GitButler's but CLI, from the latest release";
    homepage = "https://gitbutler.com";
    license = lib.licenses.fsl11Mit;
    mainProgram = "but";
    platforms = [ "x86_64-linux" ];
    sourceProvenance = [ lib.sourceTypes.binaryNativeCode ];
  };
}

{ writeShellApplication, openssl }:

writeShellApplication {
  name = "install-signed-app";
  runtimeInputs = [ openssl ];
  text = builtins.readFile ./install-signed-app.sh;
}

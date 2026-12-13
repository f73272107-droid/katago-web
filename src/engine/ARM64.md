# ARM64 KataGo runtime connection

`create-engine.js` connects the existing 19x19 adapter to the managed GTP subprocess. It reads:

- `KATAGO_EXECUTABLE`: required absolute path to the KataGo executable.
- `KATAGO_ARGS_JSON`: optional JSON array of arguments, for example `["gtp","-config","/opt/katago/gtp.cfg"]`.
- `KATAGO_CWD`: optional absolute working directory.
- `KATAGO_COMMAND_TIMEOUT_MS`: optional command timeout in milliseconds (default 30000).

Example ARM64 host configuration:

```sh
export KATAGO_EXECUTABLE=/opt/katago/bin/katago
export KATAGO_ARGS_JSON='["gtp","-config","/opt/katago/gtp.cfg"]'
export KATAGO_CWD=/opt/katago
```

The target host must provide an ARM64/AArch64-compatible KataGo build, a compatible neural-network weights file referenced by the GTP config, and sufficient RAM/CPU. Check the host architecture with `uname -m` (expected `aarch64`) and the binary format with `file "$KATAGO_EXECUTABLE"` before starting the web service.

The repository Dockerfile currently builds a Node-only image; it does not bundle KataGo or model weights. The environment wiring and mocked integration tests are in place, but a real ARM64 process has not yet been launched because no ARM64 host, executable, or weights file is attached to this development environment. Do not treat mocked CI as proof of real-engine strength or runtime compatibility.

The integration currently initializes Chinese rules, 19x19 board size, and 7.5 komi. It exposes GTP move, pass, undo, reset, and genmove operations. Application-level match/session wiring and production deployment remain separate steps.
# KataGo subprocess manager

`createKataGoProcess(options)` implements the `command(text): Promise<string>` client contract used by `createKataGoAdapter`.

Example:

```js
import { createKataGoProcess } from "./katago-process.js";
const client = createKataGoProcess({
  executable: "/opt/katago/bin/katago",
  args: ["gtp", "-config", "/opt/katago/gtp.cfg"],
  cwd: "/opt/katago",
  commandTimeoutMs: 30_000,
});
```

The executable and optional working directory must be absolute paths. The process always starts with `shell: false`; arguments are passed as an array. GTP requests are serialized, responses are framed by the protocol blank line, and a timed-out command terminates the child process.

Call `stop()` during application shutdown. The automated tests inject a fake spawn implementation and require no KataGo binary, model weights, ARM hardware, or network.

This module currently handles GTP process transport only; Analysis Engine JSON, model provisioning, OS resource limits, and replaying an existing match are separate follow-up work.
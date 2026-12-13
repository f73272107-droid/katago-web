# KataGo engine adapter (mock-tested)

This milestone adds a transport-independent GTP adapter. It does not start a
KataGo process and does not claim that a real engine is connected.

## Client contract

Provide an object with:

```js
{
  async command(commandText) {
    // Send one GTP command and resolve with its response payload as text.
  }
}
```

The adapter owns GTP coordinate conversion and the initial 19x19 Chinese-rules
setup. The authoritative match state remains in `src/session.js`; callers must
validate generated moves through the match API before applying them to a game.

## Example

```js
import { createKataGoAdapter } from "./engine-adapter.js";

const engine = createKataGoAdapter({ client: gtpClient });
await engine.initialize();
await engine.playMove("B", 3, 3);
const suggestion = await engine.genMove("W");
// suggestion: { color: "W", type: "move", x, y, vertex }
```

Generated results have `type: "move"`, `"pass"`, or `"resign"`.
The caller is responsible for handling pass/resignation and checking ordinary
moves with the official match rules before changing the match state.

## Tests

Run `npm test`. The adapter tests use a fake GTP client and do not require a
KataGo binary, model weights, network access, or an ARM server.

Analysis Engine JSON support, subprocess lifecycle management, and real
KataGo integration are intentionally separate follow-up work.

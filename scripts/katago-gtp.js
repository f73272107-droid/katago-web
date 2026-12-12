import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const LETTERS = "ABCDEFGHJKLMNOPQRST";

function vertexToPoint(vertex) {
  if (vertex.toLowerCase() === "pass") return { pass: true };
  if (vertex.toLowerCase() === "resign") return { resign: true };
  const match = /^([A-HJ-T])(\d{1,2})$/i.exec(vertex);
  if (!match) throw new Error(`KataGo returned an invalid GTP vertex: ${vertex}`);
  const x = LETTERS.indexOf(match[1].toUpperCase());
  const row = Number(match[2]);
  if (x < 0 || row < 1 || row > 19) throw new Error(`KataGo returned an out-of-board vertex: ${vertex}`);
  return { x, y: 19 - row };
}

export class KataGoGtp {
  constructor({ binary = process.env.KATAGO_PATH, config = process.env.KATAGO_CONFIG, model = process.env.KATAGO_MODEL } = {}) {
    this.binary = binary;
    this.config = config;
    this.model = model;
    this.child = null;
    this.pending = null;
    this.nextId = 1;
    this.buffer = [];
    this.queue = Promise.resolve();
    this.genmoveQueue = Promise.resolve();
  }

  configured() {
    return Boolean(this.binary && this.config && this.model);
  }

  async start() {
    if (this.child && this.child.exitCode === null) return;
    if (!this.configured()) throw new Error("KataGo is not configured. Set KATAGO_PATH, KATAGO_CONFIG and KATAGO_MODEL.");
    const args = ["gtp", "-config", this.config, "-model", this.model];
    this.child = spawn(this.binary, args, { stdio: ["pipe", "pipe", "inherit"] });
    const output = createInterface({ input: this.child.stdout });
    output.on("line", (line) => this.#onLine(line));
    this.child.on("error", (error) => this.#fail(error));
    this.child.on("exit", (code) => this.#fail(new Error(`KataGo exited (${code ?? "unknown"}).`)));
  }

  #onLine(line) {
    if (!this.pending) return;
    if (/^[=?]\s*\d+\s*/.test(line)) {
      this.pending.failed = line.startsWith("?");
      this.buffer = [line.replace(/^[=?]\s*\d+\s*/, "")];
      this.pending.started = true;
    } else if (this.pending.started && line === "") {
      const response = this.buffer.join("\n").trim();
      const pending = this.pending;
      this.pending = null;
      clearTimeout(pending.timeout);
      if (pending.failed) pending.reject(new Error(response || "KataGo GTP command failed."));
      else pending.resolve(response);
    } else if (this.pending.started) {
      this.buffer.push(line);
    }
  }

  #fail(error) {
    if (this.pending) {
      clearTimeout(this.pending.timeout);
      this.pending.reject(error);
      this.pending = null;
    }
    this.child = null;
  }

  command(command) {
    const operation = async () => {
      if (!this.child || this.child.exitCode !== null) await this.start();
      const id = this.nextId++;
      return new Promise((resolve, reject) => {
        this.buffer = [];
        this.pending = {
          resolve, reject, started: false, failed: false,
          timeout: setTimeout(() => {
            this.pending = null;
            reject(new Error(`KataGo GTP timeout: ${command}`));
            this.child?.kill();
            this.child = null;
          }, 120000),
        };
        this.child.stdin.write(`${id} ${command}\n`);
      });
    };
    const result = this.queue.then(operation);
    this.queue = result.catch(() => {});
    return result;
  }

  genmove(position) {
    const operation = () => this.#genmove(position);
    const result = this.genmoveQueue.then(operation);
    this.genmoveQueue = result.catch(() => {});
    return result;
  }

  async #genmove({ history, color, komi = 7.5 }) {
    if (!Array.isArray(history) || history.length > 2000 || !["B", "W"].includes(color)) {
      throw new TypeError("Invalid KataGo position request.");
    }
    await this.command("boardsize 19");
    await this.command("clear_board");
    await this.command("kata-set-rules chinese");
    await this.command(`komi ${komi}`);
    for (const move of history) {
      if (!move || !["B", "W"].includes(move.color)) throw new TypeError("Invalid move history.");
      if (move.pass === true) await this.command(`play ${move.color} pass`);
      else {
        if (!Number.isInteger(move.x) || !Number.isInteger(move.y) || move.x < 0 || move.x > 18 || move.y < 0 || move.y > 18) {
          throw new TypeError("Invalid move coordinate in history.");
        }
        const vertex = `${LETTERS[move.x]}${19 - move.y}`;
        await this.command(`play ${move.color} ${vertex}`);
      }
    }
    const result = await this.command(`genmove ${color}`);
    return vertexToPoint(result.split(/\s+/)[0]);
  }

  async close() {
    if (this.child) {
      try { await this.command("quit"); } catch {}
      this.child.kill();
      this.child = null;
    }
  }
}

import test from "node:test";
import assert from "node:assert/strict";

class FakeElement {
  constructor(tag = "div") {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.classList = { add: (...names) => { this.classes ??= new Set(); names.forEach((name) => this.classes.add(name)); } };
    this.textContent = "";
    this.hidden = false;
  }
  append(...items) { for (const item of items) item.parent = this; this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; for (const item of items) item.parent = this; }
  querySelector(selector) {
    if (selector === "[data-action=\"katago\"]") {
      const visit = (element) => {
        for (const child of element.children) {
          if (child.dataset.action === "katago") return child;
          const nested = visit(child);
          if (nested) return nested;
        }
        return null;
      };
      return visit(this);
    }
    return null;
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  closest(selector) {
    if (selector === "button[data-index]" && this.dataset.index !== undefined) return this;
    if (selector === "button[data-action]" && this.dataset.action !== undefined) return this;
    return null;
  }
  click() {
    const event = { target: this };
    for (let current = this; current; current = current.parent) current.listeners.click?.(event);
  }
}

test("browser module mounts a 19x19 board and handles a real board click through the match API", async () => {
  const ids = ["board", "column-labels", "row-labels", "phase", "turn", "move-number", "black-captures", "white-captures", "actions", "message", "score-result", "referee-log", "undo", "new-game"];
  const elements = new Map(ids.map((id) => [id, new FakeElement(id === "board" ? "div" : "section")]));
  globalThis.document = {
    querySelector(selector) { return elements.get(selector.slice(1)); },
    createElement(tag) { return new FakeElement(tag); },
  };
  try {
    await import("../src/main.js?browser-dom-smoke");
    const board = elements.get("board");
    assert.equal(board.children.length, 361);
    assert.equal(elements.get("move-number").textContent, "0");
    assert.match(elements.get("referee-log").textContent, /黑 0 次 · 白 0 次/);

    const firstPoint = board.children[0];
    assert.equal(firstPoint.parent, board);
    assert.equal(typeof board.listeners.click, "function");
    board.listeners.click({ target: firstPoint });
    assert.equal(elements.get("move-number").textContent, "1");
    assert.equal(elements.get("turn").textContent, "白棋行棋");
    assert.equal(board.children[0].children.length, 1);
    assert.equal(elements.get("undo").disabled, false);

    elements.get("undo").click();
    assert.equal(elements.get("move-number").textContent, "0");
    assert.equal(elements.get("turn").textContent, "黑棋行棋");
    assert.equal(board.children[0].children.length, 0);
    assert.equal(elements.get("undo").disabled, true);
  } finally {
    delete globalThis.document;
  }
});


test("browser module completes pass, dead-stone agreement, and Chinese area scoring through UI actions", async () => {
  const ids = ["board", "column-labels", "row-labels", "phase", "turn", "move-number", "black-captures", "white-captures", "actions", "message", "score-result", "referee-log", "undo", "new-game"];
  const elements = new Map(ids.map((id) => [id, new FakeElement(id === "board" ? "div" : "section")]));
  globalThis.document = {
    querySelector(selector) { return elements.get(selector.slice(1)); },
    createElement(tag) { return new FakeElement(tag); },
  };
  const clickAction = (name) => {
    const button = elements.get("actions").children.find((child) => child.dataset.action === name);
    assert.ok(button, `expected action button: ${name}`);
    button.click();
  };
  try {
    await import("../src/main.js?browser-dom-scoring");
    const board = elements.get("board");

    // Put one black stone on the board, then pass twice to enter scoring.
    board.children[0].click();
    clickAction("pass");
    clickAction("pass");
    assert.equal(elements.get("phase").textContent, "终局死子确认");
    assert.ok(elements.get("actions").children.some((child) => child.dataset.action === "black-proposal"));

    // Select the black group and have both sides agree that it is dead.
    elements.get("board").children[0].click();
    clickAction("black-proposal");
    clickAction("white-proposal");
    assert.equal(elements.get("phase").textContent, "对局已结束");
    assert.ok(elements.get("actions").children.some((child) => child.dataset.action === "score"));

    clickAction("score");
    assert.equal(elements.get("score-result").hidden, false);
    assert.match(elements.get("score-result").textContent, /贴目 7\.5/);
    assert.match(elements.get("score-result").textContent, /白胜/);

    // The new-game control must reset the board, move number, and phase.
    elements.get("new-game").click();
    assert.equal(elements.get("move-number").textContent, "0");
    assert.equal(elements.get("phase").textContent, "对局进行中");
    assert.equal(elements.get("board").children[0].children.length, 0);
  } finally {
    delete globalThis.document;
  }
});

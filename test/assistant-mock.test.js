import test from "node:test";
import assert from "node:assert/strict";
import { buildMockReply } from "../src/assistant.js";

test("empty questions receive a prompt", () => assert.match(buildMockReply(" "), /输入/));
test("rules questions defer to the rules engine", () => assert.match(buildMockReply("中国规则如何计分？"), /规则引擎/));
test("win-rate questions do not invent KataGo analysis", () => assert.match(buildMockReply("请分析胜率"), /不会伪造胜率/));
test("context is displayed without mutating a game", () => assert.match(buildMockReply("你好", { moveNumber: 12 }), /12/));

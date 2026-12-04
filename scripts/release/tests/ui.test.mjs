import assert from "node:assert/strict";
import { test } from "node:test";

import {
  displayWidth,
  formatBytes,
  formatDuration,
  ProgressUI,
  truncate,
} from "../ui.mjs";

function fakeStream() {
  const chunks = [];
  return {
    isTTY: false,
    columns: 100,
    chunks,
    write(value) {
      chunks.push(String(value));
      return true;
    },
    text() {
      return chunks.join("");
    },
  };
}

test("formatDuration", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(65_000), "1:05");
  assert.equal(formatDuration(3_725_000), "1:02:05");
});

test("formatBytes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(58 * 1024 * 1024), "58 MB");
});

test("truncate respeita a largura", () => {
  assert.equal(truncate("abcdef", 10), "abcdef");
  assert.equal(truncate("abcdef", 4), "abc…");
});

test("percentagem global normaliza os pesos e ignora passos saltados", () => {
  const stream = fakeStream();
  const ui = new ProgressUI({
    steps: [
      { id: "a", label: "A", weight: 50 },
      { id: "b", label: "B", weight: 50 },
    ],
    stream,
  });
  assert.equal(ui.overall(), 0);
  ui.begin("a");
  ui.progress("a", 0.5);
  assert.equal(ui.overall(), 0.25);
  ui.succeed("a");
  assert.equal(ui.overall(), 0.5);
  ui.skip("b", "nada a fazer");
  assert.equal(ui.overall(), 1);
});

test("progresso nunca anda para trás", () => {
  const stream = fakeStream();
  const ui = new ProgressUI({
    steps: [{ id: "a", label: "A", weight: 1 }],
    stream,
  });
  ui.begin("a");
  ui.progress("a", 0.6);
  ui.progress("a", 0.2);
  assert.equal(ui.step("a").progress, 0.6);
});

test("displayWidth contabiliza emojis/símbolos largos como 2 colunas e ignora ANSI", () => {
  assert.equal(displayWidth("abc"), 3);
  assert.equal(displayWidth("\x1b[32mabc\x1b[0m"), 3);
  assert.equal(displayWidth("⏱ 1:05"), 7);
});

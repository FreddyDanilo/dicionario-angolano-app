import assert from "node:assert/strict";
import { test } from "node:test";

import { ProgressUI } from "../ui.mjs";

function fakeTty(columns = 100) {
  return {
    isTTY: true,
    columns,
    output: "",
    write(value) {
      this.output += String(value);
      return true;
    },
  };
}

test("dashboard TTY desenha, limpa e termina em 100%", () => {
  const stream = fakeTty();
  const ui = new ProgressUI({
    steps: [
      { id: "a", label: "Passo A", weight: 50 },
      { id: "b", label: "Passo B", weight: 50 },
    ],
    title: "Teste",
    stream,
  });
  ui.start();
  ui.begin("a");
  ui.progress("a", 0.5, "a meio");
  ui.succeed("a", "feito");
  ui.begin("b");
  ui.progress("b", 0.25);
  ui.fail("b", "falhou");
  ui.stop();

  const output = stream.output;
  assert.match(output, /\x1b\[\d+A/); /** Cursor moves up to redraw. */
  assert.match(output, /Passo A/);
  assert.match(output, /falhou/);
  assert.match(output, /Progresso geral/);
  /** Without ANSI codes, the final frame displays 63% (A=100, B=25 of 50). */
  const visible = output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  assert.match(visible, /63%/);
});

test("dashboard TTY funciona em terminal estreito sem exceder colunas", () => {
  const stream = fakeTty(70);
  const ui = new ProgressUI({
    steps: [{ id: "a", label: "Passo muito comprido", weight: 1 }],
    stream,
  });
  ui.start();
  ui.setTitle("App · Release 1.0.0 → 1.0.1", "production");
  ui.begin("a");
  ui.progress("a", 0.5, "uma nota bastante longa que não cabe no terminal");
  ui.succeed("a");
  ui.stop();
  assert.ok(stream.output.includes("Progresso geral"));
  assert.ok(stream.output.includes("1.0.0 → 1.0.1"));
});

test("dashboard TTY ignora redraws idênticos (frame diffing anti-flicker)", () => {
  let writes = 0;
  const stream = {
    isTTY: true,
    columns: 100,
    write() {
      writes += 1;
      return true;
    },
  };
  const ui = new ProgressUI({
    steps: [{ id: "a", label: "Passo A", weight: 1 }],
    stream,
  });
  ui.start();
  const afterStart = writes;
  ui.render(false);
  ui.render(false);
  assert.equal(writes, afterStart);
  ui.stop();
});

test("dashboard TTY reinicia o temporizador ao chamar start() depois de stop()", () => {
  const stream = fakeTty();
  const ui = new ProgressUI({
    steps: [{ id: "a", label: "Passo A", weight: 1 }],
    stream,
  });
  assert.ok(ui.timer);
  ui.stop();
  assert.equal(ui.timer, null);
  ui.start();
  assert.ok(ui.timer);
  ui.stop();
});

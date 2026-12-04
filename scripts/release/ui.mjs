/**
 * Zero-flicker terminal progress UI for `npm run release` and `npm run preview:*`.
 *
 * TTY: renders a fixed-height dashboard in a single atomic `stream.write()` call
 * (wrapped in DEC Synchronized Output `\x1b[?2026h...\x1b[?2026l` with hidden cursor
 * on real OS terminal file descriptors), coalescing rapid progress updates at 5 fps
 * and skipping identical frames. Non-TTY (CI, piped output): plain lines.
 */

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const ASCII_FRAMES = ["|", "/", "-", "\\"];

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
};

const ANSI_STRIP_REGEX = /\u001b\[[?0-9;]*[A-Za-z]/g;

/**
 * Formats a duration in milliseconds as `m:ss` or `h:mm:ss`.
 *
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, "0");
  if (hours > 0) return `${hours}:${mm}:${String(seconds).padStart(2, "0")}`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Formats a byte count using human-readable units (`B`, `KB`, `MB`, `GB`).
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  );
  const value = bytes / 1024 ** exponent;
  const decimals = exponent === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(decimals)} ${units[exponent]}`;
}

/**
 * Truncates text to fit within `width` characters, appending an ellipsis when clipped.
 *
 * @param {unknown} text
 * @param {number} width
 * @returns {string}
 */
export function truncate(text, width) {
  const value = String(text ?? "");
  if (width <= 0) return "";
  if (value.length <= width) return value;
  if (width <= 1) return value.slice(0, width);
  return `${value.slice(0, width - 1)}…`;
}

/**
 * Returns true when a Unicode code point occupies 2 terminal columns (emojis,
 * watch/hourglass symbols, CJK ideographs, fullwidth forms).
 *
 * @param {number} code
 * @returns {boolean}
 */
function isWideCodePoint(code) {
  if (code >= 0x1f000) return true;
  if (code >= 0x231a && code <= 0x23fa) return true; // ⌚..⏱..⏺
  if (code >= 0x2600 && code <= 0x27bf) return true;
  if (
    code >= 0x1100 &&
    (code <= 0x115f ||
      code === 0x2329 ||
      code === 0x232a ||
      (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe19) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6))
  ) {
    return true;
  }
  return false;
}

/**
 * Returns the visual column width of a string in a monospace terminal,
 * excluding ANSI/DEC escape sequences and accounting for 2-column symbols/emojis.
 *
 * @param {unknown} value
 * @returns {number}
 */
export function displayWidth(value) {
  const plain = String(value ?? "").replace(ANSI_STRIP_REGEX, "");
  let cols = 0;
  for (const ch of plain) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0xfe0f || cp === 0x200d) continue;
    cols += isWideCodePoint(cp) ? 2 : 1;
  }
  return cols;
}

/**
 * Returns the printable character length of a string excluding ANSI escape codes.
 *
 * @param {unknown} value
 * @returns {number}
 */
export function visibleLength(value) {
  return String(value ?? "").replace(ANSI_STRIP_REGEX, "").length;
}

/**
 * Truncates plain text so its terminal column width never exceeds `maxColumns`.
 *
 * @param {unknown} text
 * @param {number} maxColumns
 * @returns {string}
 */
function truncateColumns(text, maxColumns) {
  const value = String(text ?? "");
  if (maxColumns <= 0) return "";
  if (displayWidth(value) <= maxColumns) return value;
  if (maxColumns <= 1) return "…";
  let cols = 0;
  let out = "";
  for (const ch of value) {
    const cp = ch.codePointAt(0) ?? 0;
    const w = cp === 0xfe0f || cp === 0x200d ? 0 : isWideCodePoint(cp) ? 2 : 1;
    if (cols + w > maxColumns - 1) break;
    out += ch;
    cols += w;
  }
  return `${out}…`;
}

/**
 * Builds ANSI color helper functions that become no-ops when color is disabled.
 *
 * @param {{ enabled: boolean, ascii: boolean }} options
 */
export function createPalette({ enabled, ascii }) {
  const paint = (code) => (text) =>
    enabled ? `${code}${text}${ANSI.reset}` : String(text);
  return {
    bold: paint(ANSI.bold),
    dim: paint(ANSI.dim),
    red: paint(ANSI.red),
    green: paint(ANSI.green),
    yellow: paint(ANSI.yellow),
    cyan: paint(ANSI.cyan),
    ascii,
  };
}

/** Interactive zero-flicker TTY progress dashboard with plain-line fallback for non-TTY output. */
export class ProgressUI {
  constructor({
    steps,
    title = "Release",
    subtitle = "",
    verbose = false,
    color = null,
    stream = process.stdout,
  }) {
    this.steps = steps.map((step, index) => ({
      ...step,
      weight: Number.isFinite(step.weight) && step.weight > 0 ? step.weight : 1,
      index,
      status: "pending",
      progress: 0,
      note: "",
      startedAt: null,
      endedAt: null,
    }));
    this.title = title;
    this.subtitle = subtitle;
    this.verbose = verbose;
    this.stream = stream;
    this.interactive = Boolean(stream.isTTY);
    /** Emit DEC private cursor/sync modes only on real OS terminal descriptors. */
    this.realTty = Boolean(this.interactive && typeof stream.fd === "number");
    this.ascii = !this.supportsUnicode();
    const wantColor =
      color === null
        ? Boolean(stream.isTTY) && !process.env.NO_COLOR && !process.env.CI
        : Boolean(color) && Boolean(stream.isTTY);
    this.palette = createPalette({ enabled: wantColor, ascii: this.ascii });
    this.height = 0;
    this.dirty = false;
    this.timer = null;
    this.cursorHidden = false;
    this.lastFrame = "";
    this.recentLogs = [];
    this.startedAt = Date.now();
    this.onProcessExit = () => this.restoreTerminal();
    if (this.interactive) this.startTimer();
  }

  supportsUnicode() {
    if (process.platform === "win32") return false;
    if (process.env.TERM === "dumb") return false;
    const locale =
      process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || "";
    return !/^(C|POSIX)$/i.test(locale);
  }

  hideCursor() {
    if (!this.realTty || this.cursorHidden) return;
    this.cursorHidden = true;
    process.on("exit", this.onProcessExit);
    this.stream.write("\x1b[?25l");
  }

  restoreTerminal() {
    if (!this.realTty || !this.cursorHidden) return;
    this.cursorHidden = false;
    process.removeListener("exit", this.onProcessExit);
    try {
      this.stream.write("\x1b[?2026l\x1b[?25h");
    } catch {
      /** Ignore write errors on closed stdout during process exit. */
    }
  }

  startTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.interactive) {
        this.render();
      }
    }, 200);
    this.timer.unref?.();
  }

  start() {
    if (!this.interactive) return;
    this.hideCursor();
    this.startTimer();
    this.render(true);
  }

  /**
   * Updates the dashboard header title and optional subtitle dynamically.
   *
   * @param {string} title
   * @param {string} [subtitle]
   */
  setTitle(title, subtitle = this.subtitle) {
    this.title = title;
    this.subtitle = subtitle;
    this.dirty = true;
    if (this.interactive) this.render(true);
  }

  get elapsed() {
    return Date.now() - this.startedAt;
  }

  step(id) {
    const step = this.steps.find((candidate) => candidate.id === id);
    if (!step) throw new Error(`Passo desconhecido: ${id}`);
    return step;
  }

  begin(id, note = "") {
    const step = this.step(id);
    step.status = "running";
    step.startedAt = step.startedAt ?? Date.now();
    step.progress = Math.max(step.progress, 0);
    if (note) step.note = note;
    this.dirty = true;
    if (!this.interactive) {
      this.stream.write(
        `\n${this.palette.cyan("▶")} [${step.index + 1}/${this.steps.length}] ${step.label}\n`
      );
      return;
    }
    this.render(true);
  }

  progress(id, fraction, note) {
    const step = this.step(id);
    const clamped = Math.min(1, Math.max(0, Number(fraction) || 0));
    if (clamped > step.progress + 0.0005) {
      step.progress = clamped;
      this.dirty = true;
    }
    if (note) this.note(id, note);
    if (!this.interactive) this.maybePrintProgress(step);
  }

  note(id, note) {
    const step = this.step(id);
    const value = String(note ?? "").replace(/\s+/g, " ").trim();
    if (!value || value === step.note) return;
    step.note = value;
    this.dirty = true;
    if (this.verbose) this.pushLog(`[${step.id}] ${value}`);
  }

  pushLog(line) {
    this.recentLogs.push(line);
    if (this.recentLogs.length > 3) this.recentLogs.shift();
    this.dirty = true;
    if (!this.interactive) this.stream.write(`   │ ${line}\n`);
  }

  succeed(id, note = "concluído") {
    const step = this.step(id);
    step.status = "ok";
    step.endedAt = Date.now();
    step.progress = 1;
    step.note = note;
    this.dirty = true;
    if (!this.interactive) {
      this.stream.write(
        `${this.palette.green("✔")} [${step.index + 1}/${this.steps.length}] ${step.label} - ${note} (${formatDuration(this.duration(step))})\n`
      );
      return;
    }
    this.render(true);
  }

  fail(id, message) {
    const step = this.step(id);
    step.status = "failed";
    step.endedAt = Date.now();
    step.note = String(message ?? "erro").split("\n")[0];
    this.dirty = true;
    if (!this.interactive) {
      this.stream.write(
        `${this.palette.red("✖")} [${step.index + 1}/${this.steps.length}] ${step.label} - ${step.note}\n`
      );
      return;
    }
    this.render(true);
  }

  skip(id, note = "ignorado") {
    const step = this.step(id);
    step.status = "skipped";
    step.endedAt = Date.now();
    step.note = note;
    step.progress = 1;
    this.dirty = true;
    if (!this.interactive) {
      this.stream.write(
        `${this.palette.dim("·")} [${step.index + 1}/${this.steps.length}] ${step.label} - ${note}\n`
      );
      return;
    }
    this.render(true);
  }

  duration(step) {
    if (!step.startedAt) return 0;
    return (step.endedAt ?? Date.now()) - step.startedAt;
  }

  overall() {
    const active = this.steps.filter((step) => step.status !== "skipped");
    const totalWeight = active.reduce((sum, step) => sum + step.weight, 0);
    if (totalWeight === 0) return 1;
    const done = active.reduce(
      (sum, step) => sum + step.weight * Math.min(1, step.progress),
      0
    );
    return Math.min(1, done / totalWeight);
  }

  maybePrintProgress(step) {
    const now = Date.now();
    const percent = Math.floor(step.progress * 100);
    const last = step.lastPrinted ?? { percent: -1, at: 0 };
    if (percent >= last.percent + 10 || now - last.at > 30_000) {
      step.lastPrinted = { percent, at: now };
      this.stream.write(
        `  ${this.palette.dim("…")} ${step.label}: ${percent}%${step.note ? ` - ${truncate(step.note, 100)}` : ""}\n`
      );
    }
  }

  buildLines() {
    /** Keep a 1-column safety margin so terminals never auto-wrap a full-width row. */
    const rawCols = Math.max(60, this.stream.columns || 100);
    const columns = rawCols - 1;
    const { bold, dim, green, red, cyan, yellow } = this.palette;
    const lines = [];

    const headerPlain = `${this.title}${this.subtitle ? ` · ${this.subtitle}` : ""}`;
    lines.push(bold(truncateColumns(headerPlain, columns)));
    lines.push(dim("─".repeat(columns)));

    const labels = this.steps.map((step) => step.label);
    const labelWidth = Math.min(
      Math.max(...labels.map((label) => displayWidth(label))),
      Math.max(18, Math.floor(columns * 0.32))
    );
    const barWidth = columns >= 95 ? 14 : 10;
    const frame = this.ascii
      ? ASCII_FRAMES[Math.floor(Date.now() / 200) % ASCII_FRAMES.length]
      : FRAMES[Math.floor(Date.now() / 160) % FRAMES.length];

    for (const step of this.steps) {
      const number = `${step.index + 1}/${this.steps.length}`;
      let icon;
      let color;
      if (step.status === "ok") {
        icon = this.ascii ? "OK" : "✔";
        color = green;
      } else if (step.status === "failed") {
        icon = this.ascii ? "XX" : "✖";
        color = red;
      } else if (step.status === "skipped") {
        icon = this.ascii ? "- " : "·";
        color = dim;
      } else if (step.status === "running") {
        icon = frame;
        color = cyan;
      } else {
        icon = this.ascii ? ". " : "·";
        color = dim;
      }

      const percent = Math.round(step.progress * 100);
      const bar = this.bar(step.progress, barWidth, step.status);
      const percentLabel = `${String(percent).padStart(3, " ")}%`;
      const elapsed = step.startedAt ? formatDuration(this.duration(step)) : "";
      const shortLabel = truncateColumns(step.label, labelWidth);
      const padSpaces = " ".repeat(Math.max(0, labelWidth - displayWidth(shortLabel)));

      const leftCols = displayWidth(icon) + 1 + 4 + 1 + labelWidth;
      const rightCols = 1 + barWidth + 1 + 4 + 1 + 5;
      const noteWidth = columns - leftCols - rightCols - 2;

      let line = `${color(icon)} ${dim(number.padEnd(4))} ${shortLabel}${padSpaces} ${bar} ${percentLabel} ${dim(elapsed.padStart(5))}`;
      if (step.note && noteWidth >= 10) {
        const noteColor =
          step.status === "failed" ? red : step.status === "ok" ? dim : yellow;
        line += `  ${noteColor(truncateColumns(step.note, noteWidth))}`;
      }
      lines.push(line);
    }

    lines.push(dim("─".repeat(columns)));
    const overallPercent = Math.round(this.overall() * 100);
    const timerText = this.ascii
      ? `T ${formatDuration(this.elapsed)}`
      : `⏱ ${formatDuration(this.elapsed)}`;
    const footerFixedCols = displayWidth("Progresso geral") + 1 + 1 + 4 + 2 + displayWidth(timerText);
    const overallBarWidth = Math.min(28, Math.max(12, columns - footerFixedCols));
    const overallBar = this.bar(this.overall(), overallBarWidth, "running");
    lines.push(
      `${bold("Progresso geral")} ${overallBar} ${bold(String(overallPercent).padStart(3, " "))}%  ${dim(timerText)}`
    );

    if (this.verbose && this.recentLogs.length > 0) {
      for (const log of this.recentLogs) {
        lines.push(dim(truncateColumns(`   │ ${log}`, columns)));
      }
    }

    return lines;
  }

  bar(fraction, width, status) {
    const filled = Math.round(Math.min(1, Math.max(0, fraction)) * width);
    const on = this.ascii ? "#" : "█";
    const off = this.ascii ? "-" : "░";
    const text = on.repeat(filled) + off.repeat(Math.max(0, width - filled));
    if (status === "failed") return this.palette.red(text);
    if (status === "ok") return this.palette.green(text);
    if (status === "pending" || status === "skipped") return this.palette.dim(text);
    return this.palette.cyan(text);
  }

  /**
   * Atomically rewrites the dashboard block in a single `stream.write()` call
   * so the terminal never flashes a blank frame between clear and draw.
   *
   * @param {boolean} [force=false]
   */
  render(force = false) {
    if (!this.interactive) return;
    const lines = this.buildLines();
    const frameKey = lines.join("\n");
    if (!force && frameKey === this.lastFrame && lines.length === this.height) {
      this.dirty = false;
      return;
    }

    let out = "";
    if (this.realTty) out += "\x1b[?2026h";
    if (this.height > 0) {
      out += `\x1b[${this.height}A`;
    }
    for (const line of lines) {
      out += `\r\x1b[2K${line}\n`;
    }
    if (this.height > lines.length) {
      const extra = this.height - lines.length;
      for (let i = 0; i < extra; i++) {
        out += "\r\x1b[2K\n";
      }
      out += `\x1b[${extra}A`;
    }
    if (this.realTty) out += "\x1b[?2026l";

    this.stream.write(out);
    this.height = lines.length;
    this.lastFrame = frameKey;
    this.dirty = false;
  }

  clearBlockBuffer() {
    if (!this.interactive || this.height === 0) return "";
    let out = `\x1b[${this.height}A`;
    for (let i = 0; i < this.height; i++) {
      out += "\r\x1b[2K\n";
    }
    out += `\x1b[${this.height}A`;
    this.height = 0;
    this.lastFrame = "";
    return out;
  }

  print(text) {
    const output = String(text ?? "");
    if (!output) return;
    if (!this.interactive) {
      this.stream.write(`${output}\n`);
      return;
    }
    const formatted = output.endsWith("\n") ? output : `${output}\n`;
    let buf = "";
    if (this.realTty) buf += "\x1b[?2026h";
    buf += this.clearBlockBuffer();
    buf += formatted;
    if (this.realTty) buf += "\x1b[?2026l";
    this.stream.write(buf);
    this.render(true);
  }

  pause() {
    if (!this.interactive) return;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const clear = this.clearBlockBuffer();
    if (clear) this.stream.write(clear);
    this.restoreTerminal();
  }

  resume() {
    if (!this.interactive) return;
    this.hideCursor();
    this.startTimer();
    this.render(true);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (!this.interactive) return;
    this.render(true);
    this.height = 0;
    this.lastFrame = "";
    this.restoreTerminal();
  }
}

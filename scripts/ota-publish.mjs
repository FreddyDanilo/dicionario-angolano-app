#!/usr/bin/env node
/**
 * Safe, quota-aware OTA publisher for Dicionário angolano (`eas update`).
 *
 * Runs strict local gates BEFORE touching Expo servers so monthly EAS Update
 * bandwidth & update quotas are never wasted on bloated, duplicate, or
 * runtime-mismatched updates:
 *   1. Verifies runtimeVersion matches across app.json, strings.xml, and Expo.plist.
 *   2. Checks for native changes (ios/, android/, plugins/, patches/) that require a store build.
 *   3. Audits `assets/ota-only/` for leftover hotfix assets.
 *   4. Runs a local `expo export` and enforces `scripts/check-bundle-budget.js` ceilings.
 *   5. Displays exact per-platform MB payload and supports `--rollout <1-100>` and `-p android|ios`.
 */

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createInterface } from "node:readline/promises";

const require = createRequire(import.meta.url);
const { checkBundleBudget, measureExport } = require("./check-bundle-budget.js");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv = process.argv.slice(2)) {
  const opts = {
    branch: "production",
    environment: null,
    platform: "all",
    message: null,
    rollout: null,
    dryRun: false,
    force: false,
    yes: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "-y" || arg === "--yes") opts.yes = true;
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "--branch" || arg === "-b") opts.branch = argv[++i];
    else if (arg === "--environment" || arg === "-e") opts.environment = argv[++i];
    else if (arg === "--platform" || arg === "-p") opts.platform = argv[++i];
    else if (arg === "--message" || arg === "-m") opts.message = argv[++i];
    else if (arg === "--rollout" || arg === "--rollout-percentage") {
      opts.rollout = Number(argv[++i]);
    } else {
      throw new Error(`Parâmetro desconhecido: ${arg}`);
    }
  }

  if (!["all", "android", "ios"].includes(opts.platform)) {
    throw new Error(`--platform inválido: "${opts.platform}" (usa all, android ou ios).`);
  }
  if (opts.rollout !== null && (!Number.isInteger(opts.rollout) || opts.rollout < 1 || opts.rollout > 100)) {
    throw new Error(`--rollout tem de ser um inteiro entre 1 e 100.`);
  }
  opts.environment = opts.environment ?? opts.branch;
  return opts;
}

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function checkRuntimeVersionSync() {
  const app = JSON.parse(readFileSync(join(ROOT, "app.json"), "utf8")).expo;
  const expected = app.runtimeVersion;
  if (typeof expected !== "string" || !expected) {
    throw new Error("app.json precisa de `expo.runtimeVersion` como string fixa.");
  }
  const issues = [];
  if (app.version !== expected) {
    issues.push(`app.json: version (${app.version}) != runtimeVersion (${expected})`);
  }
  const stringsPath = join(ROOT, "android/app/src/main/res/values/strings.xml");
  if (existsSync(stringsPath)) {
    const match = readFileSync(stringsPath, "utf8").match(
      /<string name="expo_runtime_version"[^>]*>([^<]+)<\/string>/
    );
    if (match?.[1] !== expected) {
      issues.push(`strings.xml: expo_runtime_version (${match?.[1] ?? "ausente"}) != ${expected}`);
    }
  }
  const expoPlistPath = join(ROOT, "ios/Dicionário angolano/Supporting/Expo.plist");
  if (existsSync(expoPlistPath)) {
    const match = readFileSync(expoPlistPath, "utf8").match(
      /<key>EXUpdatesRuntimeVersion<\/key>\s*<string>([^<]+)<\/string>/
    );
    if (match?.[1] !== expected) {
      issues.push(`Expo.plist: EXUpdatesRuntimeVersion (${match?.[1] ?? "ausente"}) != ${expected}`);
    }
  }
  if (issues.length > 0) {
    throw new Error(`runtimeVersion desalinhado (o OTA seria ignorado pelos dispositivos):\n  - ${issues.join("\n  - ")}`);
  }
  return expected;
}

function detectNativeChanges() {
  const diff = spawnSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" });
  const lines = (diff.stdout ?? "").split("\n").filter(Boolean);
  const nativeFiles = lines
    .map((line) => line.slice(3).trim())
    .filter((file) => /^(ios\/|android\/|plugins\/|patches\/)/.test(file));
  return nativeFiles;
}

function listOtaOnlyAssets() {
  const dir = join(ROOT, "assets", "ota-only");
  if (!existsSync(dir)) return { files: [], totalBytes: 0 };
  const files = [];
  let totalBytes = 0;
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (st.isFile()) {
        files.push({ path: relative(ROOT, full), size: st.size });
        totalBytes += st.size;
      }
    }
  };
  walk(dir);
  return { files, totalBytes };
}

function defaultGitMessage() {
  const res = spawnSync("git", ["log", "-1", "--format=%s"], { cwd: ROOT, encoding: "utf8" });
  return (res.stdout ?? "").trim() || "OTA update";
}

async function askYesNo(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(question)).trim().toLowerCase();
    if (!answer) return true;
    return ["s", "sim", "y", "yes"].includes(answer);
  } finally {
    rl.close();
  }
}

async function main() {
  const opts = parseArgs();
  if (opts.help) {
    console.log(`
  OTA Publisher Dicionário angolano (proteção de quota mensal Expo)
  Uso:
    npm run update:production                       # publica OTA validado em production
    npm run update:production -- --dry-run          # valida orçamento e tamanho sem enviar
    npm run update:production -- -p ios             # só iOS (poupa 50% da banda/quota)
    npm run update:production -- --rollout 20       # rollout gradual para 20% dos utilizadores
    npm run update:preview                          # publica no canal preview
`);
    return;
  }

  console.log(`\n  Dicionário angolano · OTA (${opts.branch} · ${opts.platform})${opts.dryRun ? " · simulação" : ""}\n`);

  /** 1. RuntimeVersion sync */
  const runtimeVersion = checkRuntimeVersionSync();
  console.log(`  ✔ runtimeVersion sincronizado: ${runtimeVersion}`);

  /** 2. Native change guard */
  const nativeChanges = detectNativeChanges();
  if (nativeChanges.length > 0) {
    console.log(`  ! Alterações nativas detetadas (${nativeChanges.length} ficheiro(s)):`);
    for (const f of nativeChanges.slice(0, 6)) console.log(`    · ${f}`);
    if (opts.branch === "production" && !opts.force && !opts.dryRun) {
      throw new Error(
        "Existem alterações nativas não publicadas. Mudanças nativas exigem `npm run release` (usa --force apenas se souberes que o JS é compatível)."
      );
    }
  } else {
    console.log("  ✔ Sem alterações nativas pendentes");
  }

  /** 3. Audit assets/ota-only */
  const otaAssets = listOtaOnlyAssets();
  if (otaAssets.files.length > 0) {
    console.log(`  ! assets/ota-only contém ${otaAssets.files.length} ficheiro(s) (${mb(otaAssets.totalBytes)}):`);
    for (const f of otaAssets.files) console.log(`    · ${f.path} (${mb(f.size)})`);
  } else {
    console.log("  ✔ assets/ota-only vazio (0 MB de assets extras no OTA)");
  }

  /** 4. Local export + budget enforcement */
  const platforms = opts.platform === "all" ? ["android", "ios"] : [opts.platform];
  const exportDir = mkdtempSync(join(tmpdir(), "angolino-release-ota-"));
  const measurements = {};
  try {
    for (const platform of platforms) {
      const platDir = join(exportDir, platform);
      console.log(`  … A medir bundle ${platform} localmente (expo export)…`);
      const exp = spawnSync(
        "npx",
        ["expo", "export", "--platform", platform, "--clear", "--output-dir", platDir],
        { cwd: ROOT, stdio: "pipe", encoding: "utf8" }
      );
      if (exp.status !== 0) {
        throw new Error(`expo export (${platform}) falhou:\n${(exp.stderr || exp.stdout || "").slice(-800)}`);
      }
      const measured = measureExport(platDir);
      const verdict = checkBundleBudget(measured);
      measurements[platform] = measured;
      if (!verdict.ok) {
        throw new Error(
          `Orçamento OTA excedido (${platform}) - bloqueado antes de gastar quota:\n  - ${verdict.failures.join("\n  - ")}`
        );
      }
      console.log(
        `  ✔ ${platform.padEnd(7)} bytecode ${mb(measured.bundleBytes)} · assets ${mb(measured.assetBytes)} (dentro do orçamento)`
      );
    }
  } finally {
    rmSync(exportDir, { recursive: true, force: true });
  }

  const message = opts.message ?? defaultGitMessage();
  console.log("");
  console.log(`  Branch        ${opts.branch}`);
  console.log(`  Ambiente      ${opts.environment}`);
  console.log(`  Plataformas   ${platforms.join(" + ")}`);
  console.log(`  Runtime       ${runtimeVersion}`);
  if (opts.rollout) console.log(`  Rollout       ${opts.rollout}%`);
  console.log(`  Mensagem      ${message}`);
  console.log("");

  if (opts.dryRun) {
    console.log("  ✔ Simulação OTA concluída. Nenhuma quota do Expo foi consumida.\n");
    return;
  }

  const confirmed = opts.yes || !process.stdin.isTTY ? true : await askYesNo("  Publicar este OTA no Expo? [S/n] ");
  if (!confirmed) {
    console.log("\n  Cancelado pelo utilizador.\n");
    return;
  }

  const easArgs = [
    "update",
    "--branch",
    opts.branch,
    "--platform",
    opts.platform,
    "--environment",
    opts.environment,
    "--message",
    message,
    "--non-interactive",
  ];
  if (opts.rollout) {
    easArgs.push("--rollout-percentage", String(opts.rollout));
  }

  const pub = spawnSync("eas", easArgs, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, EXPO_NO_TELEMETRY: "1" },
  });
  if (pub.status !== 0) {
    process.exit(pub.status ?? 1);
  }
}

main().catch((error) => {
  console.error(`\n✖ ${error.message}\n`);
  process.exit(1);
});

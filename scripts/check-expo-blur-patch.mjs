#!/usr/bin/env node
/**
 * Verifies that the native expo-blur fix is actually present in `node_modules`.
 *
 * The black-screen fix for react-native-screens exit animations lives in Kotlin
 * (expo/expo#48139). It cannot travel through an OTA update: a build made
 * without `patch-package` or with a stale `expo-blur` would silently ship the
 * regression. This check runs after `patch-package` and in CI.
 *
 * Desde expo-blur 58.0.6 os proxies de transição (`startViewTransition` /
 * `endViewTransition`) já vêm no tarball publicado; o patch do projeto cobre
 * apenas o resto do fix nativo (ciclo de vida blur view <-> blur target).
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const failures = [];

function fail(message) {
  failures.push(message);
}

function read(path) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    fail(`Não foi possível ler ${path}: ${error instanceof Error ? error.message : String(error)}`);
    return "";
  }
}

const targetViewPath = join(
  root,
  "node_modules/expo-blur/android/src/main/java/expo/modules/blur/ExpoBlurTargetView.kt",
);
const configPath = join(root, "node_modules/expo-blur/expo-module.config.json");
const patchPath = join(root, "patches/expo-blur+58.0.6.patch");

const targetView = read(targetViewPath);
if (targetView) {
  for (const method of ["startViewTransition", "endViewTransition"]) {
    if (!new RegExp(`override fun ${method}\\b`).test(targetView)) {
      fail(
        `ExpoBlurTargetView.kt não implementa ${method}. ` +
          "O conteúdo dentro de BlurTargetView volta a desaparecer no pop do native-stack.",
      );
    }
  }
  // Os proxies de transição já vêm no pacote publicado a partir de 58.0.6.
  // Estes marcadores só existem no patch do projeto e garantem que ele foi
  // realmente aplicado sobre o tarball actual.
  for (const marker of ["registerBlurView", "notifyBlurViewsDirty"]) {
    if (!targetView.includes(marker)) {
      fail(
        `ExpoBlurTargetView.kt não contém ${marker}(): a blur view deixa de ser ` +
          "notificada quando o alvo fica pronto ou muda de conteúdo.",
      );
    }
  }
}

const blurViewPath = join(
  root,
  "node_modules/expo-blur/android/src/main/java/expo/modules/blur/ExpoBlurView.kt",
);
const blurView = read(blurViewPath);
if (blurView) {
  for (const marker of ["canActivateBlur", "onTargetReadyForBlur"]) {
    if (!blurView.includes(marker)) {
      fail(`ExpoBlurView.kt não contém ${marker}(): o blur é activado antes de o alvo ter conteúdo.`);
    }
  }
  if (/Color\.rgb\(\s*30\s*,\s*30\s*,\s*32\s*\)/.test(blurView)) {
    fail(
      "ExpoBlurView.kt ainda usa o fallback quase preto (#1E1E20): o header " +
        "fica preto no tema claro até o blur target desenhar o primeiro frame.",
    );
  }
}

const config = read(configPath);
if (config) {
  try {
    const parsed = JSON.parse(config);
    if (parsed.android?.publication) {
      fail(
        "expo-module.config.json ainda publica um AAR pré-compilado: o Gradle usa " +
          "o binário antigo e o patch nativo não entra na app.",
      );
    }
  } catch (error) {
    fail(`expo-module.config.json inválido: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (!existsSync(patchPath)) {
  fail(`Patch em falta: ${patchPath}. Sem ele o fix nativo não sobrevive a um npm install.`);
} else {
  const patch = read(patchPath);
  // Os proxies de transição (`startViewTransition`/`endViewTransition`) passaram
  // a vir no tarball publicado do expo-blur 58.0.6; o patch já não os adiciona.
  // Validamos o que é exclusivo do patch: o ciclo de vida blur view <-> target.
  for (const marker of ["registerBlurView", "notifyBlurViewsDirty"]) {
    if (!patch.includes(marker)) {
      fail(`O patch do expo-blur não contém \`${marker}\`.`);
    }
  }
}

if (failures.length > 0) {
  console.error("\n✖ Verificação do expo-blur falhou:\n");
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(
    "\nCorre `npx patch-package` e garante que `patches/expo-blur+58.0.6.patch` está atualizado.\n",
  );
  process.exit(1);
}

console.log("✓ expo-blur: patch nativo e build-from-source presentes.");

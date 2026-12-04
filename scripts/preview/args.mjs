/**
 * Argument parsing for `npm run preview:local`.
 *
 * Zero external dependencies on purpose so the CLI works reliably even before
 * `node_modules` is fully installed or during recovery runs.
 */

/** Error thrown when CLI arguments are invalid or incompatible. */
export class PreviewUsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "PreviewUsageError";
  }
}

const PLATFORMS = new Set(["auto", "all", "android", "ios"]);

const DEFAULTS = {
  platform: "auto",
  profile: "preview",
  androidDevice: null,
  iosDevice: null,
  skipBuild: false,
  forceBuild: false,
  install: true,
  launch: true,
  reinstall: false,
  waitDevice: false,
  abiOnly: true,
  fastAndroid: false,
  cleanArtifact: false,
  parallel: null,
  dryRun: false,
  yes: false,
  verbose: false,
  color: null,
  help: false,
};

const BOOLEAN_FLAGS = new Map([
  ["--android-only", ["platform", "android"]],
  ["--ios-only", ["platform", "ios"]],
  ["--skip-build", ["skipBuild", true]],
  ["--force-build", ["forceBuild", true]],
  ["--install", ["install", true]],
  ["--no-install", ["install", false]],
  ["--launch", ["launch", true]],
  ["--no-launch", ["launch", false]],
  ["--reinstall", ["reinstall", true]],
  ["--wait-device", ["waitDevice", true]],
  ["--abi-only", ["abiOnly", true]],
  ["--universal-abi", ["abiOnly", false]],
  ["--fast-android", ["fastAndroid", true]],
  ["--clean-artifact", ["cleanArtifact", true]],
  ["--keep-artifact", ["cleanArtifact", false]],
  ["--parallel", ["parallel", true]],
  ["--no-parallel", ["parallel", false]],
  ["--sequential", ["parallel", false]],
  ["--dry-run", ["dryRun", true]],
  ["--yes", ["yes", true]],
  ["-y", ["yes", true]],
  ["--verbose", ["verbose", true]],
  ["--no-color", ["color", false]],
  ["--color", ["color", true]],
  ["--help", ["help", true]],
  ["-h", ["help", true]],
]);

const VALUE_FLAGS = new Map([
  ["--platform", "platform"],
  ["-p", "platform"],
  ["--profile", "profile"],
  ["-e", "profile"],
  ["--android-device", "androidDevice"],
  ["--ios-device", "iosDevice"],
]);

/**
 * Parses and validates CLI arguments for the local preview build & install CLI.
 *
 * @param {string[]} [argv]
 * @returns {Record<string, unknown>}
 */
export function parsePreviewArgs(argv = process.argv.slice(2)) {
  const options = { ...DEFAULTS };

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    const eq = raw.indexOf("=");
    const flag = eq > 0 ? raw.slice(0, eq) : raw;
    const inlineValue = eq > 0 ? raw.slice(eq + 1) : null;

    if (BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== null) {
        throw new PreviewUsageError(`O parâmetro ${flag} não aceita valor.`);
      }
      const [key, value] = BOOLEAN_FLAGS.get(flag);
      options[key] = value;
      continue;
    }

    if (VALUE_FLAGS.has(flag)) {
      const key = VALUE_FLAGS.get(flag);
      let value = inlineValue;
      if (value === null) {
        value = argv[i + 1];
        if (value === undefined || value.startsWith("-")) {
          throw new PreviewUsageError(`O parâmetro ${flag} precisa de um valor.`);
        }
        i++;
      }
      options[key] = value.trim();
      continue;
    }

    throw new PreviewUsageError(`Parâmetro desconhecido: ${raw}`);
  }

  return validatePreviewArgs(options);
}

/**
 * Validates parsed preview CLI options and enforces mutually exclusive flags.
 *
 * @param {Record<string, unknown>} options
 * @returns {Record<string, unknown>}
 */
function validatePreviewArgs(options) {
  if (!PLATFORMS.has(options.platform)) {
    throw new PreviewUsageError(
      `Plataforma inválida: "${options.platform}". Usa: auto, all, android ou ios.`
    );
  }
  if (!options.profile) {
    throw new PreviewUsageError("O perfil de build não pode estar vazio.");
  }
  if (options.skipBuild && options.forceBuild) {
    throw new PreviewUsageError("Não podes combinar --skip-build com --force-build.");
  }
  if (options.skipBuild && options.dryRun) {
    throw new PreviewUsageError("--skip-build não faz sentido com --dry-run.");
  }
  if (options.skipBuild && !options.install) {
    throw new PreviewUsageError("Combinar --skip-build com --no-install não executa nenhuma ação.");
  }
  return options;
}

/**
 * Returns formatted CLI usage and option reference text.
 *
 * @param {{ appName?: string }} [meta]
 * @returns {string}
 */
export function previewHelpText({ appName = "App" } = {}) {
  return `
  Preview Local (${appName}) — build local no canal preview + instalação USB
  ──────────────────────────────────────────────────────────────────────────

  Uso:
    npm run preview:local                     # auto-deteta Android/iOS ligado por USB
    npm run preview:android                   # compila APK preview e instala no Android ligado
    npm run preview:android:fast              # igual, sem R8/minify (iterações ultra-rápidas)
    npm run preview:ios                       # compila IPA preview e instala no iPhone ligado
    npm run preview:all                       # compila e instala em Android + iOS
    npm run preview:install                   # reinstala o último artefacto sem recompilar
    npm run preview:dry -- -p android         # valida ambiente e plano sem compilar

  Opções:
    -p, --platform <auto|all|android|ios>  Plataforma alvo (padrão: auto)
        --android-only                     Atalho para --platform android
        --ios-only                         Atalho para --platform ios
    -e, --profile <nome>                   Perfil em eas.json (padrão: preview)
        --android-device <serial>          Serial ADB do dispositivo Android
        --ios-device <udid|uuid|nome>      Dispositivo iOS alvo (devicectl)
        --skip-build                       Reutiliza o último APK/IPA em artifacts/preview/
        --force-build                      Ignora cache de fingerprint e recompila sempre
        --no-install                       Gera e audita o artefacto sem instalar
        --no-launch                        Instala sem abrir a app automaticamente
        --reinstall                        Desinstala app anterior em conflito de assinatura (Android)
        --wait-device                      Aguarda até 60s por ligação/autorização USB
        --abi-only                         Compila só a ABI do Android conectado (padrão)
        --universal-abi                    Compila armeabi-v7a + arm64-v8a no Android
        --fast-android                     Desativa R8/shrink/PNG crunch no Android (mais rápido)
        --keep-artifact                    Mantém o último APK/IPA em artifacts/preview/ (padrão)
        --clean-artifact                   Apaga o APK/IPA após instalar com sucesso
        --parallel / --sequential          Controla builds paralelas Android + iOS
        --dry-run                          Só valida preflight e mostra o plano
    -y, --yes                              Não pede confirmação interativa
        --verbose                          Mostra logs completos no terminal
        --no-color                         Desliga cores ANSI
    -h, --help                             Mostra esta ajuda
`;
}

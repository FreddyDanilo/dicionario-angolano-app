/**
 * Argument parsing for `npm run release`.
 *
 * No dependencies on purpose: the release command must keep working even when
 * node_modules is in a weird state (that is often exactly when you need it).
 */

/** Error thrown when CLI arguments are invalid or incompatible. */
export class UsageError extends Error {}

const PLATFORMS = new Set(["all", "android", "ios"]);

const DEFAULTS = {
  platform: "all",
  profile: "production",
  submitProfile: null,
  versionName: null,
  bump: "patch",
  runtimeVersion: null,
  versionCode: null,
  buildNumber: null,
  upload: false,
  cleanArtifacts: true,
  cleanOnFail: true,
  cleanOnly: false,
  ota: false,
  submit: true,
  requestedSubmit: true,
  draft: false,
  notes: null,
  notesPt: null,
  notesEn: null,
  playCheck: true,
  requirePlayCheck: false,
  otaBranch: null,
  otaEnvironment: null,
  otaMessage: null,
  skipBuild: false,
  skipChecks: false,
  parallel: true, // always build Android + iOS in parallel (use --sequential to override)
  dryRun: false,
  yes: false,
  verbose: false,
  color: null,
  force: false,
  remoteSync: true,
  commit: true,
  push: true,
  help: false,
};

const BOOLEAN_FLAGS = new Map([
  ["--upload", ["upload", true]],
  ["--no-upload", ["upload", false]],
  ["--clean-artifacts", ["cleanArtifacts", true]],
  ["--no-clean-artifacts", ["cleanArtifacts", false]],
  ["--keep-artifacts", ["cleanArtifacts", false]],
  ["--clean-on-fail", ["cleanOnFail", true]],
  ["--no-clean-on-fail", ["cleanOnFail", false]],
  ["--keep-on-fail", ["cleanOnFail", false]],
  ["--clean-only", ["cleanOnly", true]],
  ["--ota", ["ota", true]],
  ["--no-ota", ["ota", false]],
  ["--submit", ["submit", true]],
  ["--no-submit", ["submit", false]],
  ["--draft", ["draft", true]],
  ["--no-draft", ["draft", false]],
  ["--play-check", ["playCheck", true]],
  ["--no-play-check", ["playCheck", false]],
  ["--require-play-check", ["requirePlayCheck", true]],
  ["--skip-build", ["skipBuild", true]],
  ["--skip-checks", ["skipChecks", true]],
  ["--parallel", ["parallel", true]],
  ["--no-parallel", ["parallel", false]],
  ["--sequential", ["parallel", false]],
  ["--dry-run", ["dryRun", true]],
  ["--yes", ["yes", true]],
  ["-y", ["yes", true]],
  ["--verbose", ["verbose", true]],
  ["--no-color", ["color", false]],
  ["--color", ["color", true]],
  ["--force", ["force", true]],
  ["--no-remote-sync", ["remoteSync", false]],
  ["--commit", ["commit", true]],
  ["--no-commit", ["commit", false]],
  ["--push", ["push", true]],
  ["--no-push", ["push", false]],
  ["--no-bump", ["bump", "none"]],
  ["--android-only", ["platform", "android"]],
  ["--ios-only", ["platform", "ios"]],
  ["--help", ["help", true]],
  ["-h", ["help", true]],
]);

const VALUE_FLAGS = new Map([
  ["--platform", "platform"],
  ["-p", "platform"],
  ["--profile", "profile"],
  ["-e", "profile"],
  ["--submit-profile", "submitProfile"],
  ["--version-name", "versionName"],
  ["--bump", "bump"],
  ["--runtime-version", "runtimeVersion"],
  ["--version-code", "versionCode"],
  ["--build-number", "buildNumber"],
  ["--ota-branch", "otaBranch"],
  ["--ota-environment", "otaEnvironment"],
  ["--ota-message", "otaMessage"],
  ["--notes", "notes"],
  ["--notes-pt", "notesPt"],
  ["--notes-en", "notesEn"],
]);

/**
 * Parses and validates CLI arguments for the release script.
 *
 * @param {string[]} [argv]
 * @returns {Record<string, unknown>}
 */
export function parseArgs(argv = process.argv.slice(2)) {
  const options = { ...DEFAULTS };

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    const eq = raw.indexOf("=");
    const flag = eq > 0 ? raw.slice(0, eq) : raw;
    const inlineValue = eq > 0 ? raw.slice(eq + 1) : null;

    if (BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== null) {
        throw new UsageError(`O parâmetro ${flag} não aceita valor.`);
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
          throw new UsageError(`O parâmetro ${flag} precisa de um valor.`);
        }
        i++;
      }
      options[key] = value.trim();
      continue;
    }

    throw new UsageError(`Parâmetro desconhecido: ${raw}`);
  }

  return validate(options);
}

function validate(options) {
  if (!PLATFORMS.has(options.platform)) {
    throw new UsageError(
      `Plataforma inválida: "${options.platform}". Usa: all, android ou ios.`
    );
  }
  if (!options.profile) {
    throw new UsageError("O perfil de build não pode estar vazio.");
  }
  if (options.versionName !== null && !isVersionName(options.versionName)) {
    throw new UsageError(
      `Versão inválida: "${options.versionName}". Usa o formato x.y.z (ex.: 5.2.0).`
    );
  }
  if (options.runtimeVersion !== null && !/^\S+$/.test(options.runtimeVersion)) {
    throw new UsageError("--runtime-version não pode conter espaços.");
  }
  options.versionCode = parsePositiveInt(options.versionCode, "--version-code");
  options.buildNumber = parsePositiveInt(options.buildNumber, "--build-number");

  if (options.requirePlayCheck) {
    options.playCheck = true;
  }
  /** Preserves requested submission intent for the plan preview while disabling submission in dry-run mode. */
  if (!new Set(["patch", "minor", "major", "none"]).has(options.bump)) {
    throw new UsageError(`--bump inválido: "${options.bump}" (usa patch, minor, major ou none).`);
  }
  options.requestedSubmit = options.submit;
  if (options.dryRun) {
    options.submit = false;
  }
  if (options.skipBuild && options.dryRun) {
    throw new UsageError("--skip-build não faz sentido com --dry-run.");
  }

  return options;
}

function parsePositiveInt(value, flag) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new UsageError(`${flag} tem de ser um inteiro positivo (recebi "${value}").`);
  }
  return number;
}

/**
 * Validates semantic version strings (`major.minor.patch` with optional pre-release/build metadata).
 *
 * @param {string} value
 * @returns {boolean}
 */
export function isVersionName(value) {
  return /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(value);
}

/**
 * Expands the platform option into an ordered list of target platforms.
 *
 * @param {"all" | "android" | "ios"} platformOption
 * @returns {Array<"android" | "ios">}
 */
export function platformsFor(platformOption) {
  if (platformOption === "all") return ["android", "ios"];
  return [platformOption];
}

/**
 * Returns formatted CLI usage and option reference text.
 *
 * @param {{ appName?: string }} [meta]
 * @returns {string}
 */
export function helpText({ appName = "App" } = {}) {
  return `
  Release local (${appName}) — build Android + iOS, upload para o Expo e submissão às lojas
  ────────────────────────────────────────────────────────────────────────────────

  Uso:
    npm run release                     # Android + iOS, upload Expo e submissão
    npm run release -- --dry-run        # mostra o plano sem alterar nada
    npm run release -- -p android       # só Android (upload/submissão só Android)
    npm run release:android
    npm run release:ios

  Fluxo:
    1. Validar ambiente e código (EAS login, Xcode, Java, SDK, TypeScript, testes)
    2. Resolver versões (EAS remoto + Google Play + local) com rollover .9 -> +0.1.0
    3. Atualizar ficheiros de versão (app.json, package.json, Gradle, Info.plist, pbxproj, OTA)
    4. Compilar Android (.aab) -> artifacts/builds/*.aab
    5. Compilar iOS (.ipa)     -> artifacts/builds/*.ipa
    6. Submeter às lojas em paralelo (eas submit --path, sem depender de eas upload)
    7. Limpar artefactos locais e logs antigos (também corre em caso de falha/Ctrl+C)

  Opções:
    -p, --platform <all|android|ios>  Plataformas a construir (padrão: all)
    -e, --profile <nome>              Perfil de build do eas.json (padrão: production)
        --submit-profile <nome>       Perfil de submissão (padrão: igual ao de build)
        --version-name <x.y.z>        Nova versão de marketing (sobrepõe --bump)
        --bump <patch|minor|major|none>  Incremento automático com rollover .9 -> +0.1.0 (padrão: patch)
        --no-bump                     Mantém a versão atual (não incrementa patch)
        --runtime-version <valor>     Novo runtimeVersion do expo-updates (padrão: igual à versão)
        --version-code <n>            Força o versionCode do Android (tem de ser > todas as fontes)
        --build-number <n>            Força o buildNumber do iOS (tem de ser > todas as fontes)
        --upload                      Envia também os binários para o Expo (eas upload, opcional)
        --no-upload                   Não envia os binários para o Expo (padrão)
        --keep-artifacts              Mantém os .aab/.ipa locais no fim (e em caso de falha)
        --clean-artifacts             Apaga os .aab/.ipa locais no fim (padrão)
        --keep-on-fail                Mantém os .aab/.ipa se falhar (útil para --skip-build)
        --clean-on-fail               Apaga os .aab/.ipa automaticamente se falhar (padrão)
        --clean-only                  Limpa artifacts/builds e logs antigos e sai
        --ota                         Publica também uma OTA (eas update, opcional)
        --no-ota                      Não publica OTA (já é o padrão)
        --no-submit                   Não submete às lojas
        --draft                       Envia binários e novidades mas deixa em rascunho (não envia para revisão)
        --notes <texto>               Texto de novidades para todos os idiomas (sobrepõe release-notes.json)
        --notes-pt <texto>            Texto de novidades para Português (pt-BR/pt-PT)
        --notes-en <texto>            Texto de novidades para Inglês (en-US)
        --no-play-check               Não consulta a Google Play (usa só EAS + local)
        --require-play-check          Falha se a Google Play não puder ser consultada
        --ota-branch <nome>           Branch explícito do EAS Update (padrão: canal do perfil)
        --ota-environment <nome>      Ambiente EAS para o update (padrão: igual ao perfil)
        --ota-message <texto>         Mensagem do update (padrão: "Release x.y.z (n)")
        --skip-build                  Reutiliza os artefactos da última execução (só OTA/submissão)
        --skip-checks                 Ignora typecheck e testes de release no preflight
        --parallel                    Força builds Android + iOS em paralelo (padrão)
        --sequential                  Força builds Android e iOS um de cada vez
        --dry-run                     Só mostra o plano; não altera ficheiros nem publica
    -y, --yes                         Não pede confirmação
        --verbose                     Mostra o log dos comandos no ecrã
        --no-color                    Desliga as cores
        --force                       Permite versões já usadas (perigoso)
        --no-remote-sync              Não sincroniza a versão de volta para o EAS
        --no-commit                   Não faz git commit automático no fim
        --no-push                     Não faz git push automático no fim
    -h, --help                        Mostra esta ajuda

  Exemplos:
    npm run release -- --dry-run
    npm run release -- --version-name 15.2.0 -y
    npm run release -- -p ios
    npm run release:clean                        # apaga builds locais e logs antigos
    npm run release -- --keep-on-fail            # guarda binários se falhar para usar --skip-build

  A limpeza local corre no sucesso E automaticamente em caso de falha ou Ctrl+C,
  para nunca deixar .aab/.ipa antigos a ocupar espaço em disco.

  Requisitos: eas-cli autenticado (eas login ou EXPO_TOKEN), Xcode + CocoaPods
  para iOS, JDK + Android SDK para Android, pc-api-key.json para a Play Store.
`;
}

# Dicionário Angolano Mobile (`dicionario-angolano-app`)

Aplicativo móvel open-source (**iOS & Android**) do **Dicionário Angolano** - 100% offline-first, com busca instantânea, pronúncias em áudio, favoritos, histórico, rimas, palavras relacionadas, tema claro/escuro e suporte a Português e Inglês.

Construído com **Expo 58**, **React Native 0.88**, **Expo Router**, **TypeScript**, **MMKV**, **FlashList** e **Reanimated**.

### Ecossistema Dicionário Angolano

- **App Mobile (este repositório):** [FreddyDanilo/dicionario-angolano-app](https://github.com/FreddyDanilo/dicionario-angolano-app)
- **Web (Next.js & Blog):** [FreddyDanilo/dicionario-angolano-web](https://github.com/FreddyDanilo/dicionario-angolano-web) - [dicionarioangolano.com](https://dicionarioangolano.com)

---

## Quick Start (100% Funcional Localmente - Zero Config)

Qualquer pessoa pode clonar, testar e compilar o aplicativo localmente **sem configurar Firebase, Google Play, Apple Developer ou AdMob**:

```bash
git clone https://github.com/FreddyDanilo/dicionario-angolano-app.git
cd dicionario-angolano-app
npm install
npm run verify
```

Para rodar em emulador / simulador:

```bash
npm run android   # Android Emulator ou dispositivo USB
npm run ios       # iOS Simulator (macOS + Xcode)
npm start         # Metro bundler (Expo Dev Client)
```

### O que o `npm install` configura automaticamente

- O script `scripts/setup-local-demo.mjs` (executado no `postinstall`) cria automaticamente os ficheiros sintéticos `google-services.json` e `GoogleService-Info.plist` a partir de `config/templates/` caso não existam ficheiros reais no teu disco.
- O `app.config.js` e `constants/ads.ts` usam automaticamente os **Google AdMob Official Test IDs**, evitando qualquer tráfego inválido em contas reais.
- Toda a base do dicionário (`assets/database/`), áudios (`assets/audios/`), favoritos, histórico e notificações locais funcionam **100% offline**.

---

## Scripts Principais

| Comando | Descrição |
|---|---|
| `npm run verify` | Executa `typecheck` + `lint` + `jest --ci` |
| `npm test` | Executa a suite de testes Jest |
| `npm run test:release` | Testa os scripts de pipeline de release |
| `npm run test:preview` | Testa os scripts de build preview local |
| `npm run setup:local` | Recria os templates mock do Firebase se ausentes |
| `npm run android` / `npm run ios` | Compila e abre o app em desenvolvimento |

---

## Configuração para Produção (Maintainers / Forks Próprios)

Para publicar o teu próprio build com Firebase e AdMob reais:

1. Coloca os teus ficheiros reais `google-services.json` e `GoogleService-Info.plist` localmente (ignorados pelo `.gitignore`) ou carrega-os como **EAS File Secrets** (`GOOGLE_SERVICES_JSON` e `GOOGLE_SERVICE_INFO_PLIST`).
2. Configura as variáveis em `.env.local` (ou no painel da **EAS** - *Environment Variables*):
   - `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` / `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
   - `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID` / `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID`
   - `EXPO_PROJECT_ID`
3. Para submissão automática à Google Play, coloca a tua Service Account em `pc-api-key.json` (ignorado pelo `.gitignore`) ou como **EAS Secret**.

---

## Estrutura do Projeto

```text
app/                # Rotas Expo Router (tabs, palavra, busca, menu, configurações)
assets/             # Base offline do dicionário, áudios MP3 e imagens
components/         # Componentes de UI reutilizáveis
config/templates/   # Templates Firebase sintéticos para desenvolvimento local
constants/          # Cores, motion, legal (PT/EN), URLs e configuração de anúncios
context/            # Estado global (dicionário, favoritos, idioma, anúncios, monetização)
data-access/        # Consultas offline (palavras, áudios, histórico, rimas, relacionadas)
plugins/            # Config plugins Expo (otimização Android/iOS, ProGuard, edge-to-edge)
scripts/            # Ferramentas de setup local, preview, OTA e pipeline de release
services/           # MMKV storage, analytics, notificações, consentimento e updates
```

---

## Contribuir & Segurança

- Lê [CONTRIBUTING.md](CONTRIBUTING.md) para contribuir com código ou melhorias.
- Encontraste uma falha de segurança? Consulta [SECURITY.md](SECURITY.md).

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE) para mais informações.

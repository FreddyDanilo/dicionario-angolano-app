# Como Contribuir

Obrigado pelo interesse em contribuir para o **Dicionário Angolano Mobile**!

## Ambiente Local

```bash
git clone https://github.com/FreddyDanilo/dicionario-angolano-app.git
cd dicionario-angolano-app
npm install
npm run verify
```

O `npm install` configura automaticamente os templates mock do Firebase (`scripts/setup-local-demo.mjs`), permitindo compilar e testar o app localmente sem credenciais externas.

## Fluxo de Contribuição

1. Cria uma branch a partir de `main` (`feat/minha-melhoria` ou `fix/correcao`).
2. Garante que todas as verificações passam:
   ```bash
   npm run verify
   npm run test:release
   npm run test:preview
   ```
3. **Nunca** faças commit de `.env*`, `google-services.json`, `GoogleService-Info.plist`, `pc-api-key.json` ou keystores de produção.
4. Abre um Pull Request claro descrevendo as alterações.

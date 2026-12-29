/**
 * Portuguese UI copy, used as the default locale.
 *
 * `Translations` is inferred from this object's shape, so every other locale
 * must provide the same keys with compatible values.
 */
export const pt = {
  notifications: "Notificações",
  favorites: "Favoritas",
  history: "Histórico",
  back: "Voltar",
  openMenu: "Abrir menu",
  changeLanguage: "Mudar idioma",
  settings: "Configurações",
  privacyPolicy: "Privacidade",
  randomWord: "Palavra aleatória",
  meanings: "Significados",
  searchPlaceholder: "Buscar no dicionário",
  searchNoResults: "Nenhum resultado",
  searchNoResultsDesc: "Tenta pesquisar por outro termo",
  tabDefinition: "Definição",
  tabExamples: "Exemplos",
  tabRelated: "Relacionados",
  synonyms: "Sinônimos",
  antonyms: "Antônimos",
  noExamples: "Sem exemplos disponíveis",
  seeAlso: "Ver também",
  rhymesWith: (word: string) => `Rimas com ${word}`,
  meaning: "Significado",
  sensitiveTitle: "Conteúdo Sensível",
  sensitiveDesc:
    "Esta palavra pode ser sensível, ofensiva ou pejorativa. Ela pode se referir a partes do corpo ou funções biológicas. Recomendamos usá-la com cuidado e respeito, dependendo do contexto e da audiência.",
  contributor: "Contribuidor",
  contributors: "Contribuidores",
  contributorsThanks: "Agradecemos as contribuições para o Dicionário Angolano",
  noFavorites: "Nenhum favorito ainda",
  noFavoritesDesc:
    "Adicione palavras aos seus favoritos tocando no ícone de coração quando estiver visualizando uma palavra.",
  noHistory: "Nenhum histórico ainda",
  noHistoryDesc:
    "Quando visualizares palavras, elas aparecerão aqui para acesso rápido.",
  loading: "Carregando...",
  loadingFavorites: "Carregando favoritos...",
  favoritesTitle: "Favoritos",
  favoritesCount: (n: number) =>
    `${n} palavra${n !== 1 ? "s" : ""} favorita${n !== 1 ? "s" : ""}`,
  historyTitle: "Histórico",
  historyCount: (n: number) =>
    `${n} palavra${n !== 1 ? "s" : ""} acessada${n !== 1 ? "s" : ""} recentemente`,
  notificationsTitle: "Notificações",
  notificationsInfo: "Escolhe quais notificações deseja receber durante o dia.",
  notificationTypesTitle: "Tipos de notificação",
  notifMorningLabel: "Palavra da manhã",
  notifMorningDesc: "Uma palavra especial todos os dias às 9h",
  notifAfternoonLabel: "Curiosidade da tarde",
  notifAfternoonDesc: "Uma curiosidade sobre o português angolano às 17h",
  notifWeekendLabel: "Especial de fim de semana",
  notifWeekendDesc: "Uma palavra especial aos sábados às 14h",
  notifStreakLabel: "Sequência de aprendizado",
  notifStreakDesc: "Acompanhe os seus dias consecutivos de aprendizado",
  settingsTitle: "Configurações",
  menuAbout: "Sobre o Dicionário",
  menuAboutText:
    "O Dicionário angolano é um projeto dedicado à preservação e promoção do português angolano. Nosso objetivo é fornecer uma plataforma para que todos possam aprender e entender melhor as palavras e expressões da nossa rica cultura linguística.",
  menuWordsCount: (n: number) => `Atualmente, contamos com ${n} palavras registradas!`,
  menuHowToSearch: "Como Consultar",
  menuHowToSearchText1:
    "Prefira pesquisar por termos no masculino singular ou por verbos no infinitivo.",
  menuHowToSearchText2:
    "O nosso algoritmo permite encontrar palavras mesmo se digitadas conforme a pronúncia (ex: ",
  menuRateApp: "Avaliar o Aplicativo",
  menuWebsite: "Nosso Site",
  menuPrivacyPolicy: "Política de Privacidade",
  menuTerms: "Termos de Uso (EULA)",
  updateAvailable: "Atualização disponível",
  updateNow: "Atualizar",
  menuVersion: "Versão",
  privacySettingsTitle: "Privacidade e dados",
  privacySettingsIntro:
    "Controle o que a aplicação pode recolher. As alterações aplicam-se imediatamente.",
  privacyAnalytics: "Análise de utilização",
  privacyAnalyticsDesc:
    "Eventos de utilização (ecrãs, palavras e pesquisas) enviados ao Firebase.",
  privacyAds: "Anúncios personalizados",
  privacyAdsDesc:
    "Usa o identificador de publicidade para mostrar anúncios mais relevantes.",
  privacyRequiresConsent:
    "Requer consentimento de anúncios. Abra as opções de privacidade para o dar.",
  privacyReset: "Repor preferências",
  privacyResetDone: "Preferências repostas.",
  menuPrivacyOptions: "Opções de privacidade",
  legalTermsTitle: "Termos de Uso",
  legalPrivacyTitle: "Política de Privacidade",
  legalLastUpdated: (date: string) => `Última atualização: ${date}`,
  legalConsentTitle: "Termos e Privacidade",
  legalConsentUpdateTitle: "Termos atualizados",
  legalConsentIntro:
    "Antes de continuar, leia e aceite os Termos de Uso e a Política de Privacidade do aplicativo.",
  legalConsentUpdateIntro:
    "Atualizamos os Termos de Uso e/ou a Política de Privacidade. Para continuar a usar o aplicativo, leia e aceite a versão atual.",
  legalConsentCheckbox:
    "Li e concordo com os Termos de Uso e com a Política de Privacidade.",
  legalConsentAccept: "Aceitar e continuar",
  legalConsentWarning: "Marque a caixa para continuar.",
  legalBack: "Voltar",
  privacyTitle: "Privacidade",
  brandSubtitle: "Português de Angola",
  translationLabel: "🌍 Tradução (EN):",
  descriptionTitle: "Descrição",
  partOfSpeechSingular: "Classe Gramatical",
  partOfSpeechPlural: "Classes Gramaticais",
  posDescriptions: {
    substantivo: "Palavra que nomeia seres, objetos, lugares, sentimentos, etc.",
    adjetivo: "Palavra que caracteriza ou qualifica o substantivo",
    verbo: "Palavra que exprime ação, estado ou fenômeno",
    "advérbio": "Palavra que modifica o verbo, adjetivo ou outro advérbio",
    "preposição": "Palavra que estabelece relação entre termos",
    "conjunção": "Palavra que liga orações ou termos",
    pronome: "Palavra que substitui ou acompanha o substantivo",
    numeral: "Palavra que expressa quantidade, order ou posição",
    artigo: "Palavra que acompanha o substantivo determinando-o",
    "interjeição": "Palavra que expressa emoção, sentimento ou apelo",
    "expressão idiomática": "Conjunto de palavras cujo significado não pode ser deduzido do significado literal",
    default: "Classe gramatical da palavra",
  },
  shareWordMessage: (word: string, means: string, url: string) =>
    `${word} - significa [${means}]\n${url}`,
  sensitiveWordAlert: "Esta palavra pode ser sensível",
  exampleTitle: (count: number): string =>
    count > 1 ? "Exemplos" : "Exemplo",
  searchHeaderWords: "Palavras",
  searchHeaderSynonyms: "Sinônimos",
  searchHeaderMeanings: "Significados",
  searchHeaderEnglish: "Inglês",
  attPrePromptTitle: "Ajude a manter o dicionário gratuito",
  attPrePromptBody:
    "O Dicionário Angolano é 100% gratuito graças aos anúncios. No ecrã seguinte, pode escolher se permite que os anúncios sejam mais relevantes para si neste telefone.",
  attPrePromptNote:
    "A sua escolha não altera o acesso às palavras e pode ser mudada a qualquer momento nas definições do iOS.",
  attPrePromptContinue: "Continuar",
  menuExercises: "Exercícios de vocabulário",
  menuAdFreeTitle: "Assistir a 1 anúncio para usar 1h sem anúncios",
  menuAdFreeActive: "Modo sem anúncios ativo",
  menuAdFreeRemaining: (minutes: number) =>
    `${minutes} min restante${minutes !== 1 ? "s" : ""}`,
  menuAdFreeLoading: "A carregar anúncio...",
  exercisesTitle: "Exercícios",
  exercisesSubtitle: "Testa os teus conhecimentos de português angolano.",
  exercisesQuestionPrompt: (word: string) => `Qual o significado de "${word}"?`,
  exercisesProgress: (current: number, total: number) =>
    `Pergunta ${current} de ${total}`,
  exercisesScore: (score: number, total: number) => `Pontuação: ${score}/${total}`,
  exercisesCorrectFeedback: "Correto! Boa resposta.",
  exercisesWrongFeedback: (meaning: string) => `Incorreto. Significado: ${meaning}`,
  exercisesHintButton: "Dica (ver 1 anúncio)",
  exercisesHintLoading: "A carregar dica...",
  exercisesHintUsed: "2 opções erradas removidas",
  exercisesNextQuestion: "Próxima pergunta",
  exercisesFinishRound: "Ver resultado",
  exercisesResultTitle: "Rodada concluída",
  exercisesResultScore: (score: number, total: number) =>
    `Acertaste ${score} de ${total} palavras.`,
  exercisesResultPerfect: "Excelente! Dominas o vocabulário angolano.",
  exercisesResultGood: "Muito bem! Continua a praticar.",
  exercisesResultKeepPracticing: "Bom esforço! Tenta mais uma rodada para melhorar.",
  exercisesNewRound: "Nova rodada",
  exercisesEmpty: "Não foi possível gerar perguntas neste momento.",
};
/**
 * Shape of a translation table.
 *
 * Derived from {@link pt}; string-valued keys stay strings and the entry-count
 * helpers keep their parameter types.
 */
export type Translations = typeof pt;

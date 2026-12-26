import { OPERATOR_INFO } from "../company-info";
import type { LegalDocumentContent } from "./types";

/** Official website, repeated in the documents so the module stays self-contained. */
const WEBSITE = "https://dicionarioangolano.com/";
const CONTACT_EMAIL = OPERATOR_INFO.supportEmail;
const ANPC_SAL_URL = OPERATOR_INFO.anpcSalUrl;

/**
 * Portuguese version of the Terms of Use.
 *
 * Written for the app's actual behaviour: no account, no purchases, local
 * favourites/history, interstitial ads and Firebase Analytics.
 */
export const TERMS_PT: LegalDocumentContent = {
  title: "Termos de Uso",
  blocks: [
    {
      type: "paragraph",
      text: "Estes Termos de Uso constituem o contrato de licença de utilizador final («EULA») entre o utilizador e o desenvolvedor da aplicação «Dicionário Angolano» (a «Aplicação»). Ao descarregar, instalar ou utilizar a Aplicação, o utilizador declara ter lido, compreendido e aceite estes Termos. Se não concordar, deve deixar de utilizar e desinstalar a Aplicação.",
    },
    { type: "heading", text: "Em resumo" },
    {
      type: "list",
      items: [
        "A Aplicação é um dicionário informativo de português de Angola. O conteúdo tem finalidade educativa e não substitui fontes oficiais ou normativas.",
        "A utilização é gratuita. A versão gratuita mostra anúncios, que permitem manter o serviço disponível.",
        "Não é necessário criar conta. Favoritos, histórico e idioma ficam guardados apenas no dispositivo.",
        "Não existem compras, assinaturas ou conteúdos pagos.",
        "Eliminar a Aplicação remove os dados guardados localmente.",
      ],
    },
    { type: "heading", text: "1. Identificação e contacto" },
    {
      type: "paragraph",
      text: `A Aplicação é desenvolvida e operada pelo operador registado na União Europeia (Roménia) identificado no final deste documento (o «Desenvolvedor» ou «Operador»). Contacto oficial de suporte e privacidade: ${CONTACT_EMAIL}.`,
    },
    { type: "link", text: "Website oficial", url: WEBSITE },
    { type: "heading", text: "2. Aceitação, âmbito e capacidade" },
    {
      type: "paragraph",
      text: "Estes Termos aplicam-se à instalação e utilização da Aplicação em iOS e Android, independentemente da loja através da qual foi obtida. O utilizador declara ter capacidade legal para celebrar este contrato; se for menor, declara fazê-lo com autorização e supervisão de um responsável legal.",
    },
    { type: "heading", text: "3. Descrição do serviço" },
    {
      type: "paragraph",
      text: "A Aplicação disponibiliza um dicionário de termos do português de Angola, com significados, exemplos, sinónimos, antónimos, rimas e pronúncia áudio quando disponível. O serviço é informativo, não exige registo, não tem contas de utilizador, não permite conteúdo enviado por utilizadores e não inclui compras ou assinaturas.",
    },
    { type: "heading", text: "4. Relação com as lojas" },
    {
      type: "paragraph",
      text: "No caso de iOS, o utilizador reconhece que estes Termos são celebrados apenas entre o utilizador e o Desenvolvedor, e não com a Apple. A Apple não é responsável pela Aplicação nem pelo seu conteúdo, não tem qualquer obrigação de prestar manutenção ou suporte e não é parte em reclamações relacionadas com a Aplicação. A licença de utilização está limitada à utilização da Aplicação em dispositivos Apple que o utilizador possua ou controle, nos termos das Regras de Utilização da App Store.",
    },
    {
      type: "paragraph",
      text: "A Apple e as suas subsidiárias são terceiros beneficiários destes Termos e podem exigir o seu cumprimento. A Licença de Utilizador Final Padrão da Apple para Aplicações considera-se incorporada nestes Termos; em caso de conflito quanto à utilização da Aplicação, prevalecem estes Termos, sem prejuízo de disposições imperativas da lei aplicável.",
    },
    {
      type: "paragraph",
      text: "No caso do Google Play, o utilizador reconhece que a Google não é parte nestes Termos e que a obtenção e utilização estão também sujeitas aos Termos de Serviço do Google Play. O suporte, as reclamações e a responsabilidade pela Aplicação são do Desenvolvedor.",
    },
    {
      type: "link",
      text: "Licença padrão da Apple (EULA)",
      url: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/",
    },
    {
      type: "link",
      text: "Termos de Serviço do Google Play",
      url: "https://play.google.com/intl/pt_PT/about/play-terms/",
    },
    { type: "heading", text: "5. Licença de utilização" },
    {
      type: "paragraph",
      text: "O Desenvolvedor concede ao utilizador uma licença pessoal, limitada, não exclusiva, não transferível e revogável para instalar e utilizar a Aplicação num dispositivo que o utilizador possua ou controle, exclusivamente para uso pessoal e não comercial. A licença cessa automaticamente em caso de violação destes Termos ou de desinstalação da Aplicação.",
    },
    { type: "heading", text: "6. Conteúdo e propriedade intelectual" },
    {
      type: "paragraph",
      text: "O texto, a organização, os elementos gráficos, os ficheiros áudio, a base de dados e o código da Aplicação são protegidos por direitos de propriedade intelectual do Desenvolvedor ou dos respetivos licenciantes. O utilizador não pode copiar, extrair, redistribuir, vender, sublicenciar ou explorar comercialmente o conteúdo, nem criar produtos derivados, sem autorização escrita prévia.",
    },
    {
      type: "paragraph",
      text: "As marcas, logótipos e nomes de terceiros pertencem aos respetivos titulares e são utilizados apenas para identificação. As fontes públicas usadas na compilação do dicionário são atribuídas na Aplicação ou no website, quando aplicável.",
    },
    {
      type: "notice",
      text: "A extração automática do dicionário, dos áudios ou de qualquer base de dados da Aplicação é expressamente proibida.",
    },
    { type: "heading", text: "7. Utilização aceitável" },
    {
      type: "paragraph",
      text: "O utilizador compromete-se a não: (a) fazer engenharia reversa, descompilar ou tentar obter o código-fonte, salvo na medida permitida por lei; (b) contornar mecanismos técnicos de proteção; (c) interferir com o funcionamento da Aplicação ou com os serviços de terceiros que a suportam; (d) utilizar a Aplicação para fins ilícitos; (e) remover avisos de direitos de autor ou de propriedade.",
    },
    { type: "heading", text: "8. Anúncios e consentimento" },
    {
      type: "paragraph",
      text: "A Aplicação é suportada por publicidade fornecida pelo Google AdMob e respetivos parceiros de mediação publicitária (incluindo a Meta Audience Network). Os anúncios podem ser personalizados ou não personalizados, conforme a escolha do utilizador no ecrã de consentimento. O utilizador pode rever ou alterar essa escolha em qualquer momento através de «Privacidade e dados», no menu da Aplicação.",
    },
    {
      type: "paragraph",
      text: "Recusar a personalização não remove os anúncios: passam a ser apresentados anúncios não personalizados. O Desenvolvedor não controla o conteúdo dos anúncios apresentados pela rede publicitária; a interação com um anúncio é da responsabilidade do anunciante e rege-se pelos termos desse anunciante.",
    },
    { type: "heading", text: "9. Disponibilidade e atualizações" },
    {
      type: "paragraph",
      text: "A Aplicação é fornecida «tal como está». O Desenvolvedor pode alterar, suspender ou descontinuar funcionalidades e pode disponibilizar atualizações através das lojas ou por atualização over-the-air. Algumas atualizações podem ser necessárias para continuar a utilizar a Aplicação e podem exigir uma versão mínima do sistema operativo.",
    },
    { type: "heading", text: "10. Isenção de garantias" },
    {
      type: "paragraph",
      text: "Na máxima extensão permitida pela lei aplicável, a Aplicação é fornecida sem garantias de qualquer tipo, expressas ou implícitas, incluindo garantias de exatidão, adequação a um fim específico ou não violação de direitos. O conteúdo pode conter erros, omissões, regionalismos ou informações desatualizadas e não constitui aconselhamento profissional.",
    },
    { type: "heading", text: "11. Limitação de responsabilidade" },
    {
      type: "paragraph",
      text: "Na máxima extensão permitida pela lei aplicável, o Desenvolvedor não é responsável por danos indiretos, incidentais, especiais ou consequenciais, nem por lucros cessantes, resultantes da utilização ou da impossibilidade de utilizar a Aplicação.",
    },
    {
      type: "paragraph",
      text: "Nada nestes Termos exclui ou limita a responsabilidade por dolo, negligência grave, morte ou dano pessoal, nem os direitos imperativos do consumidor previstos na lei do país de residência do utilizador.",
    },
    { type: "heading", text: "12. Indemnização" },
    {
      type: "paragraph",
      text: "O utilizador indemniza o Desenvolvedor por danos decorrentes de utilização da Aplicação em violação destes Termos ou de direitos de terceiros, na medida permitida pela lei aplicável.",
    },
    { type: "heading", text: "13. Menores" },
    {
      type: "paragraph",
      text: "A Aplicação não é dirigida a menores de 13 anos. Se o utilizador for menor, deve utilizar a Aplicação com a supervisão de um responsável legal, que responde pela aceitação destes Termos.",
    },
    { type: "heading", text: "14. Rescisão e suspensão" },
    {
      type: "paragraph",
      text: "O Desenvolvedor pode suspender ou terminar o acesso à Aplicação em caso de violação destes Termos, sem prejuízo de outras medidas. O utilizador pode cessar a utilização em qualquer momento desinstalando a Aplicação. As secções sobre propriedade intelectual, isenção de garantias, responsabilidade e lei aplicável sobrevivem à rescisão.",
    },
    { type: "heading", text: "15. Alterações aos Termos" },
    {
      type: "paragraph",
      text: "O Desenvolvedor pode atualizar estes Termos. Quando a alteração for material, o utilizador será informado na Aplicação e será pedida nova aceitação no arranque seguinte. A data da última atualização é apresentada no início do documento e a versão em vigor substitui as anteriores.",
    },
    { type: "heading", text: "16. Lei aplicável, foro e resolução de litígios" },
    {
      type: "paragraph",
      text: `Estes Termos regem-se pela lei da Roménia (sede do Operador na União Europeia), sem prejuízo das normas imperativas de proteção do consumidor aplicáveis no país de residência do utilizador, designadamente em Angola e no Espaço Económico Europeu. Antes de qualquer via judicial, o utilizador deve contactar o Operador em ${CONTACT_EMAIL} para tentar uma resolução amigável.`,
    },
    {
      type: "paragraph",
      text: "Os consumidores residentes na União Europeia podem igualmente recorrer à Resolução Alternativa de Litígios (SAL) da Autoridade Nacional de Proteção do Consumidor da Roménia (ANPC) ou às entidades de resolução alternativa de litígios do seu país de residência.",
    },
    {
      type: "link",
      text: "ANPC — Resolução Alternativa de Litígios (SAL)",
      url: ANPC_SAL_URL,
    },
    { type: "heading", text: "17. Disposições gerais" },
    {
      type: "paragraph",
      text: "Se qualquer disposição for considerada inválida, as restantes mantêm-se em vigor. Estes Termos constituem o acordo integral entre as partes quanto à Aplicação, substituindo acordos anteriores. A tolerância de um incumprimento não constitui renúncia. O Desenvolvedor pode ceder estes Termos; o utilizador não pode ceder a sua posição sem consentimento. Nenhuma parte é responsável por incumprimentos devidos a força maior.",
    },
    { type: "heading", text: "18. Idioma prevalecente" },
    {
      type: "paragraph",
      text: "Estes Termos são redigidos em português. As traduções, incluindo a versão inglesa disponível na Aplicação, são fornecidas para conveniência; em caso de divergência, prevalece a versão portuguesa.",
    },
    { type: "heading", text: "19. Contacto e suporte" },
    {
      type: "paragraph",
      text: `O suporte da Aplicação é prestado pelo Operador. Para questões sobre estes Termos, escreva para ${CONTACT_EMAIL}.`,
    },
    { type: "heading", text: "20. Versão e histórico" },
    {
      type: "paragraph",
      text: "Versão atual: 26 de dezembro de 2026. As versões anteriores estão disponíveis no website ou mediante pedido, e o histórico de alterações é mantido pelo Operador.",
    },
  ],
};

/**
 * Portuguese version of the Privacy Policy.
 *
 * Mirrors what the app actually does: local-only user data, Firebase
 * Analytics, AdMob, local notifications and Expo updates. It must stay aligned
 * with the Google Play Data Safety form and the App Store privacy labels.
 */
export const PRIVACY_PT: LegalDocumentContent = {
  title: "Política de Privacidade",
  blocks: [
    {
      type: "paragraph",
      text: "Esta Política de Privacidade explica como a aplicação «Dicionário Angolano» trata os dados pessoais dos utilizadores. Ao utilizar a Aplicação, o utilizador declara ter lido esta Política.",
    },
    { type: "heading", text: "1. Responsável pelo tratamento e contacto" },
    {
      type: "paragraph",
      text: `O responsável pelo tratamento é o operador registado na União Europeia (Roménia) identificado no final desta Política. Contacto oficial para questões de privacidade e exercício de direitos: ${CONTACT_EMAIL}.`,
    },
    { type: "heading", text: "2. Âmbito e definições" },
    {
      type: "paragraph",
      text: "Esta Política aplica-se ao tratamento efetuado através da Aplicação em iOS e Android. «Dados pessoais» são informações relativas a uma pessoa singular identificada ou identificável. «Tratamento» é qualquer operação efetuada sobre dados pessoais. A Política é redigida em português; as traduções são de conveniência e prevalece a versão portuguesa em caso de divergência.",
    },
    { type: "heading", text: "3. Dados tratados, finalidades e bases legais" },
    {
      type: "list",
      items: [
        "Favoritos, histórico de palavras e idioma - finalidade: funcionamento da Aplicação; base legal: execução do serviço; guardados apenas no dispositivo.",
        "Aceitação dos documentos legais (datas, versão da app e momento) - finalidade: cumprimento legal e prova de consentimento; base legal: obrigação legal e interesse legítimo; guardado apenas no dispositivo.",
        "Eventos de utilização (abertura da app, ecrãs, palavras consultadas, termos de pesquisa, favoritos, partilhas, idioma) - finalidade: análise de uso e melhoria do conteúdo; base legal: consentimento; destinatário: Google Firebase Analytics.",
        "Identificadores (ID de publicidade/IDFA, ID de instalação) e dados técnicos (modelo, sistema, idioma) - finalidade: publicidade e analytics; base legal: consentimento; destinatários: Google AdMob, Meta Audience Network e Firebase.",
        "Dados de anúncios (impressões, cliques, receita) - finalidade: entrega e medição de publicidade; base legal: consentimento; destinatário: Google e parceiros de mediação (incluindo Meta Audience Network).",
        "Dados técnicos de atualização (versão, plataforma, IP, ID de instalação) - finalidade: entrega de atualizações over-the-air; base legal: execução do serviço; destinatário: Expo (EAS).",
        "Erros capturados pela Aplicação (mensagem e contexto) - finalidade: estabilidade e correção de defeitos; base legal: interesse legítimo; destinatário: Firebase Analytics.",
      ],
    },
    {
      type: "paragraph",
      text: "Não tratamos dados de localização precisa, contactos, fotos, microfone, câmara, saúde, dados financeiros nem conteúdo enviado pelo utilizador, e não existem contas nem autenticação.",
    },
    { type: "heading", text: "4. Dados guardados apenas no dispositivo" },
    {
      type: "paragraph",
      text: "Favoritos, histórico, idioma e a aceitação destes documentos são guardados localmente no dispositivo, em armazenamento da aplicação (MMKV/AsyncStorage). Estes dados não são enviados para servidores do Desenvolvedor, não são cifrados pelo sistema de armazenamento e são eliminados quando a Aplicação é desinstalada.",
    },
    { type: "heading", text: "5. Analytics" },
    {
      type: "paragraph",
      text: "Utilizamos o Firebase Analytics (Google) para compreender como a Aplicação é utilizada e melhorar o conteúdo. A recolha está desativada por omissão e só é ativada depois de o utilizador consentir; pode ser desligada em qualquer momento em «Privacidade e dados». A recusa mantém a recolha desligada.",
    },
    {
      type: "paragraph",
      text: "Os eventos incluem abertura da aplicação, ecrãs visitados, palavras abertas, termos de pesquisa, favoritos, partilhas, reprodução de áudio, abertura de notificações, erros e interações com anúncios. O Google retém os dados de eventos por um período padrão de 14 meses, configurado na conta Firebase do Desenvolvedor.",
    },
    { type: "heading", text: "6. Publicidade e personalização" },
    {
      type: "paragraph",
      text: "A Aplicação mostra anúncios através do Google AdMob e dos seus parceiros de mediação publicitária, incluindo a Meta Audience Network (Meta Platforms, Inc. / Meta Platforms Ireland Limited). Antes de qualquer pedido de anúncio, é apresentado o formulário de consentimento do Google (UMP). No iOS, pode também ser pedida autorização para rastreio (App Tracking Transparency — ATT), cujo estado é transmitido à Meta Audience Network para que os anúncios possam ser personalizados apenas quando autorizados.",
    },
    {
      type: "list",
      items: [
        "Com consentimento: os anúncios podem ser personalizados com base no identificador de publicidade.",
        "Sem consentimento: são pedidos anúncios não personalizados e o identificador não é usado para personalização.",
        "O utilizador pode rever ou retirar o consentimento em «Privacidade e dados», no menu da Aplicação.",
        "Os parceiros publicitários do Google podem receber dados técnicos e identificadores para entrega e medição de anúncios.",
      ],
    },
    {
      type: "link",
      text: "Como o Google utiliza dados em publicidade",
      url: "https://policies.google.com/technologies/ads",
    },
    { type: "heading", text: "7. Notificações" },
    {
      type: "paragraph",
      text: "A Aplicação pode agendar notificações locais com palavras do dicionário. As notificações são geradas no dispositivo, não passam por servidores do Desenvolvedor e podem ser desativadas nas definições do sistema ou no ecrã de notificações da Aplicação.",
    },
    { type: "heading", text: "8. Atualizações e verificações técnicas" },
    {
      type: "paragraph",
      text: "A Aplicação usa o Expo Updates para receber atualizações over-the-air, enviando para servidores da Expo (EAS) dados técnicos como versão da aplicação, plataforma, identificador de instalação e endereço IP. Para verificar a conectividade real antes de pedir anúncios, a Aplicação pode ainda efetuar pedidos técnicos (HTTP HEAD) a domínios de diagnóstico da Google, Cloudflare e Apple, expondo o endereço IP a esses prestadores. A obtenção e as atualizações através das lojas são também sujeitas às políticas da Apple e da Google.",
    },
    { type: "heading", text: "9. Partilha e subprocessadores" },
    {
      type: "paragraph",
      text: "Não vendemos dados pessoais. Partilhamos dados apenas com os prestadores necessários ao funcionamento da Aplicação, que atuam como subprocessadores ou responsáveis independentes nos termos das suas próprias políticas:",
    },
    {
      type: "list",
      items: [
        "Google (AdMob, Firebase Analytics), para publicidade, verificação de conectividade e estatísticas de utilização.",
        "Meta Platforms (Meta Audience Network), enquanto parceiro de mediação publicitária via Google AdMob.",
        "Cloudflare, para pedidos técnicos de verificação de conectividade (apenas endereço IP).",
        "Expo (EAS Update), para entrega de atualizações over-the-air.",
        "Apple e Google, enquanto lojas de aplicações, verificação de conectividade, distribuição, atualizações e relatórios agregados.",
      ],
    },
    {
      type: "link",
      text: "Política de Privacidade do Google",
      url: "https://policies.google.com/privacy",
    },
    {
      type: "link",
      text: "Política de Privacidade da Meta (Audience Network)",
      url: "https://www.facebook.com/privacy/policy/",
    },
    {
      type: "link",
      text: "Política de Privacidade da Cloudflare",
      url: "https://www.cloudflare.com/privacypolicy/",
    },
    {
      type: "link",
      text: "Privacidade na Apple",
      url: "https://www.apple.com/legal/privacy/",
    },
    { type: "heading", text: "10. Transferências internacionais" },
    {
      type: "paragraph",
      text: "Os prestadores indicados podem tratar dados fora de Angola, incluindo nos Estados Unidos e na União Europeia. Essas transferências são suportadas por garantias contratuais adequadas dos prestadores, como as Cláusulas Contratuais-Tipo da Comissão Europeia e, quando aplicável, o EU-U.S. Data Privacy Framework.",
    },
    { type: "heading", text: "11. Retenção" },
    {
      type: "list",
      items: [
        "Favoritos, histórico, idioma e aceitação legal: até à eliminação pelo utilizador ou à desinstalação.",
        "Eventos de analytics: 14 meses (retenção configurada no Firebase).",
        "Dados de publicidade: segundo as políticas de retenção do Google.",
        "Dados técnicos de atualização: pelo período necessário à entrega da atualização, segundo a Expo.",
      ],
    },
    { type: "heading", text: "12. Segurança" },
    {
      type: "paragraph",
      text: "Adotamos medidas técnicas e organizacionais adequadas para proteger os dados. Os dados guardados localmente não são cifrados pelo armazenamento da aplicação, pelo que se recomenda a proteção do dispositivo por código de acesso. Nenhuma transmissão pela internet é totalmente segura, pelo que não é possível garantir segurança absoluta.",
    },
    { type: "heading", text: "13. Direitos do titular" },
    {
      type: "paragraph",
      text: "Nos termos do RGPD, do UK GDPR, da Lei angolana nº 22/11 e, quando aplicável, da LGPD e das leis estaduais norte-americanas, o utilizador pode solicitar acesso, retificação, eliminação, limitação, portabilidade ou oposição ao tratamento, bem como retirar o consentimento a qualquer momento, sem afetar a licitude do tratamento já realizado.",
    },
    {
      type: "list",
      items: [
        `Para exercer direitos, escreva para ${CONTACT_EMAIL}; respondemos no prazo de 30 dias.`,
        "Para revogar o consentimento de anúncios, use «Privacidade e dados» na Aplicação.",
        "Para apagar os dados locais, elimine os itens no histórico/favoritos ou desinstale a Aplicação.",
        "Pode apresentar reclamação à Autoridade Nacional de Supervisão do Tratamento de Dados Pessoais da Roménia (ANSPDCP — dataprotection.ro), à Agência de Proteção de Dados de Angola (APD — apd.ao) ou à autoridade de controlo do seu país.",
      ],
    },
    {
      type: "link",
      text: "ANSPDCP — Autoridade de Proteção de Dados da Roménia",
      url: "https://www.dataprotection.ro/",
    },
    {
      type: "link",
      text: "Agência de Proteção de Dados de Angola",
      url: "https://www.apd.ao/",
    },
    { type: "heading", text: "14. Menores" },
    {
      type: "paragraph",
      text: "A Aplicação não é dirigida a menores de 13 anos e não recolhe intencionalmente dados de menores. Não é solicitado tratamento para publicidade dirigida a crianças. Se um responsável legal considerar que um menor forneceu dados, pode contactar-nos para eliminação.",
    },
    { type: "heading", text: "15. Não venda e não partilha" },
    {
      type: "paragraph",
      text: "Não vendemos dados pessoais. A publicidade personalizada pode ser considerada «partilha» ao abrigo de algumas leis estaduais norte-americanas; o utilizador pode optar por anúncios não personalizados em «Privacidade e dados», o que impede essa partilha para personalização.",
    },
    { type: "heading", text: "16. Decisões automatizadas" },
    {
      type: "paragraph",
      text: "Não são tomadas decisões com efeitos jurídicos ou significativos exclusivamente com base em tratamento automatizado, incluindo definição de perfis.",
    },
    { type: "heading", text: "17. Alterações, versão e contacto" },
    {
      type: "paragraph",
      text: "Esta Política pode ser atualizada para refletir alterações na Aplicação, nos prestadores utilizados ou na lei aplicável. Alterações materiais serão comunicadas na Aplicação e, sempre que exigido por lei, voltaremos a solicitar o seu consentimento. A data da última atualização é apresentada no início do documento.",
    },
    {
      type: "paragraph",
      text: `Versão atual: 26 de dezembro de 2026. Para questões sobre esta Política, escreva para ${CONTACT_EMAIL}.`,
    },
  ],
};

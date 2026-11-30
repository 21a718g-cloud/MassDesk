import { assetUrl } from "@/lib/utils";

export type Locale = "pt" | "en";

export interface NavItem {
  id: "about" | "features" | "sources" | "faq";
  label: string;
  href: string;
}

export interface BentoCardCopy {
  id: "catalog" | "downloads" | "installers" | "activation";
  title: string;
  description: string;
  span: "wide" | "narrow";
}

export interface SourcePoint {
  id: string;
  title: string;
  detail: string;
  href?: string;
  linkLabel?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface FooterColumn {
  title: string;
  links: { label: string; href: string; external?: boolean; action?: "repo" }[];
}

export interface SiteCopy {
  meta: {
    title: string;
    description: string;
  };
  nav: {
    items: NavItem[];
    linksMenuLabel: string;
    linksMenuItems: {
      title: string;
      description: string;
      href: string;
      external?: boolean;
      action?: "repo";
    }[];
    downloadCta: string;
    languageLabel: string;
    openMenuLabel: string;
    closeMenuLabel: string;
  };
  hero: {
    title: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
    showcaseImageSrc: string;
    showcaseAlt: string;
    repoPendingTitle: string;
    repoPendingDescription: string;
  };
  about: {
    title: string;
    description: string;
    cta: string;
  };
  features: {
    title: string;
    subtitle: string;
    cards: BentoCardCopy[];
  };
  sources: {
    title: string;
    subtitle: string;
    diagramLabel: string;
    points: SourcePoint[];
  };
  download: {
    title: string;
    subtitle: string;
    primaryButton: string;
    pendingToastTitle: string;
    pendingToastDescription: string;
    inlineNotice: string;
  };
  faq: {
    title: string;
    items: FaqItem[];
  };
  footer: {
    description: string;
    madeByLabel: string;
    tagline: string;
    columns: FooterColumn[];
    backToTopLabel: string;
  };
}

export const siteContent: Record<Locale, SiteCopy> = {
  pt: {
    meta: {
      title: "MassDesk: Office e Windows, sem complicação",
      description:
        "Aplicação portátil para Windows 10 e 11 que reúne o catálogo do Office, os instaladores da Microsoft e as ferramentas do Massgrave.",
    },
    nav: {
      items: [
        { id: "about", label: "Sobre", href: "#about" },
        { id: "features", label: "Recursos", href: "#features" },
        { id: "sources", label: "Origens", href: "#sources" },
        { id: "faq", label: "FAQ", href: "#faq" },
      ],
      linksMenuLabel: "Links",
      linksMenuItems: [
        {
          title: "Massgrave",
          description: "Site oficial e catálogo Office C2R.",
          href: "https://massgrave.dev",
          external: true,
        },
        {
          title: "MAS (GitHub)",
          description: "Repositório Microsoft Activation Scripts.",
          href: "https://github.com/massgravel/Microsoft-Activation-Scripts",
          external: true,
        },
        {
          title: "CAS (GitHub)",
          description: "Check Activation Status de abbodi1406.",
          href: "https://github.com/gravesoft/CAS",
          external: true,
        },
        {
          title: "GitHub do MassDesk",
          description: "Código aberto da aplicação (brevemente).",
          href: "#download",
          action: "repo",
        },
      ],
      downloadCta: "Transferir",
      languageLabel: "PT",
      openMenuLabel: "Abrir menu de navegação",
      closeMenuLabel: "Fechar menu de navegação",
    },
    hero: {
      title: "Office e Windows, sem complicação.",
      subtitle:
        "Descarrega o instalador oficial, lança a configuração da Microsoft e ativa o Office ou o Windows na mesma janela.",
      primaryCta: "Transferir para Windows",
      secondaryCta: "Ver no GitHub",
      showcaseImageSrc: assetUrl("showcase/massdesk-catalog-dark-pt.png"),
      showcaseAlt:
        "Janela da aplicação MassDesk em português com o catálogo Office 365 e barra lateral escura.",
      repoPendingTitle: "Repositório em preparação",
      repoPendingDescription:
        "A aplicação portátil ainda está a ser finalizada. O link do GitHub fica disponível antes da primeira versão.",
    },
    about: {
      title: "O que é o MassDesk?",
      description:
        "O MassDesk junta o catálogo do Office, os instaladores oficiais da Microsoft e as ferramentas do Massgrave numa aplicação simples para Windows. Escolhes o produto e tratas de tudo pela mesma janela, sem comandos na consola.",
      cta: "Transferir para Windows",
    },
    features: {
      title: "O essencial, numa só app.",
      subtitle:
        "Escolhe o Office que precisas, acompanha a transferência e ativa o sistema a partir do mesmo sítio.",
      cards: [
        {
          id: "catalog",
          title: "Catálogo Office.",
          description:
            "Todas as versões de Office, Visio e Project num só lugar, com escolha direta de idioma e opções avançadas recolhidas.",
          span: "wide",
        },
        {
          id: "downloads",
          title: "Transferências com retoma.",
          description:
            "Pausa quando precisares e continua mais tarde, com limpeza automática dos ficheiros após instalar.",
          span: "narrow",
        },
        {
          id: "installers",
          title: "Instalador oficial.",
          description:
            "Abre o instalador original da Microsoft diretamente e avisa pelo Windows assim que terminar.",
          span: "narrow",
        },
        {
          id: "activation",
          title: "Ativação e estado.",
          description:
            "Ativa o Office e o Windows na mesma janela e confirma se já está tudo pronto a usar.",
          span: "wide",
        },
      ],
    },
    sources: {
      title: "Tudo vem dos originais.",
      subtitle:
        "O MassDesk organiza os passos. Os instaladores e as ferramentas de ativação vêm sempre das fontes que o Massgrave indica.",
      diagramLabel:
        "O MassDesk como ponto central de acesso às fontes oficiais Microsoft.",
      points: [
        {
          id: "c2r",
          title: "Instaladores da Microsoft",
          detail:
            "Os ficheiros são descarregados diretamente dos servidores da Microsoft, a partir dos links publicados pelo Massgrave.",
          href: "https://massgrave.dev/office_c2r_links",
          linkLabel: "Ver catálogo",
        },
        {
          id: "mas",
          title: "Ativação com os scripts do Massgrave",
          detail:
            "A ativação é feita com os Microsoft Activation Scripts, os mesmos que o Massgrave disponibiliza e mantém publicamente.",
          href: "https://github.com/massgravel/Microsoft-Activation-Scripts",
          linkLabel: "Ver no GitHub",
        },
        {
          id: "cas",
          title: "Verificação do estado de licença",
          detail:
            "O estado de ativação é lido com o Check Activation Status de código aberto, sem qualquer modificação.",
          href: "https://github.com/gravesoft/CAS",
          linkLabel: "Ver no GitHub",
        },
        {
          id: "portable",
          title: "Sem instalador e sem lixo",
          detail:
            "Abres o executável diretamente de qualquer pasta. Os dados temporários ficam guardados automaticamente em AppData e são limpos após instalar.",
        },
      ],
    },
    download: {
      title: "Transferir o MassDesk",
      subtitle:
        "Executável direto para Windows 10 e 11. Sem instalação: abre o MassDesk.exe a partir de Transferências.",
      primaryButton: "Transferir o executável",
      pendingToastTitle: "Aplicação em desenvolvimento",
      pendingToastDescription:
        "Este é o protótipo de pré-lançamento. O ficheiro MassDesk.exe ficará disponível aqui na primeira versão.",
      inlineNotice:
        "O MassDesk ainda está em construção. Assim que a primeira versão sair, este botão transfere o executável.",
    },
    faq: {
      title: "Perguntas frequentes",
      items: [
        {
          id: "modify",
          question: "O MassDesk altera ficheiros do Massgrave ou da Microsoft?",
          answer:
            "Não. Os instaladores vêm dos links oficiais da Microsoft e os scripts correm sem qualquer alteração.",
        },
        {
          id: "install",
          question: "Preciso de instalar o programa no Windows?",
          answer:
            "Não. Basta abrir o executável diretamente da pasta Transferências. Os dados temporários ficam guardados em AppData e os ficheiros de instalação são eliminados após concluir.",
        },
        {
          id: "scope",
          question: "O que é possível fazer na primeira versão?",
          answer:
            "Descarregar e instalar o Office (suites, Visio e Project), ativar o Office e o Windows, e verificar o estado da ativação.",
        },
        {
          id: "existing",
          question: "Funciona se já tiver o Office instalado?",
          answer:
            "Sim. A aplicação deteta instalações existentes no computador, mesmo que tenham sido feitas fora do MassDesk.",
        },
        {
          id: "activate-flow",
          question: "O que acontece quando clico em Ativar?",
          answer:
            "O MassDesk descarrega os scripts oficiais do Massgrave (MAS e CAS) a partir de um commit exato, valida o hash SHA-256 e executa-os com pedido de administrador (UAC) sem os modificar e sem telemetria.",
        },
        {
          id: "smartscreen",
          question:
            "O Windows mostrou um aviso de segurança ao abrir o programa. É normal?",
          answer:
            "Sim. Como é um projeto gratuito e de código aberto sem certificado digital pago, o SmartScreen do Windows pode mostrar um aviso na primeira abertura. Podes verificar o hash SHA-256 e o relatório do VirusTotal na página da Release no GitHub antes de clicar em Mais informações e Executar mesmo assim.",
        },
        {
          id: "when",
          question: "Quando fica disponível para transferir?",
          answer:
            "A aplicação ainda está em construção. Assim que a primeira versão estiver pronta, o ficheiro fica disponível aqui.",
        },
      ],
    },
    footer: {
      description:
        "Aplicação portátil para Windows que reúne instaladores oficiais da Microsoft e ferramentas do Massgrave numa única interface.",
      madeByLabel: "Criado por",
      tagline:
        "Gratuito e de código aberto. Sem afiliação oficial com a Microsoft ou o Massgrave.",
      columns: [
        {
          title: "Navegar",
          links: [
            { label: "Sobre", href: "#about" },
            { label: "Recursos", href: "#features" },
            { label: "Origens", href: "#sources" },
            { label: "Transferir", href: "#download" },
            { label: "FAQ", href: "#faq" },
          ],
        },
        {
          title: "Origens",
          links: [
            {
              label: "Massgrave",
              href: "https://massgrave.dev",
              external: true,
            },
            {
              label: "Office C2R Links",
              href: "https://massgrave.dev/office_c2r_links",
              external: true,
            },
            {
              label: "MAS (GitHub)",
              href: "https://github.com/massgravel/Microsoft-Activation-Scripts",
              external: true,
            },
            {
              label: "CAS (GitHub)",
              href: "https://github.com/gravesoft/CAS",
              external: true,
            },
          ],
        },
        {
          title: "Projeto",
          links: [
            {
              label: "jauzin23 (GitHub)",
              href: "https://github.com/jauzin23",
              external: true,
            },
            {
              label: "Repositório MassDesk",
              href: "#download",
              action: "repo",
            },
            { label: "Licença GPL-3.0", href: "#sources" },
          ],
        },
      ],
      backToTopLabel: "Voltar ao topo",
    },
  },
  en: {
    meta: {
      title: "MassDesk: Office and Windows, made simple",
      description:
        "Portable Windows 10 and 11 app combining the Office catalog, Microsoft installers, and Massgrave tools.",
    },
    nav: {
      items: [
        { id: "about", label: "About", href: "#about" },
        { id: "features", label: "Features", href: "#features" },
        { id: "sources", label: "Sources", href: "#sources" },
        { id: "faq", label: "FAQ", href: "#faq" },
      ],
      linksMenuLabel: "Links",
      linksMenuItems: [
        {
          title: "Massgrave",
          description: "Official site and Office C2R catalog.",
          href: "https://massgrave.dev",
          external: true,
        },
        {
          title: "MAS (GitHub)",
          description: "Microsoft Activation Scripts repository.",
          href: "https://github.com/massgravel/Microsoft-Activation-Scripts",
          external: true,
        },
        {
          title: "CAS (GitHub)",
          description: "Check Activation Status by abbodi1406.",
          href: "https://github.com/gravesoft/CAS",
          external: true,
        },
        {
          title: "MassDesk GitHub",
          description: "Open-source app code (coming soon).",
          href: "#download",
          action: "repo",
        },
      ],
      downloadCta: "Download",
      languageLabel: "EN",
      openMenuLabel: "Open navigation menu",
      closeMenuLabel: "Close navigation menu",
    },
    hero: {
      title: "Office and Windows, made simple.",
      subtitle:
        "Download the official installer, launch Microsoft setup, and activate Office or Windows in the same window.",
      primaryCta: "Download for Windows",
      secondaryCta: "View on GitHub",
      showcaseImageSrc: assetUrl("showcase/massdesk-catalog-dark-en.png"),
      showcaseAlt:
        "MassDesk application window in English showing the Office 365 catalog and dark sidebar.",
      repoPendingTitle: "Repository coming soon",
      repoPendingDescription:
        "The portable app is still being finalized. The GitHub link will be available before the first release.",
    },
    about: {
      title: "What is MassDesk?",
      description:
        "MassDesk brings the Office catalog, official Microsoft installers, and Massgrave tools together in one simple Windows app. Pick the product and handle everything in one window, without console commands.",
      cta: "Download for Windows",
    },
    features: {
      title: "Everything essential, in one app.",
      subtitle:
        "Pick the Office you need, track your download, and activate your system from the same place.",
      cards: [
        {
          id: "catalog",
          title: "Office catalog.",
          description:
            "Every version of Office, Visio, and Project in one place, with quick language selection and optional advanced choices.",
          span: "wide",
        },
        {
          id: "downloads",
          title: "Resumable downloads.",
          description:
            "Pause whenever you need and resume later, with automatic cleanup once installation finishes.",
          span: "narrow",
        },
        {
          id: "installers",
          title: "Official installer.",
          description:
            "Launches Microsoft's original installer directly and notifies you in Windows when setup completes.",
          span: "narrow",
        },
        {
          id: "activation",
          title: "Activation and status.",
          description:
            "Activate Office and Windows in one window and check whether everything is ready to use.",
          span: "wide",
        },
      ],
    },
    sources: {
      title: "Everything comes from the originals.",
      subtitle:
        "MassDesk organizes the steps. Installers and activation tools always come from the sources Massgrave points to.",
      diagramLabel:
        "MassDesk as a central access point for official Microsoft sources.",
      points: [
        {
          id: "c2r",
          title: "Microsoft installers",
          detail:
            "Files are downloaded directly from Microsoft's servers, using the links published by Massgrave.",
          href: "https://massgrave.dev/office_c2r_links",
          linkLabel: "View catalog",
        },
        {
          id: "mas",
          title: "Activation via Massgrave scripts",
          detail:
            "Activation runs through the Microsoft Activation Scripts, the same ones Massgrave publishes and maintains publicly.",
          href: "https://github.com/massgravel/Microsoft-Activation-Scripts",
          linkLabel: "View on GitHub",
        },
        {
          id: "cas",
          title: "License status check",
          detail:
            "Activation state is read with the open-source Check Activation Status tool, without any modification.",
          href: "https://github.com/gravesoft/CAS",
          linkLabel: "View on GitHub",
        },
        {
          id: "portable",
          title: "No installer, zero clutter",
          detail:
            "Run the executable straight from any folder. Temporary files are stored in AppData and cleaned up automatically after installation.",
        },
      ],
    },
    download: {
      title: "Download MassDesk",
      subtitle:
        "Direct executable for Windows 10 and 11. No installation needed: open MassDesk.exe straight from Downloads.",
      primaryButton: "Download executable",
      pendingToastTitle: "App in development",
      pendingToastDescription:
        "This is the pre-release prototype. MassDesk.exe will be available here on the first release.",
      inlineNotice:
        "MassDesk is still under construction. As soon as the first version ships, this button downloads the executable.",
    },
    faq: {
      title: "Frequently asked questions",
      items: [
        {
          id: "modify",
          question: "Does MassDesk modify Massgrave or Microsoft files?",
          answer:
            "No. Installers come from official Microsoft links and scripts run without any modification.",
        },
        {
          id: "install",
          question: "Do I need to install anything on Windows?",
          answer:
            "No. Just open the executable straight from Downloads. Temporary files stay in AppData and installer files are removed automatically once setup finishes.",
        },
        {
          id: "scope",
          question: "What can I do in the first release?",
          answer:
            "Download and install Office (suites, Visio, and Project), activate Office and Windows, and check activation status.",
        },
        {
          id: "existing",
          question: "Does it work if Office is already installed?",
          answer:
            "Yes. The app detects existing installations on the computer, even if they were installed outside MassDesk.",
        },
        {
          id: "activate-flow",
          question: "What happens when I click Activate?",
          answer:
            "MassDesk fetches the official Massgrave scripts (MAS and CAS) from a pinned Git commit, verifies their SHA-256 hash, and runs them with standard Windows elevation (UAC) without modifying them and with zero telemetry.",
        },
        {
          id: "smartscreen",
          question:
            "Windows showed a security warning when opening the app. Is that normal?",
          answer:
            "Yes. Because this is a free open-source project without a paid code-signing certificate, Windows SmartScreen may show a prompt on first launch. You can verify the SHA-256 checksum and VirusTotal report on the GitHub Release page before clicking More info and Run anyway.",
        },
        {
          id: "when",
          question: "When will it be ready to download?",
          answer:
            "The app is still under construction. As soon as the first release is ready, the file will be available here.",
        },
      ],
    },
    footer: {
      description:
        "Portable Windows app bringing official Microsoft installers and Massgrave tools together in one interface.",
      madeByLabel: "Built by",
      tagline:
        "Free and open source. No official affiliation with Microsoft or Massgrave.",
      columns: [
        {
          title: "Navigate",
          links: [
            { label: "About", href: "#about" },
            { label: "Features", href: "#features" },
            { label: "Sources", href: "#sources" },
            { label: "Download", href: "#download" },
            { label: "FAQ", href: "#faq" },
          ],
        },
        {
          title: "Sources",
          links: [
            {
              label: "Massgrave",
              href: "https://massgrave.dev",
              external: true,
            },
            {
              label: "Office C2R Links",
              href: "https://massgrave.dev/office_c2r_links",
              external: true,
            },
            {
              label: "MAS (GitHub)",
              href: "https://github.com/massgravel/Microsoft-Activation-Scripts",
              external: true,
            },
            {
              label: "CAS (GitHub)",
              href: "https://github.com/gravesoft/CAS",
              external: true,
            },
          ],
        },
        {
          title: "Project",
          links: [
            {
              label: "jauzin23 (GitHub)",
              href: "https://github.com/jauzin23",
              external: true,
            },
            { label: "MassDesk Repository", href: "#download", action: "repo" },
            { label: "GPL-3.0 License", href: "#sources" },
          ],
        },
      ],
      backToTopLabel: "Back to top",
    },
  },
};

# Protótipo de site MassDesk (`website-review`)

Pré-visualização interativa e navegável para rever o desenho e a arquitetura do site do **MassDesk** antes da implementação da versão final de produção.

## Bibliotecas e direção visual

- **Base visual:** grafite escuro (`#121212` / `#0d0d0d` / `#111113`) com destaque em azul cobalto e gelo (`#2563EB` -> `#38BDF8`), alinhada à estrutura e ritmo do `hydralauncher.gg/pt`.
- **Componentes e fundos de biblioteca:** `shadcn/ui` (`radix-nova`), **Magic UI** (`@magicui/dither` preset `horizon` apenas no Hero, `@magicui/animated-beam` em `#sources`, `@magicui/border-beam` no header pinned e no palco de download, `@magicui/magic-card`, `@magicui/blur-fade`), `motion/react`, `@phosphor-icons/react` e `sonner`.
- **Tipografia self-hosted:** `Plus Jakarta Sans`, `Noto Sans` e `JetBrains Mono` via `@fontsource-variable/*`.

## Abrir localmente

Executar nesta pasta (`docs/prototypes/website-review`):

```powershell
npm install
node .\node_modules\vite\bin\vite.js --host 127.0.0.1 --port 4174
```

Abrir `http://127.0.0.1:4174/`.

## Verificação e limites

- **Bilingue (`pt-PT` / `EN`):** alterna toda a cópia e `<html lang>` diretamente no header.
- **Pré-lançamento honesto:** como a aplicação portátil `MassDesk.exe` ainda está em desenvolvimento e não há URL remoto de repositório configurado em `src/config/siteConfig.ts`, os botões de download final e GitHub mostram feedback explícito de pré-lançamento em vez de downloads falsos ou links mortos.
- Este protótipo serve para validação visual e funcional antes da greenlight para o site final.

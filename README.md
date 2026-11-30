# MassDesk

Repositório principal do **MassDesk**, organizado num monorepo simples que separa a aplicação desktop do website de apresentação.

## Estrutura do Repositório

```text
MassDesk/
├── .github/workflows/   # Pipelines de release da app e deploy do website (GitHub Pages)
├── apps/
│   ├── desktop/         # Aplicação desktop (React + Vite + Tauri v2 / Rust)
│   └── website/         # Website de apresentação (React + Vite)
├── .gitignore
└── rust-toolchain.toml
```

## Pré-requisitos

- **Node.js** `^20.19.0 || >=22.12.0`
- **Rust** `1.92.0` (definido em `rust-toolchain.toml`)

## Comandos Principais

### Aplicação Desktop (`apps/desktop`)

```powershell
cd apps/desktop
npm install
npm run dev          # Frontend Vite
npm run tauri dev    # Aplicação Tauri completa
npm test             # Testes de interface (Vitest)
npm run build        # Verificação TypeScript + build Vite
npm run test:rust    # Testes do backend Rust (Cargo)
```

### Website (`apps/website`)

```powershell
cd apps/website
npm install
npm run dev          # Servidor local Vite
npm test             # Testes do website (Vitest)
npm run build        # Verificação TypeScript + build Vite
```

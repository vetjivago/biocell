This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

Última revisão do repositório: 24/11/2026.

## Backup completo (procedimento oficial)

Dois cliques em `E:\backup-biocell.bat` (cópia de `scripts/backup-biocell.bat`). O resultado fica em `E:\backups\biocell-<data-hora>\`:

- `codigo\biocell.bundle` — histórico completo do Git, todas as branches (`git clone biocell.bundle` para restaurar)
- `banco\tabelas\*.json` — todas as tabelas
- `banco\anexos\` — exames do prontuário, termos das OS, fotos dos pacientes, documentos das unidades
- `banco\resumo.json` — contagens

Detalhes em `scripts/backup-completo.ps1`. O banco só é lido. `E:\biocell-sistema` é uma cópia do `main` usada só para o backup — não editar nela.
O backup precisa rodar no Windows: o ambiente do Claude não alcança o banco do Supabase.

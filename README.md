# Diário da Gratidão

Aplicação React + Vite + PWA, com Firebase Authentication e dados da aplicação em Neon Postgres, servidos por Vercel Functions.

## Arquitetura

- **Frontend:** React + Vite + PWA, publicado na Vercel.
- **Identidade:** Firebase Authentication. As palavras-passe e sessões continuam no Firebase; o browser envia o ID token às funções.
- **Backend:** funções Node.js em `/api` da Vercel (Node 24 no projeto).
- **Base de dados:** Neon Postgres. O browser não recebe credenciais nem acede diretamente ao SQL.
- **IA:** Gemini chamado apenas por `/api/ai`, com chave privada na Vercel e quota diária por utilizador.

## Desenvolvimento local

1. Instala dependências com `npm install`.
2. Copia `.env.example` para `.env.local` e completa as variáveis.
3. Executa `npx vercel dev` (ou `npm run dev:vercel`) para correr o frontend e as funções `/api` no mesmo ambiente.
4. Para executar apenas o frontend, `npm run dev` inicia o Vite, mas os endpoints serverless não serão executados por esse servidor.

## Base de dados Neon

- `DATABASE_URL`: ligação Neon pooled (hostname contém `-pooler`), usada pelas funções.
- `DIRECT_URL`: ligação Neon direta, usada apenas por migrações.
- Executa `npm run db:migrate` para criar as tabelas e índices.
- Para conservar os registos antigos, define também `FIRESTORE_DATABASE_ID` (o ID da base Firestore atual) e executa `npm run db:import-firestore`. O importador preserva IDs, é repetível e não apaga nem altera o Firestore original.

Não uses a ligação pooled para migrações. Não publiques `.env.local`.

## Variáveis de ambiente na Vercel

Adiciona em **Project Settings → Environment Variables**, nos ambientes necessários:

- `DATABASE_URL`: Neon connection string pooled.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON completo da service account Firebase. Marca como **Sensitive**.
- `FIREBASE_PROJECT_ID`: ID do projeto Firebase usado no Authentication.
- `FIRESTORE_DATABASE_ID`: só para executar o importador da base Firestore antiga; não é necessário para as funções normais.
- `ADMIN_EMAILS`: e-mails administrativos separados por vírgulas. Os e-mails têm de estar verificados no Firebase.
- `GEMINI_API_KEY`: chave Gemini, usada exclusivamente pelo backend. Marca como **Sensitive**.

`DIRECT_URL` só é necessária no ambiente onde executas `npm run db:migrate`; não é necessária para os pedidos normais da aplicação.

## Segurança aplicada

- Todas as operações privadas verificam o Firebase ID token no servidor.
- Os utilizadores só acedem ao próprio perfil, diário e conclusões.
- A gestão de artigos, missões, exercícios, conquistas e contactos exige um e-mail verificado incluído em `ADMIN_EMAILS`.
- Pontos e sequências são calculados no backend; valores de pontos enviados pelo browser são ignorados.
- A IA tem limite diário por utilizador e a chave não é incluída no bundle Vite.
- Os contactos podem ser enviados sem conta, mas só administradores os podem consultar.

## Notas de migração

A autenticação Firebase é preservada. O importador `scripts/import-firestore.mjs` transfere perfis, entradas, conclusões, artigos, comentários, missões, exercícios, contactos e conquistas, preservando os IDs dos documentos. Executa-o apenas depois de criares o schema no Neon, com `FIRESTORE_DATABASE_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` e `DIRECT_URL` configurados. O processo é repetível e não altera nem apaga a base Firestore original. Confirma os totais importados antes de mudar o tráfego de produção.

O adaptador atual substitui os listeners Firestore por polling periódico à API Neon. Assim, os dados sincronizam entre dispositivos, mas as atualizações não são push em tempo real.

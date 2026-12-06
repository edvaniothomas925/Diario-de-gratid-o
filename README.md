# Diário da Gratidão

Aplicação React + Vite, com autenticação Firebase e dados aplicacionais em Neon Postgres através de Vercel Functions.

## Arquitetura

- **Frontend:** React + Vite + PWA, publicado na Vercel.
- **Identidade:** Firebase Authentication. As palavras-passe e sessões continuam no Firebase; o browser envia o ID token às funções.
- **Backend:** funções Node.js em `/api` da Vercel.
- **Base de dados:** Neon Postgres. O browser não recebe credenciais nem acede diretamente ao SQL.
- **IA:** Gemini chamado apenas por `/api/ai`, com chave privada na Vercel e quota diária por utilizador.

## Configuração local

1. Instala dependências com `npm install`.
2. Copia `.env.example` para `.env.local`.
3. Define `DATABASE_URL` com a ligação Neon pooled e `DIRECT_URL` com a ligação directa.
4. Define `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_PROJECT_ID`, `ADMIN_EMAILS` e `GEMINI_API_KEY`.
5. Executa `npm run db:migrate` para criar as tabelas.
6. Executa `npm run dev`.

As migrações devem usar a ligação directa; o backend deve usar a ligação pooled. Não publiques ficheiros `.env.local`.

## Variáveis na Vercel

Adiciona em **Project Settings → Environment Variables**:

- `DATABASE_URL`: Neon connection string com hostname `-pooler`.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON completo da service account Firebase.
- `FIREBASE_PROJECT_ID`: ID do projeto Firebase usado no Authentication.
- `ADMIN_EMAILS`: lista de e-mails administrativos separada por vírgulas.
- `GEMINI_API_KEY`: chave Gemini usada exclusivamente pela função serverless.

`DIRECT_URL` é necessária no ambiente onde as migrações são executadas; não é necessária para os pedidos normais da aplicação.

## Segurança

- Todas as operações privadas verificam o Firebase ID token no servidor.
- O utilizador só acede aos próprios registos, perfil e conclusões.
- Escrita de artigos, missões, exercícios, conquistas e contactos administrativos exige e-mail incluído em `ADMIN_EMAILS`.
- Pontos e sequências são calculados no backend; os valores enviados pelo browser são ignorados.
- A IA tem limite diário por utilizador e o segredo nunca é enviado ao bundle Vite.
- Contactos podem ser enviados sem conta, mas apenas administradores os podem consultar.

## Dados antigos

A autenticação Firebase é preservada. Os registos que ainda estejam no Firestore antigo não são copiados automaticamente para Neon por esta migração; mantém o projeto Firebase antigo intacto até exportares e validares os dados necessários.

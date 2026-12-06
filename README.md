# Diário da Gratidão

Aplicação React + Vite + PWA com Neon Postgres, Neon Managed Auth, Cloudflare Images, Workers AI e funções serverless na Vercel.

## Arquitetura

- **Frontend:** React + Vite + PWA, publicado na Vercel.
- **Autenticação:** Neon Managed Auth (Better Auth), com Google OAuth e e-mail/palavra-passe.
- **Backend:** funções serverless Node.js em `/api` na Vercel.
- **Base de dados:** Neon Postgres. O browser nunca recebe a ligação SQL nem credenciais.
- **Imagens:** Cloudflare Images para novos uploads de avatares. O Neon guarda apenas o URL de entrega.
- **IA:** Cloudflare Workers AI chamado por `/api/ai`; o token fica exclusivamente no servidor.
- **Assistente editorial:** a área Admin usa `/api/admin/content-assistant` para preparar rascunhos de artigos e missões com Workers AI. Apenas administradores verificados podem gerar ou publicar; os rascunhos são revistos e publicados por confirmação explícita.

## Desenvolvimento local

1. Instala dependências com `npm install`.
2. Copia `.env.example` para `.env.local` e completa as variáveis.
3. Executa `npm run dev:vercel` para correr o frontend e as funções `/api` no mesmo ambiente.
4. `npm run dev` inicia apenas o Vite; as funções serverless não estarão disponíveis nesse modo.

## Base de dados Neon

- `DATABASE_URL`: ligação Neon pooled (hostname com `-pooler`), usada pelas funções Vercel.
- `DIRECT_URL`: ligação Neon direta, usada em migrações e importação.
- Executa `npm run db:migrate` depois de configurar `DIRECT_URL`.
- Para trazer os dados antigos, define as variáveis de importação Firebase/Firestore e executa `npm run db:import-firestore`. O importador conserva os IDs antigos e não apaga nem altera o Firestore.

A migração inclui `users.auth_subject`, que associa a identidade Neon ao perfil antigo sem alterar o ID original usado pelas entradas, pontos, sequências e conclusões.

## Neon Managed Auth e Google

O frontend usa `VITE_NEON_AUTH_URL` e o adaptador React do Neon envia cookies de sessão com `credentials: include` nas chamadas cross-origin. As funções validam os JWTs com `NEON_AUTH_JWKS_URL` e confirmam o emissor com `NEON_AUTH_BASE_URL`. A política de privacidade de cookies de alguns navegadores (em especial Safari/ITP) pode bloquear cookies de terceiros; se isso acontecer em produção, será necessário colocar a autenticação atrás de um proxy no domínio da aplicação.

**OAuth Google em produção:** o Google partilhado do Neon serve apenas para desenvolvimento/pré-produção. O botão fica oculto enquanto `VITE_GOOGLE_OAUTH_ENABLED` não estiver em `true`. Antes de abrir o registo aos utilizadores, configura um OAuth Client do tipo Web no Google Cloud e adiciona no Neon Auth (ramo `production`) o Client ID e o Client Secret próprios. Só depois define `VITE_GOOGLE_OAUTH_ENABLED=true` na Vercel e cria um novo deployment.

A variável `GOOGLE_CLIENT_ID` guardada na Vercel não é lida pela aplicação nem configura o provedor Neon automaticamente. Os dois valores OAuth têm de ser inseridos na configuração do provedor Google dentro do Neon Auth; o segredo não deve ser exposto ao frontend. O Client ID guardado como variável Vercel não configura automaticamente o provedor Neon.

URI de redirecionamento autorizado no Google Cloud:

```
https://ep-divine-wave-bb7rf8cn.neonauth.c-15.us-east-1.aws.neon.tech/neondb/auth/callback/google
```

Origem autorizada da aplicação:

```
https://diario-gratidao.vercel.app
```

O domínio de produção já está na lista de trusted domains do Neon Auth. Para outros domínios de preview, adiciona a origem exata no Neon antes de testar OAuth.

## Cloudflare Images e Workers AI

`/api/avatar` recebe o upload autenticado, valida o tipo e o tamanho do ficheiro, chama a API Cloudflare Images e devolve o URL público da variante. O token nunca chega ao browser. O token usado para uploads precisa da permissão **Images Write**. O endpoint `/api/ai` chama o REST API de Workers AI com o modelo configurado no servidor. O token de IA precisa da permissão **Workers AI Read**; pode ser um token separado em `CLOUDFLARE_AI_API_TOKEN` ou o mesmo token de Images, desde que tenha ambas as permissões. O token nunca chega ao browser. Os avatares antigos guardados como Base64 continuam legíveis; os novos uploads passam a usar URL Cloudflare.

## Variáveis de ambiente na Vercel

Define pelo menos:

- `DATABASE_URL` (Sensitive): ligação Neon pooled.
- `NEON_AUTH_BASE_URL` e `NEON_AUTH_JWKS_URL`: endpoints públicos do Neon Auth, usados pelo backend.
- `VITE_NEON_AUTH_URL`: URL pública do Neon Auth, usada pelo frontend.
- `CLOUDFLARE_API_TOKEN` (Sensitive): token Cloudflare com Images Write e Workers AI Read, se for partilhado entre os serviços.
- `CLOUDFLARE_AI_API_TOKEN` (Sensitive, opcional): token separado com Workers AI Read; se não existir, o backend reutiliza `CLOUDFLARE_API_TOKEN`.
- `CLOUDFLARE_AI_MODEL` (opcional): modelo Workers AI; por omissão usa `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
- `CLOUDFLARE_ACCOUNT_ID` (Sensitive): identificador da conta Cloudflare.
- `ADMIN_EMAILS`: e-mails separados por vírgulas. Cada e-mail precisa estar verificado pelo Neon Auth.

`DIRECT_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_PROJECT_ID` e `FIRESTORE_DATABASE_ID` são usados localmente apenas para migração/importação de dados antigos. Não são necessários para os pedidos normais da aplicação.

## Segurança aplicada

- As operações privadas verificam a assinatura, o emissor e a audiência dos JWTs Neon via JWKS.
- Cada utilizador só acede ao próprio perfil, diário e conclusões.
- Os perfis antigos só são associados a uma nova conta quando o e-mail Neon está verificado e existe uma correspondência única.
- Administração exige e-mail verificado incluído em `ADMIN_EMAILS`.
- Pontos e sequências são calculados no backend; valores enviados pelo browser são ignorados.
- Upload de avatar exige sessão, valida imagem/tamanho e mantém o token Cloudflare no servidor.
- A IA tem limite diário por utilizador e a chave não é incluída no bundle Vite.

## Notas operacionais

O adaptador compatível com Firestore substitui listeners por polling periódico à API Neon. As alterações sincronizam entre dispositivos, mas não são push em tempo real. Escritas offline não ficam em fila para sincronização posterior.

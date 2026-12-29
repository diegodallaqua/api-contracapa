# API do Contracapa

API REST do **Contracapa**, um clube do livro à prova de spoiler: cada leitor registra em que página está e só recebe os comentários feitos até o ponto do livro que já alcançou.

O front end fica no repositório `contracapa`.

> [!IMPORTANT]
> **Este projeto não é open source.** O repositório é público somente para fins de portfólio, e o código é propriedade intelectual do autor. Veja [Direitos autorais](#direitos-autorais).

## Tecnologias

Node.js 24 (LTS), TypeScript em modo strict, Express 5, PostgreSQL, Prisma 7, Cloudflare R2, Zod, bcrypt e JWT. Testes com Vitest e Supertest. Documentação com OpenAPI/Swagger.

## Como rodar

Requisitos: Node.js 24 ou mais recente e um servidor PostgreSQL (desenvolvido com a versão 19).

1. Crie os bancos de desenvolvimento e de testes:

   ```sql
   CREATE DATABASE contracapa;
   CREATE DATABASE contracapa_test;
   ```

2. Copie `.env.example` para `.env` e preencha a senha do banco e o `JWT_SECRET`. Para criar um administrador, preencha também as variáveis `ADMIN_*`. As variáveis `R2_*` ativam o [envio de capas](#capas-no-cloudflare-r2) e podem ficar para depois.

3. Instale as dependências, aplique as migrações e crie os dados iniciais:

   ```bash
   npm ci
   npm run db:deploy
   npm run db:seed
   ```

4. Inicie a API:

   ```bash
   npm run dev
   ```

A API responde em `http://localhost:3333/api`, e a documentação interativa fica em `http://localhost:3333/docs`.

O seed cria o administrador definido no `.env` e a estante de demonstração, aberta pelo link "Explorar estante de demonstração" do front end. Ele pode ser executado de novo sem duplicar nada.

## Capas no Cloudflare R2

A imagem escolhida ao cadastrar um livro vai do navegador para a API, que a reduz para no máximo 400 x 600 px, converte para WebP, remove os metadados e a guarda em um bucket do [Cloudflare R2](https://developers.cloudflare.com/r2/). O banco guarda somente o endereço público. As capas da Open Library continuam sendo exibidas a partir do site dela.

Para ativar o envio:

1. No painel da Cloudflare, em **Storage & databases > R2 > Overview**, crie um bucket sem restrição de jurisdição.
2. Nas configurações do bucket, libere a leitura pública: **Public Development URL** para desenvolvimento ou **Custom Domains** para produção. O endereço `r2.dev` tem limite de acessos.
3. Em **Account Details > API Tokens**, crie um token com a permissão **Object Read & Write**, restrito a esse bucket.
4. Preencha as variáveis no `.env` e reinicie a API.

| Variável               | O que é                                                               |
| ---------------------- | --------------------------------------------------------------------- |
| `R2_ACCOUNT_ID`        | Identificador da conta, com 32 caracteres, exibido em Account Details |
| `R2_ACCESS_KEY_ID`     | Access Key ID do token                                                |
| `R2_SECRET_ACCESS_KEY` | Secret Access Key do token, exibida uma única vez                     |
| `R2_BUCKET`            | Nome do bucket                                                        |
| `R2_PUBLIC_URL`        | Endereço público do bucket, como `https://pub-xxxx.r2.dev`            |

Com as cinco em branco, a API funciona normalmente e só o envio de capas fica desligado. Com apenas algumas preenchidas, ela não inicia e informa quais faltam.

Não é preciso configurar CORS no bucket, porque o navegador só lê as imagens. Se o endereço público mudar, atualize as capas já salvas:

```sql
UPDATE book SET cover_url = replace(cover_url, 'https://endereco-antigo', 'https://endereco-novo');
```

## Scripts

| Comando                    | O que faz                                             |
| -------------------------- | ----------------------------------------------------- |
| `npm run dev`              | Inicia a API e reinicia a cada alteração              |
| `npm run build`            | Compila para `dist/`                                  |
| `npm start`                | Inicia a versão compilada                             |
| `npm run lint`             | Verifica o código com o ESLint                        |
| `npm run format`           | Formata o código com o Prettier                       |
| `npm run typecheck`        | Verifica os tipos                                     |
| `npm test`                 | Executa todos os testes                               |
| `npm run test:unit`        | Testa as regras de negócio com repositórios simulados |
| `npm run test:integration` | Testa as rotas em um banco PostgreSQL real            |
| `npm run db:migrate`       | Cria uma migração a partir de mudanças no schema      |
| `npm run db:deploy`        | Aplica as migrações pendentes                         |
| `npm run db:seed`          | Cria o administrador e a estante de demonstração      |

Os testes de integração **apagam todos os dados** do banco indicado em `TEST_DATABASE_URL`. Por segurança, eles só rodam se o nome do banco contiver `test`.

## Arquitetura

Monólito modular organizado por domínio. Cada módulo tem as mesmas camadas, e cada camada só conhece a seguinte:

```text
src/
├── server.ts             inicia o processo
├── app.ts                middlewares globais
├── api-router.ts         monta os módulos e as dependências entre eles
├── config/               variáveis de ambiente validadas
├── docs/                 documento OpenAPI, gerado a partir dos schemas do Zod
├── modules/
│   ├── auth/             cadastro, login, sessão e permissões
│   ├── users/
│   ├── books/            catálogo local, capas e cliente da Open Library
│   ├── readings/         estante e progresso
│   ├── comments/         comentários e regra de spoiler
│   └── reports/          denúncias
└── shared/               erros, validação, logs e banco
```

| Camada       | Responsabilidade                                     |
| ------------ | ---------------------------------------------------- |
| `routes`     | Endpoints e permissões                               |
| `controller` | Requisição e resposta HTTP, com validação da entrada |
| `service`    | Regras de negócio                                    |
| `repository` | Acesso ao banco                                      |

### Regra de spoiler

Fica em [`spoiler-rule.ts`](src/modules/comments/spoiler-rule.ts). A posição de um leitor ou de um comentário é `(página - 1) / total de páginas da edição`, o que permite comparar edições diferentes. O leitor recebe os próprios comentários e os de posição menor ou igual à sua. Dos demais, a API informa somente a quantidade.

O progresso usado é sempre o que está salvo no banco. Comentários denunciados deixam de aparecer para quem denunciou.

## Segurança

- A sessão é um JWT com expiração em cookie `HttpOnly`, `Secure` e `SameSite`. O `Secure` só é dispensado com `NODE_ENV=development` ou `test`.
- Toda escrita autenticada exige o cabeçalho `X-CSRF-Token`, com o valor devolvido ao abrir a sessão, e a origem da requisição é conferida.
- Excluir a conta ou trocar a senha encerra todas as sessões do usuário.
- As rotas de autenticação aceitam 30 requisições por endereço a cada 15 minutos. O envio de capas tem um limite igual, contado à parte.
- Das imagens enviadas, só é publicada a versão regravada pela API, sem metadados como o local da foto. Leitores não podem usar como capa um endereço de outro site.
- A conta de demonstração é compartilhada: só permite ler e atualizar o progresso, que volta ao início a cada acesso. Ela mostra apenas os comentários de contas fictícias, nunca os de leitores reais, e o tipo dela não pode ser alterado.
- Os logs não registram corpo, cookies nem texto de busca.

## Integração contínua

O workflow [`ci.yml`](.github/workflows/ci.yml) roda a cada pull request e a cada push na `main`: ESLint, Prettier, tipos, testes unitários, migrações, testes de integração e build. Para impedir a incorporação de um pull request com falhas, exija a verificação **Checks** nas regras de proteção da branch `main`, no GitHub.

## Direitos autorais

Copyright © 2026 Diego Dallaqua. Todos os direitos reservados.

Este repositório é público somente para fins de portfólio. **O código não é open source** e continua sendo propriedade intelectual do autor. Ele não pode ser usado, copiado, modificado, distribuído ou vendido, no todo ou em parte, sem autorização prévia e por escrito.

As únicas permissões são as previstas nos [Termos de Serviço do GitHub](https://docs.github.com/pt/site-policy/github-terms/github-terms-of-service) para repositórios públicos: ver o código e criar um fork dentro da plataforma. As bibliotecas de terceiros mantêm as próprias licenças.

# API do Contracapa

API REST do **Contracapa**, um clube do livro à prova de spoiler: cada leitor registra em que página está e só recebe os comentários feitos até o ponto do livro que já alcançou.

O front end fica no repositório `contracapa`.

## Tecnologias

Node.js 24 (LTS), TypeScript em modo strict, Express 5, PostgreSQL, Prisma 7, Zod, bcrypt e JWT. Testes com Vitest e Supertest. Documentação com OpenAPI/Swagger.

## Como rodar

Requisitos: Node.js 24 ou mais recente e um servidor PostgreSQL (desenvolvido com a versão 19).

1. Crie os bancos de desenvolvimento e de testes:

   ```sql
   CREATE DATABASE contracapa;
   CREATE DATABASE contracapa_test;
   ```

2. Copie `.env.example` para `.env` e preencha a senha do banco e o `JWT_SECRET`. Para criar um administrador, preencha também as variáveis `ADMIN_*`.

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
│   ├── books/            catálogo local e cliente da Open Library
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
- As rotas de autenticação aceitam 30 requisições por endereço a cada 15 minutos.
- A conta de demonstração é compartilhada: só permite ler e atualizar o progresso, que volta ao início a cada acesso.
- Os logs não registram corpo, cookies nem texto de busca.

## Integração contínua

O workflow [`ci.yml`](.github/workflows/ci.yml) roda a cada pull request e a cada push na `main`: ESLint, Prettier, tipos, testes unitários, migrações, testes de integração e build. Para impedir a incorporação de um pull request com falhas, exija a verificação **Checks** nas regras de proteção da branch `main`, no GitHub.

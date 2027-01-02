<div align="center">

# API do Contracapa

### A regra que impede o spoiler mora aqui.

API REST do **Contracapa**, um clube do livro em que cada leitor<br />só recebe os comentários feitos até o ponto do livro que já alcançou.

[![CI](https://github.com/diegodallaqua/api-contracapa/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/diegodallaqua/api-contracapa/actions/workflows/ci.yml)
![Node.js 24](https://img.shields.io/badge/Node.js-24-2F5D46?logo=nodedotjs&logoColor=white)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-2F5D46?logo=typescript&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-5-2F5D46?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_7-2F5D46?logo=postgresql&logoColor=white)
![OpenAPI](https://img.shields.io/badge/docs-OpenAPI-C4622D?logo=openapiinitiative&logoColor=white)

**[Acessar o site](https://clubecontracapa.vercel.app)** · **[Documentação interativa](https://api-contracapa.onrender.com/docs/)** · **[Repositório do front end](https://github.com/diegodallaqua/contracapa)**

</div>

> [!TIP]
> A API usa um plano gratuito, por isso o primeiro acesso pode demorar cerca de um minuto.

**Este projeto não é open source.** O repositório é público somente para fins de portfólio. Veja [Direitos autorais](#direitos-autorais).

## Destaques

- **Spoiler filtrado no servidor.** O navegador nunca recebe texto, autor ou página de um comentário bloqueado, apenas a quantidade.
- **Discussão em tempo real.** Quem está com o livro aberto é avisado a cada mudança, e o aviso não revela nada sobre o comentário.
- **Resenha sem spoiler para cada livro.** Uma LLM contextualiza a obra, analisa o estilo e os temas e dá uma opinião. Uma segunda leitura reprova o texto que entrega a história.
- **Edições diferentes, mesma conversa.** Leitores e comentários são comparados pela posição no livro, não pelo número da página.
- **Segurança em camadas.** Sessão em cookie `HttpOnly`, proteção contra CSRF, limite de requisições e permissões por papel.
- **Documentação que não envelhece.** O documento OpenAPI é gerado dos mesmos schemas do Zod que validam as requisições.
- **Mais de 200 testes.** As regras de negócio são testadas isoladamente, e as rotas, em um PostgreSQL real.
- **Falhas externas previstas.** Se a Open Library estiver fora do ar, o livro ainda pode ser cadastrado manualmente.

## Como o spoiler é evitado

```mermaid
flowchart LR
    A[Leitor abre a discussão] --> B[API lê o progresso salvo no banco]
    B --> C{Comentário é do leitor<br/>ou está até a posição dele?}
    C -- Sim --> D[Envia o comentário]
    C -- Não --> E[Soma 1 aos bloqueados]
```

A posição é `(página - 1) / total de páginas da edição`. Por exemplo, um comentário na página 142 de uma edição de 256 fica em 55% do livro. Quem lê uma edição de 300 páginas o vê a partir da página 167.

O progresso usado é sempre o que está salvo no banco, nunca um valor enviado pelo navegador. Comentários denunciados deixam de aparecer para quem denunciou. A regra fica em [`spoiler-rule.ts`](src/modules/comments/spoiler-rule.ts).

### Comentários em tempo real

```mermaid
sequenceDiagram
    participant P as Pedro, na página 226
    participant A as API
    participant J as Júlia, na página 142
    J->>A: Abre o livro e fica ouvindo
    P->>A: Publica um comentário
    A-->>J: A discussão mudou
    J->>A: Quais são os comentários?
    A->>J: Os liberados e a quantidade de bloqueados
```

A rota `GET /api/readings/{id}/comments/events` mantém a conexão aberta com Server-Sent Events. O aviso não traz texto, autor nem página: o navegador lista os comentários de novo, e eles passam pela mesma regra de spoiler. Um sinal a cada 30 segundos impede que a conexão seja encerrada por falta de uso e permite ao site notar quando ela cai.

As conexões ficam na memória do processo, em [`discussion-channel.ts`](src/modules/comments/discussion-channel.ts), o que basta para uma única instância. Com mais de uma, o aviso precisaria passar pelo PostgreSQL, com `LISTEN` e `NOTIFY`.

## Como a resenha é escrita

```mermaid
flowchart LR
    A[Livro entra<br/>no catálogo] --> B[Fila no banco]
    B --> C[LLM escreve<br/>a resenha]
    C --> D{A revisão<br/>aprovou?}
    D -- Sim --> E[Aparece junto<br/>dos comentários]
    D -- Não --> F{Foi a terceira<br/>tentativa?}
    F -- Não --> B
    F -- Sim --> G[O livro fica<br/>sem resenha]
```

Cada livro tem uma única resenha, de 2.000 a 4.000 caracteres, compartilhada por todos os leitores. Ela situa a obra, analisa o estilo e os temas e termina com uma opinião fundamentada. O texto é escrito fora da requisição, um livro por vez, e quem cadastra o livro não espera. Como a fila fica no banco, o que estava pendente quando a API parou continua quando ela volta.

Escrever e revisar são duas chamadas separadas. Na primeira, a LLM só pode contar o ponto de partida da história, mesmo para justificar o que elogia ou critica. Na segunda, ela lê o texto pronto e responde se ele pode ser publicado. Um livro que ela não conhece fica sem resenha, em vez de receber uma inventada.

Uma falha do serviço, como o fim da cota gratuita do dia, não conta como tentativa: a API espera e tenta de novo, com intervalos que vão de 1 minuto a 1 hora.

Nenhuma revisão automática é infalível. Por isso o site identifica o texto como escrito por IA, e a administração pode ocultá-lo ou pedir outro. As instruções dadas à LLM ficam em [`review-prompt.ts`](src/modules/reviews/review-prompt.ts).

## Tecnologias

| Área      | Ferramentas                                            |
| --------- | ------------------------------------------------------ |
| Servidor  | Node.js 24 (LTS), Express 5, TypeScript em modo strict |
| Dados     | PostgreSQL, Prisma 7, Cloudflare R2 para as capas      |
| Resenhas  | Cloudflare Workers AI                                  |
| Segurança | JWT, bcrypt, Zod                                       |
| Testes    | Vitest, Supertest                                      |
| Qualidade | ESLint, Prettier, GitHub Actions a cada pull request   |
| Deploy    | Render, com migrações aplicadas no build               |

## Arquitetura

Monólito modular organizado por domínio. Cada módulo tem as mesmas camadas, e cada camada só conhece a seguinte:

```mermaid
flowchart LR
    R[routes<br/>endpoints e permissões] --> C[controller<br/>HTTP e validação]
    C --> S[service<br/>regras de negócio]
    S --> P[repository<br/>acesso ao banco]
    P --> D[(PostgreSQL)]
```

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
│   ├── comments/         comentários, regra de spoiler e tempo real
│   ├── reports/          denúncias
│   └── reviews/          resenhas escritas pela LLM
└── shared/               erros, validação, logs e banco
```

### Modelo de dados

```mermaid
erDiagram
    user_type ||--o{ users : classifica
    users ||--o{ reading : tem
    book ||--o{ reading : aparece_em
    book ||--o| book_review : tem
    reading ||--o{ comment : recebe
    comment ||--o{ report : recebe
    users ||--o{ report : faz
```

A leitura (`reading`) liga o usuário ao livro e guarda o total de páginas da edição dele e a página atual. É o que permite comparar edições diferentes.

## Segurança

- A sessão é um JWT com expiração em cookie `HttpOnly`, `Secure` e `SameSite`. O `Secure` só é dispensado com `NODE_ENV=development` ou `test`.
- Toda escrita autenticada exige o cabeçalho `X-CSRF-Token`, com o valor devolvido ao abrir a sessão, e a origem da requisição é conferida.
- Excluir a conta ou trocar a senha encerra todas as sessões do usuário.
- As rotas de autenticação aceitam 30 requisições por endereço a cada 15 minutos. O envio de capas e o cadastro de livros têm limites iguais, contados à parte.
- Das imagens enviadas, só é publicada a versão regravada pela API, sem metadados como o local da foto. Leitores não podem usar como capa um endereço de outro site.
- A conta de demonstração é compartilhada: só permite ler e atualizar o progresso, que volta ao início a cada acesso. Ela mostra apenas os comentários de contas fictícias, nunca os de leitores reais, e o tipo dela não pode ser alterado.
- A LLM só recebe título, autor e sinopse do livro, nunca dados de leitores ou comentários. O que os leitores digitam chega a ela separado das instruções.
- Os logs não registram corpo, cookies nem texto de busca.

## Como rodar

Requisitos: Node.js 24 ou mais recente e um servidor PostgreSQL (desenvolvido com a versão 19).

1. Crie os bancos de desenvolvimento e de testes:

   ```sql
   CREATE DATABASE contracapa;
   CREATE DATABASE contracapa_test;
   ```

2. Copie `.env.example` para `.env` e preencha a senha do banco e o `JWT_SECRET`. Para criar um administrador, preencha também as variáveis `ADMIN_*`. As variáveis `R2_*`, que ativam o envio de capas, e `LLM_*`, que ativam as resenhas, podem ficar para depois.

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

<details>
<summary><strong>Capas no Cloudflare R2</strong></summary>

<br />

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

</details>

<details>
<summary><strong>Resenhas no Cloudflare Workers AI</strong></summary>

<br />

O [Workers AI](https://developers.cloudflare.com/workers-ai/) oferece [10.000 neurons gratuitos por dia](https://developers.cloudflare.com/workers-ai/platform/pricing/), o que dá para dezenas de livros. No plano Workers Free, as requisições acima desse limite falham sem gerar cobrança, e os livros esperam o dia seguinte na fila. No Workers Paid, o excedente é cobrado.

Para ativar as resenhas:

1. No painel da Cloudflare, abra **Workers AI** e escolha **Use REST API**.
2. Em **Create a Workers AI API Token**, confira as permissões já preenchidas, crie o token e copie o valor.
3. Na mesma página, copie o **Account ID**.
4. Preencha as variáveis no `.env` e reinicie a API.

| Variável       | O que é                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `LLM_BASE_URL` | `https://api.cloudflare.com/client/v4/accounts/ID_DA_CONTA/ai/v1`, com o Account ID                                         |
| `LLM_API_KEY`  | Token criado no passo 2                                                                                                     |
| `LLM_MODEL`    | Nome de um modelo do [catálogo](https://developers.cloudflare.com/workers-ai/models/), como `@cf/google/gemma-4-26b-a4b-it` |

Com as três em branco, a API funciona normalmente, e os livros esperam na fila. Com apenas algumas preenchidas, ela não inicia e informa quais faltam.

O cliente fala o protocolo da OpenAI, aceito também por outros serviços. Para trocar de modelo ou de provedor, basta mudar as variáveis. O banco guarda em `llm_model` qual modelo escreveu cada resenha, o que permite refazer só as de um deles antes de reiniciar a API:

```sql
UPDATE book_review SET status = 'pending', text = NULL, attempts = 0 WHERE llm_model = 'nome-do-modelo';
```

</details>

<details>
<summary><strong>Scripts</strong></summary>

<br />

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

</details>

## Integração contínua

O workflow [`ci.yml`](.github/workflows/ci.yml) roda a cada pull request e a cada push na `main`: ESLint, Prettier, tipos, testes unitários, migrações, testes de integração e build. Para impedir a incorporação de um pull request com falhas, exija a verificação **Checks** nas regras de proteção da branch `main`, no GitHub.

## Direitos autorais

> [!IMPORTANT]
> **Este projeto não é open source.** O repositório é público somente para fins de portfólio, e o código é propriedade intelectual do autor.

Copyright © 2026 Diego Dallaqua. Todos os direitos reservados.

O código não pode ser usado, copiado, modificado, distribuído ou vendido, no todo ou em parte, sem autorização prévia e por escrito.

As únicas permissões são as previstas nos [Termos de Serviço do GitHub](https://docs.github.com/pt/site-policy/github-terms/github-terms-of-service) para repositórios públicos: ver o código e criar um fork dentro da plataforma. As bibliotecas de terceiros mantêm as próprias licenças.

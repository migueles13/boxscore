# Handoff: como continuar o Boxscore numa sessão nova

Atualizado em 2026-12-22, no fim da fase 16. Ler isto, depois o [CLAUDE.md](CLAUDE.md) (regras), e só quando for preciso o [docs/SOURCES.md](docs/SOURCES.md) (fontes) e o [docs/DECISIONS.md](docs/DECISIONS.md) (decisões).

## Estado
- **Site publicado:** `https://migueles13.github.io/boxscore/` (repositório público `migueles13/boxscore`, ramo `main`). A GitHub Action (`.github/workflows/pages.yml`) corre de 30 em 30 min: build, `news.json`, `register.json`, publica no Pages.
- **Worker** `boxscore-proxy` na conta Cloudflare do dono (fontes sem CORS). Publicar com `npm run worker:deploy` (wrangler fixado em 4.176.0; a sessão Cloudflare do dono está guardada neste PC).
- **Todas as fases do plano estão feitas** (1–16; a 11 foi retirada). Última fase: a 16, robustez e velocidade.
- **Por fazer pelo dono:** mudar o subdomínio `workers.dev` na Cloudflare e atualizar a variável `PROXY_URL` do repositório.
- **Nada em curso.** O próximo trabalho vem de um pedido do dono ou da lista "Fica para depois" do plano (secção 10): modo "Bar de desporto", calendário internacional, Gamecast (probabilidade de vitória e zona de strike), fonte para a CPBL e uma melhor para a KBO, chave DeepL para JA/KO, mapa no About the league, extras do Modo Torneio.

## Antes de mexer em código
1. `git status` deve estar limpo no `main` (o histórico antigo e os ramos `main-history`, `desktop` e a tag `v1.0-desktop` existem só neste PC: **nunca os enviar**).
2. `npm test` (221 testes, Vitest, sem rede, ~2 s) e `npm run typecheck` devem passar.
3. Para ver o site: `preview_start` com `worker` e depois `web` (`.claude/launch.json`), e abrir `http://localhost:5173/`.

## Testes e2e: o que já se sabe
- `npm run test:e2e` faz o build e corre 21 testes contra fontes reais (~12 min): correr em segundo plano. Em 3 partes ao mesmo tempo, com os mesmos servidores, demora ~4 min; alguns (`phase5`, `awards`, `phase14`…) podem falhar por espera com a carga: repetir só esses. Parar os servidores de pré-visualização antes.
- **`phase10` (NBL e Colômbia) falha quando a Colômbia não tem jogos nesse dia** (o teste espera um jogo de hoje). Não é um erro do site.
- `phase2` falha às vezes com as fontes ao vivo e passa ao correr de novo (`npx playwright test phase2`).
- `phase14` corre a 375×812 com toque e verifica que nada passa da largura do ecrã.

## Coisas a ter presentes
- **Cores das ligas** (`LeagueDef.brand` em `shared/leagues.ts`): LIDOM, LVBP, Chéquia, Espanha e Alemanha vêm dos sites oficiais; as outras foram tiradas do logótipo ou da bandeira. Se o dono disser que alguma não está certa, mudar ali.
- **Fotos dos jogadores da MLB:** a MLB serve uma imagem genérica aos ativos (disputa do CBA). Há uma memória para lembrar o dono de verificar se voltaram; só mudar quando ele pedir.
- **Repositório público** por decisão do dono (2026-12-21); ver o fim de `docs/DECISIONS.md`.
- O dono escreve em português, muitas vezes por voz: perceber a intenção, perguntar só o que não estiver decidido, e no fim dizer o que foi feito, o que foi verificado e o que falhou.

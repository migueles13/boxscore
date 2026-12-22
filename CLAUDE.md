# Boxscore (ex-Diamond): regras do projeto

Agregador pessoal de beisebol mundial, **site estático no GitHub Pages** (desde 2026-12-21; a app de PC Electron ficou no ramo `desktop`), uso pessoal e não comercial. Publicado em `https://migueles13.github.io/boxscore/`.

**Onde está o quê:**
- [BASEBALL_APP_PLAN.md](BASEBALL_APP_PLAN.md): a especificação completa e as fases (secção 10, com a lista "Fica para depois"). Se houver conflito, manda o plano.
- [docs/SOURCES.md](docs/SOURCES.md): factos verificados de cada fonte de dados (URLs, formatos, armadilhas). **Ler antes de mexer num adaptador, numa fonte ou no Worker.**
- [docs/DECISIONS.md](docs/DECISIONS.md): todas as decisões do dono durante a construção, por data. **Ler antes de mudar uma funcionalidade que já existe.**
- [HANDOFF.md](HANDOFF.md): o estado atual e como continuar (ler no início de uma sessão nova).
- Este ficheiro: só as regras que valem sempre.

## Estado atual (2026-12-21)
- **Fases 1–16 feitas** (a 11, notificações, foi retirada). Não há fase em curso: o próximo trabalho sai da lista "Fica para depois" do plano ou de um pedido do dono.
- `main` limpo e publicado; a Action corre de 30 em 30 min e publica o site.

## Como trabalhar
- Construir **por fases** (plano, secção 10). Uma fase só está feita quando: funciona com **dados reais**, os testes passam e foi **verificada no site aberto** (screenshot via Playwright num browser, `npm run test:e2e`).
- **Confirmar cada fonte de dados** (pedido real + fixture gravada) antes de depender dela.
- Perguntar ao dono **só** o que não estiver decidido no plano nem em [docs/DECISIONS.md](docs/DECISIONS.md).
- **Falar com o dono em português**; o texto da app é todo em inglês.
- Decisão nova do dono → registar em [docs/DECISIONS.md](docs/DECISIONS.md) (com a data). Facto novo de uma fonte → [docs/SOURCES.md](docs/SOURCES.md). Mudança de regra geral → aqui.
- **Commits:** só quando o dono pede (ou no fim de uma fase pedida), só os ficheiros mudados, com o email privado do GitHub (já configurado no `git config` local). Nunca enviar os ramos `main-history`, `desktop` nem a tag `v1.0-desktop` (ver "Privacidade do git").
- **Verificar no browser:** `.claude/launch.json` tem os servidores `worker` (8787) e `web` (5173). Parar os dois antes de `npm run test:e2e` (o e2e arranca o seu Worker na 8787 e o `vite preview` na 4173). Um e2e só, sem refazer o build: `npx playwright test <nome>`.

## Regras de produto
- **Toda a app em inglês** (UI, menus, notificações, erros, notícias, páginas "About the league"). Nenhum texto em português na UI. Strings em [src/i18n/en.json](src/i18n/en.json).
- **Ordem das ligas** (redecidida em 2026-12-18): MLB, NPB, LIDOM, LVBP, LBPRC, LMP, Cuba, ABL, Países Baixos, Chéquia, Reino Unido (NBL), Alemanha, Colômbia, Espanha e, no fim como "Soon", KBO e Taiwan. O **WBC passa à frente de tudo** quando decorre. **World Series / Japan Series são exclusivas** (Modo Torneio, fase 12). A Série do Caribe foi retirada (2026-12-14). **KBO e Taiwan (CPBL)** ficam no fim da lista como "Soon" (`available: false`, 2026-12-18): a KBO tem adaptador mas a fonte é pobre (sem boxscore, estatísticas só da época atual); Taiwan não tem fonte. A KBO Futures foi retirada da app.
- **Sem equipas favoritas, contas nem notificações** (decisão do dono, 2026-12-21): o site é igual para toda a gente.
- Horas sempre no fuso **Europe/Lisbon**, 24 h, datas em inglês (`Thu, Dec 10`); hora local do jogo em tooltip.
- **Notícias:** só título + resumo curto + imagem + link para a fonte. Nunca o artigo inteiro. ES/JA/KO traduzidas para inglês com selo da língua original.
- **Só fontes grátis.** Nada de APIs pagas (deixar os adaptadores preparados para isso).
- **Nunca fazer scraping do Baseball-Reference** nem usar bibliotecas que o façam: só link.
- Scrapers (NPB, KBO, notícias): respeitar robots.txt, limitar frequência, cache.

## Regras técnicas
- Stack: **Vite 8 + React 19 + TypeScript + Tailwind 4**, React Router (hash), TanStack Query, Framer Motion, Vitest, Playwright; **Cloudflare Worker** (`worker/`, wrangler 4); **GitHub Actions + GitHub Pages**. Sem Electron, sem SQLite, sem servidor.
- **O código dos dados (`core/`) corre no browser do visitante.** A UI chama-o por [src/lib/api.ts](src/lib/api.ts) → [core/api/handlers.ts](core/api/handlers.ts), com o contrato tipado de [shared/ipc.ts](shared/ipc.ts) (canais fora da lista são recusados; entradas validadas). A ligação ao browser está em [src/data/runtime.ts](src/data/runtime.ts).
- **Pedidos HTTP:** fontes com CORS diretamente do browser (lista `DIRECT_HOSTS` em `src/data/runtime.ts`); as outras pelo Worker (`routedUrl` em [core/lib/http.ts](core/lib/http.ts); o Worker só aceita os hosts da sua lista e só pedidos com `Origin` do site). User-Agent identificável sem dados pessoais (`Boxscore/x.y (personal baseball site)`) no Worker e na Action; o browser usa o seu.
- **Cache:** memória + IndexedDB no browser (`TtlCache` com `src/data/cacheStore.ts`), mesmas durações de antes (ao vivo 8–12 s, calendário 60 s, classificações 10 min, épocas horas); Worker guarda cada resposta na cache da Cloudflare pelo `edgeTtl` (30 s por defeito). Logótipos e fotos em Cache Storage (`src/data/images.ts`).
- Arquitetura por **adaptadores** (`LeagueProvider` em [core/providers/types.ts](core/providers/types.ts)). A UI degrada segundo as `capabilities` de cada liga.
- IDs normalizados com prefixo da fonte: `ms-851496` (jogo MLB Stats), `ms-133` (equipa), `ms-660271` (jogador), `npb-…`, `cuba-…`, `cze-…`.
- Tipos de domínio em [shared/](shared/). Mapeamento API → domínio em funções puras testadas com fixtures. `core/` não usa APIs só de Node, exceto `core/news/{normalize,translate,offline,service}.ts`, que só a Action corre (excluídos do `tsconfig.web.json`).
- **Dados gerados pela Action** ([.github/workflows/pages.yml](.github/workflows/pages.yml), de 30 em 30 min): `public/data/news.json` e `public/data/register.json` por [scripts/build-data.ts](scripts/build-data.ts); estado entre corridas em `.data-state/` (cache da Action).
- Visual: **"Night broadcast" (HUD de transmissão / telemetria)** (plano, secção 5, redecidido em 2026-12-11). Tokens em [src/theme/tokens.css](src/theme/tokens.css), superfícies em [src/theme/fx.css](src/theme/fx.css) (`.hud` = painel de cantos cortados, fica em `@layer components` para os utilitários do Tailwind ganharem). Um só acento (volt) no site, trocado pela cor da liga nas páginas de liga e de equipa (fase 15); cores das equipas via `teams:colors`. Modo escuro por defeito + modo claro. Desktop-first, adaptado a telemóvel e tablet (fase 14: classes `max-md:`/`max-lg:` do Tailwind, o desktop não muda). Contraste AA; bases ocupadas nunca indicadas só por cor.
- Segredos nunca no código (repositório público): `DEEPL_API_KEY` é um Secret do repositório; `PROXY_URL` e `SITE_URL` são variáveis do repositório. `.env*` nunca entra no git.

## Regras de código (fases 14–15)
- **Telemóvel:** o desktop não muda; adaptar só com `max-lg:` (gaveta da barra lateral abaixo de 1024 px) e `max-md:` (abaixo de 768 px). Nada passa da largura do ecrã fora de um contentor com scroll próprio (o e2e `phase14` verifica a 375 px).
- **Animações:** importar `m` do `framer-motion` (nunca `motion.`): o site usa `LazyMotion` e as funcionalidades chegam depois do 1.º ecrã.
- **Páginas novas:** no router com `lazy` (só a Home vem no ficheiro principal).
- **Cores de liga/equipa como texto:** sempre por `AccentText` / `useReadableColour` (contraste AA nos dois temas). As páginas de liga e de equipa vêm dentro de `LeagueBrand` (acento do site = cor da liga; `LeagueDef.brand` para a faixa).
- **Sem números de secção** ("00", "01 —"): os títulos bastam (pedido do dono, "isto é muito AI").
- **Efeitos:** brilhos com gradiente radial, sem `filter: blur` grande nem `mix-blend-mode` por cima do conteúdo.
- **Texto:** mínimo 11 px (exceto a carta de beisebol e os expoentes "+1"). Título do separador com `usePageTitle` em cada página.
- **Nada que mude a cada build dentro do JS** (hora, commit): vai para o `<meta name="boxscore-build">`, senão os ficheiros mudam de nome a cada publicação.
- **Estado desconhecido não é "Off-season":** enquanto os dados não chegam, dizer que não se sabe ou mostrar que está a carregar.
- **Dados no browser:** a cache (IndexedDB) lê-se por chave quando é precisa; nada de ler ou gravar tudo no arranque.

## Comandos
| Comando | O quê |
|---|---|
| `npm run dev` | Site em desenvolvimento (Vite, porta 5173; precisa do Worker local para as fontes sem CORS) |
| `npm run worker:dev` | Worker local (porta 8787; `.env.development.local` tem `VITE_PROXY_URL=http://localhost:8787/`) |
| `npm run build` / `npm run preview` | Build de produção (`dist/`) / servir o build (porta 4173) |
| `npm test` | Testes unitários (Vitest, fixtures, sem rede) |
| `npm run test:e2e` | Build (`--mode e2e`) + Playwright em Chromium contra `vite preview` + Worker local; screenshots em `tests/e2e/screenshots/` |
| `npm run typecheck` | TypeScript (core/testes, site, e2e) |
| `npm run data:news` / `npm run data:register` | Gera `public/data/news.json` / `register.json` (o que a Action faz) |
| `npm run worker:deploy` | Publica o Worker na Cloudflare (wrangler com a sessão do dono) |
| `npm run fixtures:record` | Volta a gravar as fixtures (`node scripts/record-fixtures.ts sources|npb|history|news|players|reference|awards`) |

## Particularidades do ambiente (este PC)
- **npm 11 bloqueia scripts de instalação** (`allowScripts`): o onnxruntime-node (tradução offline, só na Action) avisa e não faz falta para o site.
- O wrangler corre por `npx wrangler@4.176.0` (não está nas dependências; fixado porque o `workerd.exe` da 4.176.1 é recusado pelo Windows com "spawn UNKNOWN", 2026-12-21); a sessão do dono na Cloudflare está guardada pelo wrangler neste PC.
- Os testes unitários correm em Node puro, sem rede.

## Versão web: Boxscore (decidida com o dono em 2026-12-20/21; manda sobre o que docs/DECISIONS.md disser da app de PC)
- **Ponto de restauro:** tag `v1.0-desktop` e ramo `desktop` = a app de PC como o dono a quer. Não mexer nesse ramo. O `main` passa a ser **só web**; a app de PC fica parada por agora.
- **Nome novo: Boxscore** (escrito assim na UI). Repositório GitHub **público** `boxscore` (o Pages grátis só serve repositórios públicos), link `https://<utilizador>.github.io/boxscore/`. Sem servidor, sem domínio, sem alojamento pago: **tudo grátis**.
- **Site de consulta igual para toda a gente:** ligas, jogos ao vivo (o mais importante), jogos antigos, estatísticas, história. **Sem login, sem contas, sem preferências por pessoa, sem favoritos, sem notificações, sem onboarding.** Só o tema claro/escuro, guardado no browser. Desktop-first, também adaptado a telemóvel (fase 14).
- **Dados no browser:** o código dos dados (providers, cache, jogadores) corre no browser. Fontes com CORS (verificado em 2026-12-21: `statsapi.mlb.com`, `www.mlbstatic.com`, `img.mlbstatic.com`, `a.espncdn.com`, Wikidata e Commons com `origin=*`, `raw.githubusercontent.com`, `p.npb.jp`) são pedidas diretamente. As outras (npb.jp, beisbolencuba.com, plataforma WBSC, BSM, feeds RSS) **não têm CORS** e passam por um **Cloudflare Worker grátis** (`worker/`, decisão do dono: todas as fontes sem CORS, não só a NPB): lista fechada de hosts, User-Agent identificável, cache na Cloudflare pelo TTL de cada pedido. Plano grátis: 100 mil pedidos/dia, 10 ms de CPU por pedido; a cache funciona no `workers.dev`.
- **GitHub Action** (de 30 em 30 min): build do site + `news.json` (pipeline de notícias atual em Node, com tradução DeepL por Secret e espanhol offline) + `register.json` (registo Chadwick, só pessoas com id NPB) → GitHub Pages. As Actions com horário param após 60 dias sem commits: a Action mantém o repositório ativo.
- O browser não deixa escolher o User-Agent: os pedidos diretos do browser vão com o UA do browser; os do Worker e da Action com `Boxscore/x.y (personal baseball site)`.
- **Publicado em 2026-12-21:** site `https://migueles13.github.io/boxscore/` (repositório público `migueles13/boxscore`, Pages pela Action); Worker `boxscore-proxy` na conta Cloudflare do dono (`ALLOWED_ORIGINS` em `worker/wrangler.toml`); variáveis do repositório `PROXY_URL` (URL do Worker) e `SITE_URL`. Sem `DEEPL_API_KEY` por agora (espanhol offline; japonês/coreano ficam de fora).
- **Privacidade do git** (decisão do dono): o repositório público só tem commits com o endereço privado do GitHub (`git config user.email` local = `…+migueles13@users.noreply.github.com`). O histórico anterior, com o email pessoal, fica só neste PC (ramo local `main-history`, mais `desktop` e `v1.0-desktop`): **nunca enviar esses ramos/tag para o GitHub.**

## Estrutura
```
core/          código dos dados (corre no browser; news/ também na Action): api/, providers/, players/, lib/, services/, news/
shared/        tipos de domínio, contrato da API, registo de ligas, utilitários de tempo
src/           site React: routes/, components/, theme/, i18n/, data/ (ligação do core ao browser), lib/
worker/        Cloudflare Worker (acesso às fontes sem CORS)
public/        ficheiros servidos tal como estão (favicon, robots.txt, data/ gerado pela Action)
scripts/       build-data.ts (notícias, registo), gravação de fixtures, ícones
tests/         unit/ (Vitest), e2e/ (Playwright), fixtures/ (respostas reais gravadas)
docs/          SOURCES.md (factos das fontes), DECISIONS.md (decisões do dono)
.github/       workflows: pages.yml (build + dados + Pages), keepalive.yml
```

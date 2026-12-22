# ⚾ Projeto "Diamond" — Agregador pessoal de beisebol mundial

> **Para o Claude Code:** este documento é a especificação completa. Constrói a aplicação por fases (secção 10), confirma cada fonte de dados antes de depender dela e pergunta-me só quando uma decisão não estiver aqui.
>
> **Versão:** 1.3 (Modo Torneio também nas finais; app toda em inglês)
> **Dono:** fã de beisebol em Lisboa (fuso Europe/Lisbon). Uso pessoal, não comercial. App de desktop local, sem servidor e sem custos.

---

## 1. Visão

Uma "mega app" de beisebol que junta numa só experiência **notícias, resultados, jogos ao vivo (com corredores nas bases, contagem e outs em tempo real), classificações, notificações e páginas explicativas** de todas as ligas principais do mundo.

O visual é parte do produto: quem abrir a app e for fã de beisebol tem de pensar *"uau"*. Tem de parecer um estádio e não um dashboard genérico.

**Prioridade das ligas** (decide a ordem de construção, o destaque na UI e o ranking das notícias):
| Prioridade | Liga | Época (aprox.) |
|---|---|---|
| 1️⃣ ⭐⭐⭐ | **MLB** (EUA) | mar–out (+ playoffs até nov) |
| 2️⃣ ⭐⭐⭐ | **NPB** (Japão), segunda liga mais importante da app | mar–out (+ Climax Series / Japan Series) |
| 3️⃣ ⭐⭐ | **LIDOM** (Rep. Dominicana) · **LVBP** (Venezuela) · **KBO** (Coreia do Sul), no mesmo grupo | LIDOM/LVBP out–jan · KBO mar–out |
| 🏆 ⭐⭐⭐ | **World Baseball Classic**: **quando decorre, passa à frente de tudo** (incluindo a MLB). Fora do torneio fica discreta (contagem decrescente) | março, de 3 ou 4 em 4 anos (última edição em mar 2026; a próxima é esperada em **mar 2030**, com qualificações antes) |
| 4️⃣ ⭐ | LBPRC (Porto Rico), LMP (México Pacífico), ABL (Austrália) ~~Série do Caribe~~ (retirada a pedido do dono, 2026-12-14) ~~Arizona Fall League~~ (retirada a pedido do dono, 2026-12-11) | variável |
| 4️⃣ ⭐ | **Cuba** (Serie Nacional, acrescentada a pedido do dono, 2026-12-13; fonte beisbolencuba.com) | out–fev (2022–2024: num só ano) |
| 4️⃣ ⭐ | **Europa** (acrescentadas a pedido do dono, 2026-12-11): Hoofdklasse (Países Baixos), Extraliga (Chéquia), División de Honor (Espanha), DBL (Alemanha); **NBL (Reino Unido)** acrescentada em 2026-12-14. Portugal não tem fonte pública de dados | abr–set |
| 4️⃣ ⭐ | **Colômbia** (Liga Profesional de Béisbol Colombiano, acrescentada a pedido do dono, 2026-12-14; plataforma WBSC col.wbsc.org) | nov–jan |
| ⏳ | **Taiwan** (CPBL): pedida em 2026-12-14, **na lista como "Soon"** (fim da lista; tentar outra vez): o site da CPBL só serve a página inicial (as outras dão 404, os dados vêm de pedidos internos que não são para uso de terceiros) e os agregadores (rebas.tw, mykbostats) bloqueiam pedidos automáticos | — |

Ordem na barra lateral (redecidida em 2026-12-18): MLB, NPB, LIDOM, LVBP, LBPRC, LMP, Cuba, ABL, Países Baixos, Chéquia, Reino Unido, Alemanha, Colômbia, Espanha e, no fim como "Soon", KBO (adaptador feito mas fonte pobre, decisão de 2026-12-18) e Taiwan (sem fonte). A KBO Futures foi retirada. O WBC passa à frente de tudo quando decorre.

A NPB tem de ter uma experiência quase tão completa como a MLB: resultados, linescore, classificações (Central/Pacific), líderes, páginas de jogadores com histórico e notícias traduzidas do japonês.

---

## 2. Fontes de dados

### 2.1 MLB Stats API (fonte principal, gratuita, sem chave)
Base: `https://statsapi.mlb.com/api/`

**Já verificado (10 dez 2026):** o endpoint `v1/league?sportId=17` devolve as ligas de inverno **em época**:
| leagueId | Liga | sportId |
|---|---|---|
| 103 / 104 | AL / NL (MLB) | 1 |
| 131 | LIDOM | 17 |
| 135 | LVBP | 17 |
| 133 | LBPRC (Porto Rico) | 17 |
| 132 | LMP (México) | 17 |
| 595 | ABL (Austrália) | 17 |
| ~~162~~ | ~~Série do Caribe~~ (retirada em 2026-12-14) | 17 |
| 119 | Arizona Fall League | 17 |

`v1/schedule?sportId=17&date=2026-12-10` devolveu 11 jogos (LVBP, LMP, LBPRC, ABL) com `gamePk`, estado e recordes.

**Endpoints a usar:**
- Calendário/resultados: `v1/schedule?sportId={1|17}&date=YYYY-MM-DD&hydrate=linescore,team,probablePitcher,decisions`
  - filtrar por liga com `leagueId=131,135,...`
- Jogo ao vivo (completo): `v1.1/game/{gamePk}/feed/live`
  - atualizações incrementais: `v1.1/game/{gamePk}/feed/live/diffPatch?startTimecode=...`
  - timestamps: `v1.1/game/{gamePk}/feed/live/timestamps`
- Linescore leve: `v1/game/{gamePk}/linescore` → `currentInning`, `inningHalf`, `balls`, `strikes`, `outs`, `offense`, `defense`
  - ⚠️ **Corredores nas bases:** `offense.first`, `offense.second`, `offense.third` **só aparecem quando a base está ocupada**. Uma base sem corredor não tem chave. Confirma com um jogo ao vivo da LVBP/LIDOM.
- Boxscore: `v1/game/{gamePk}/boxscore`
- Play-by-play: `v1/game/{gamePk}/playByPlay` (inclui `pitchData.coordinates` para a zona de strike, mais completo na MLB)
- Classificações: `v1/standings?leagueId=103,104&season=YYYY` (testar se funciona também com leagueId de inverno; se não, calcular a partir dos resultados)
- Equipas: `v1/teams?sportId=17&season=YYYY`; plantéis `v1/teams/{id}/roster`
- Jogadores: `v1/people/{id}?hydrate=stats(group=[hitting,pitching],type=season)`
- Líderes: `v1/stats/leaders?leaderCategories=homeRuns,battingAverage,...&leagueId=...`
- Transações: `v1/transactions?startDate=&endDate=`
- Logótipos: `https://www.mlbstatic.com/team-logos/{teamId}.svg` (verificar a cobertura das equipas de inverno, com fallback para um monograma gerado)

**Regras:** fazer cache no servidor (o feed ao vivo fica em cache 5–10 s, o calendário 60 s, as classificações 10 min) e nunca martelar a API a partir do cliente. User-Agent identificável.

### 2.2 NPB (Japão)
Não há API pública. Opções, por ordem:
1. **Scraping de npb.jp** (oficial): `npb.jp/bis/eng/` (inglês) para calendário, resultados, classificações e estatísticas. Live por inning a partir das páginas de jogo.
2. ~~API paga~~: **decidido, só fontes grátis.** Deixar o adaptador preparado para, no futuro, ligar uma API (ex.: API-Sports, que tem um plano gratuito limitado) sem mexer na UI.
3. Sportradar: excluído (caro, empresarial).

Para a NPB o objetivo é resultado + linescore por inning. O diamante ao vivo fica "best effort".

### 2.3 KBO (Coreia)
Feito em 2026-12-14 com **eng.koreabaseball.com** (o robots.txt do site coreano fecha tudo; o inglês só fecha /Common/, /Help/, /Member/, /ws/): calendário por mês, placar do dia (linescore, R-H-E-B, W/L/S), classificações desde 2010 e estatísticas completas da época atual. **Sem boxscore nem jogada a jogada** (o site não os tem). mykbostats.com bloqueia pedidos automáticos. API-Sports continua a ser o fallback pago, não usado.

### 2.3b Federações europeias (acrescentado em 2026-12-11)
- **Plataforma WBSC** (Inertia.js) usada por Espanha (rfebs.es), Chéquia (stats.baseball.cz) e Países Baixos (stats.knbsbstats.nl): calendário com linescore e estado ao vivo (bolas, strikes, outs, corredores), boxscore e jogada a jogada. robots.txt permite tudo.
- **BSM** da federação alemã (bsm.baseball-softball.de): `matches.json` e `table.json` grátis sem chave; boxscores pedem chave (403), por isso a Alemanha só tem resultados, classificações e playoffs.
- **Plataforma WBSC** também no Reino Unido (stats.britishbaseball.org.uk, `en`) e na Colômbia (col.wbsc.org, `es`; época de novembro a janeiro), acrescentados em 2026-12-14.
- Portugal e Itália: sem fonte pública utilizável; ficam de fora.

### 2.4 Notícias (agregador RSS / Atom)
Agregar por RSS e mostrar **título + resumo curto + imagem og:image + link para a fonte**. Nunca republicar o artigo inteiro. O Claude Code deve **verificar cada URL de feed** e descartar os que não existam.

**Decidido: a app e as notícias são todas em inglês.** Notícias em **espanhol, japonês e coreano** são agregadas e **traduzidas automaticamente para inglês** (título + resumo). A fonte original e a língua ficam indicadas num pequeno selo (ex.: `🇯🇵 Translated from Japanese · Nikkan Sports`), com um link para o artigo original.

| Liga | Fontes candidatas | Língua |
|---|---|---|
| MLB | MLB.com (news RSS + feed por equipa), ESPN MLB, CBS Sports MLB, Yahoo Sports MLB, MLB Trade Rumors, FanGraphs, Baseball America, The Athletic (só títulos) | EN |
| Athletics ⭐ | MLB.com/athletics, MLB Trade Rumors (tag Athletics), Athletics Nation (SB Nation) | EN |
| NPB | **JP:** Nikkan Sports (野球), Sponichi, Sports Hochi, Sanspo, Full-Count, Yahoo! Japan プロ野球, npb.jp (ニュース) · **EN:** Japan Times, NPB.jp English, Yakyu Cosmopolitan, JapanBall | JA + EN |
| LIDOM | lidom.com, Listín Diario (Deportes), Diario Libre, El Caribe, ESPN Deportes | ES |
| LVBP | lvbp.com, Meridiano, Líder en Deportes, El Universal (Deportes) | ES |
| KBO | **KO:** Yonhap (연합뉴스 스포츠), OSEN, Sports Chosun, MyDaily · **EN:** Yonhap English, Korea JoongAng Daily, Korea Herald, MyKBO | KO + EN |
| LBPRC / LMP | El Nuevo Día, Primera Hora, ESPN Deportes, Récord (México) | ES |
| Geral | Baseball America (international), WBSC.org | EN |

O Claude Code tem de **verificar cada URL de RSS** (muitos sites japoneses e coreanos têm RSS; quando não houver, usar a página de listagem de notícias com um scraper leve, respeitando robots.txt) e descartar os que não funcionem.

#### Tradução automática (ES/JA/KO → EN)
- **Motor principal: DeepL API Free.** É gratuito até 500 000 caracteres por mês (endpoint `https://api-free.deepl.com/v2/translate`, header `Authorization: DeepL-Auth-Key <chave>`). A traduzir só título + resumo (~300–500 caracteres por notícia), dá para ~1000–1500 notícias por mês.
- **Fallback offline e grátis:** modelos locais Helsinki-NLP **opus-mt** (`es-en`, `ja-en`, `ko-en`) via **transformers.js** (ONNX, corre no processo main sem GPU). Entram em ação quando não houver chave DeepL, quando a quota acabar ou sem internet para a API. Fazer o download dos modelos no primeiro uso, com barra de progresso.
- **Cache obrigatória** na tabela `translations` (hash do texto + língua). Nunca traduzir o mesmo texto duas vezes.
- Controlo de quota: consultar `GET /v2/usage`, mostrar o uso em Definições e mudar para o fallback local a partir de 90 %.
- Deteção de língua pela origem do feed (fallback: `franc` / heurística por script kana/hangul).
- **Glossário de beisebol** para corrigir termos (ex.: 本塁打 → home run, 打点 → RBI, 防御率 → ERA, 완봉 → shutout, jonrón → home run, ponche → strikeout) e nomes de equipas (阪神 → Hanshin Tigers, 기아 → KIA Tigers), aplicado antes/depois da tradução e usado como glossário DeepL.
- Botão "Show original" em cada notícia traduzida.

Pipeline (no processo main): fetch a cada 10–15 min → normalizar → **deduplicar** (URL canónica + semelhança de títulos) → **etiquetar por liga** (feed de origem + palavras-chave/nomes de equipas) → **traduzir (se não for EN)** → guardar no SQLite → expor ao renderer por IPC (`news.list({league})`).
Ranking da homepage: recência × peso da fonte × prioridade da liga × favoritos do utilizador.

---

## 3. Stack técnico (decidido)

**Plataforma: app de desktop, só no computador, a correr localmente. Sem servidor online e sem custos.**

- **Electron + Vite + React + TypeScript + Tailwind CSS** (com `electron-builder` para gerar o instalador)
  - Porquê Electron: app de desktop "a sério", com **ícone na bandeja do sistema**, **notificações nativas do SO**, arranque com o sistema (opcional) e acesso a SQLite, sem precisar de servidor alojado
- **Processo principal (main):** corre os adaptadores de dados, o watcher dos jogos ao vivo, a ingestão de notícias e as notificações. Expõe os dados ao renderer via IPC tipado (`contextBridge`, `contextIsolation: true`, sem `nodeIntegration`)
- **Renderer:** React + React Router + TanStack Query (cache/refresh), **Framer Motion** para animações
- **BD local:** SQLite (`better-sqlite3`) + Drizzle ORM, na pasta de dados do utilizador (`app.getPath('userData')`)
- **Notificações:** `Notification` nativa do Electron. Funcionam enquanto a app estiver aberta ou minimizada na bandeja (o PC tem de estar ligado). Fechar a janela **minimiza para a bandeja** em vez de sair
- **Tempo real:** o main faz polling da fonte (jogos ao vivo a cada 8–10 s, só para jogos em curso) e envia eventos ao renderer por IPC
- **Pedidos HTTP só no main**: evita CORS e permite scraping (NPB/KBO) com `undici`/`fetch` + `cheerio`
- **Testes:** Vitest (adaptadores com fixtures JSON/HTML gravadas) + Playwright para Electron (fluxos principais)
- **Sistema operativo: Windows** (instalador NSIS via electron-builder, ícone `.ico`, notificações com `app.setAppUserModelId` para aparecerem corretamente no Windows, opção "Iniciar com o Windows"). Manter o código multiplataforma, mas testar só em Windows

### Arquitetura por adaptadores
```ts
interface LeagueProvider {
  id: LeagueId;                       // 'mlb' | 'lidom' | 'lvbp' | 'lbprc' | 'npb' | 'kbo' | 'lmp' | 'abl' | ...
  getSchedule(date: string): Promise<Game[]>;
  getLiveState(gameId: string): Promise<LiveState>;   // inning, B-S-O, corredores, batedor/lançador
  getBoxscore(gameId: string): Promise<Boxscore>;
  getStandings(season: number): Promise<Standings>;
  getTeams(season: number): Promise<Team[]>;
  getLeaders?(season: number): Promise<Leaders>;
  capabilities: { liveBases: boolean; pitchByPitch: boolean; boxscore: boolean };
}
```
- `MlbStatsProvider` serve MLB + LIDOM + LVBP + LBPRC + LMP + ABL + minors + WBC (parametrizado por `sportId`/`leagueId`)
- `NpbProvider`, `KboProvider` (scrapers isolados, com testes de fixtures para detetar quando o HTML muda)
- A UI degrada com elegância segundo as `capabilities` (ex.: sem diamante → só linescore)

### Modelo de dados normalizado (resumo)
`League`, `Season`, `Team`, `Player`, `Game` (status: scheduled/live/final/postponed), `LiveState` (inning, half, balls, strikes, outs, `bases: {first?: Player, second?: Player, third?: Player}`, batter, pitcher, lastPlay), `Standing`, `NewsItem`, `UserPrefs` (ligas escolhidas, equipas favoritas, regras de notificação), `PushSubscription`.

---

## 4. Ecrãs e funcionalidades

### 4.1 Onboarding: "Escolhe as tuas ligas"
- Cartões grandes por liga (bandeira, cor da liga, estado da época: "Em época", "Playoffs", "Fora de época, volta em março")
- Escolher equipas favoritas (pré-selecionado: **Athletics**, `teamId` 133 na MLB Stats API, a confirmar via `v1/teams?sportId=1`)
- Ativar notificações
- Editável depois em Definições

### 4.2 Homepage
- **Faixa "Ao vivo agora"** no topo: mini placards de todos os jogos ao vivo das ligas escolhidas (diamante mini + resultado + inning)
- **Notícias principais**: 1 destaque grande + grelha, com filtro por liga
- **Jogos de hoje** (no fuso de Lisboa), agrupados por liga
- **As tuas equipas**: próximo jogo / último resultado
- "Neste dia" (curiosidade histórica), opcional

### 4.3 Página de liga (`/league/[id]`)
Separadores:
- **Hoje / Resultados**: placards do dia com navegação por data e **calendário (date picker)** com os dias de jogo marcados (Spring Training e playoffs à parte) ✅
- **Histórico de épocas**: dropdown com todas as épocas que a fonte tiver (MLB desde 1901, ligas de inverno desde 2006), a mais recente por defeito; vale para todos os separadores ✅
- **Classificação**: por divisão/grupo, com indicadores de playoffs; na MLB, alternar época regular / **Spring Training** (Cactus e Grapefruit League) ✅
- **Playoffs**: bracket por ronda com o resultado de cada série; clicar numa série mostra os jogos; round robin (LIDOM, LVBP) com tabela; campeão em destaque ✅
- **Notícias** da liga
- **Equipas** → página de equipa (plantel, calendário, estatísticas, notícias) e **história da equipa**: títulos, registo época a época (V-D, posição, resultado nos playoffs), recordes do clube (fases 4 e 8)
- **Líderes**: HR, AVG, OPS, ERA, K, SV...
- **Sobre a liga**: página explicativa (ver 4.6)

### 4.4 Gamecast / Jogo ao vivo (`/game/[id]`) ⭐ peça central
- **Diamante SVG animado**: corredores nas bases (iluminados), posições defensivas, animação quando o corredor avança ou marca
- **Contagem B-S-O** em estilo placard de estádio (lâmpadas)
- **Lançador vs batedor**: foto (se disponível), linha do dia, número de lançamentos
- **Zona de strike** com os lançamentos do batedor atual (cor por tipo, velocidade), quando houver `pitchData`
- **Linescore** por inning (R-H-E) em estilo placard manual tipo Fenway/Wrigley
- **Play-by-play** ao vivo, com as jogadas que marcam pontos destacadas
- **Boxscore** completo
- **Probabilidade de vitória** (se houver dados; na MLB, `v1/game/{pk}/winProbability`)
- Estados: pré-jogo (lançadores prováveis, alinhamentos), ao vivo, final (decisões W/L/S, destaques)

- **Resumos em vídeo**: na MLB, leitor embutido com o recap, o jogo condensado e os clips oficiais (MP4 da própria API); nas outras ligas, link para a pesquisa no YouTube, para o vídeo/stream do jogo e para a página da fonte. Sem nada, não aparece nada ✅

### 4.5 Notificações
**Ligadas por defeito** (favorita: **Athletics**):
- Início e fim de jogo das equipas favoritas
- Pontos marcados pela minha equipa (com o resultado atualizado e o tipo de jogada, ex.: "HR de 2 pontos")
- Momentos raros em **qualquer liga escolhida**: no-hitter/jogo perfeito em curso (a partir da 6.ª entrada), walk-off, hit for the cycle, 4 HR num jogo, imaculate inning
- Notícias importantes das equipas favoritas (trade, lesão/IL, DFA, contratação), detetadas por palavras-chave nos títulos + `v1/transactions`

Todas as regras disponíveis, configuráveis por equipa/liga:
- Início do jogo · Fim do jogo (resultado) · A minha equipa marcou · Mudança de liderança · Walk-off · **No-hitter / jogo perfeito em curso (a partir da 6.ª entrada)** · Jogo empatado na 9.ª+ · Notícia importante (trade/lesão da minha equipa)
- Horário de silêncio (ex.: 00h–08h, importante para jogos da MLB vistos de Lisboa)
- Notificações nativas do SO; clicar abre a app no Gamecast desse jogo
- Ícone da bandeja com um badge de "jogos ao vivo" e um menu rápido com os resultados atuais das equipas favoritas

### 4.6 Páginas "Sobre a liga" (conteúdo editorial)
Para cada liga: história resumida, formato da época, sistema de playoffs, equipas e cidades (mapa), estádios icónicos, regras particulares (ex.: limite de estrangeiros na NPB/KBO, empates na NPB, rotação na LIDOM), lendas. Escrito em **inglês**, guardado como MDX em `/content/leagues/*.mdx`.

### 4.7 Extras (fase final)
- Pesquisa global (jogadores, equipas)
- Página de jogador com estatísticas de várias ligas (ex.: um jogador da MLB que joga no inverno na LIDOM)
- Modo "Bar de desporto": ecrã com vários jogos ao vivo em grelha
- Vista de calendário internacional ("o que há para ver hoje, a qualquer hora")

---

### 4.8 Base de dados de jogadores ("Diamond Reference") ⭐ grande funcionalidade
Objetivo: uma experiência **ao estilo do Baseball-Reference dentro da app**, para o maior número possível de ligas: pesquisar qualquer jogador e abrir uma página com o histórico completo, ano a ano, de todas as ligas onde jogou.

**Pesquisa global** (atalho `Ctrl+K`, sempre visível no topo)
- Pesquisa instantânea com SQLite **FTS5**: nome romanizado, nome original (大谷翔平, 이정후), alcunhas e equipa atual
- Resultados agrupados: Jogadores · Equipas · Ligas; filtros por liga, posição e ativo/retirado

**Página de jogador** (inspirada no Baseball-Reference, com o visual da app)
- **Cabeçalho em carta de beisebol** 🃏: carta estilo trading card (frente com foto, equipa, posição e número; ao clicar **vira** e mostra no verso a linha de carreira e factos, como as cartas clássicas). É aqui que vive a estética das cartas
- Bio: nascimento, país, bate/lança, altura/peso, estreia, draft/origem, transferências (ex.: NPB → MLB via posting)
- **Tabelas "Standard Batting" / "Standard Pitching" ano a ano** com coluna de **liga** (MLB, NPB, KBO, LIDOM, LVBP, MiLB...), totais por liga e total de carreira
- Estatísticas avançadas quando houver dados de liga: OPS+, ERA+, FIP, WHIP, K%, BB% (calculadas localmente a partir das médias da liga/época)
- Game logs, splits (casa/fora, vs. LHP/RHP) e prémios/All-Star quando a fonte os tiver (MLB via `v1/people/{id}/stats?stats=gameLog|statSplits` e `.../awards`)
- Link externo "View on Baseball-Reference" (via ID do Chadwick Register) e "View on NPB.jp / KBO"

**Estatísticas por liga** (página "Stats" em cada liga)
- **Mínimo:** líderes (top 10) das principais estatísticas: AVG, HR, RBI, OBP, SLG, OPS, SB, H · ERA, W, SO, SV, WHIP, IP
- **Completo:** tabela de **todos os jogadores** da época, ordenável e filtrável (qualificados/todos, equipa, posição), com exportação CSV
- Seletor de época (histórico)

**Fontes de dados de jogadores (todas grátis)**
| Âmbito | Fonte | Notas |
|---|---|---|
| MLB + MiLB + ligas de inverno (atual e recente) | MLB Stats API: `v1/people/search?names=`, `v1/people/{id}?hydrate=stats(group=[hitting,pitching],type=[yearByYear,career])`, filtrar por `sportId`/`leagueId` | Verificado: a pesquisa funciona (ex.: Ohtani → id 660271). Testar que `yearByYear` com `sportId=17` devolve as linhas da LIDOM/LVBP |
| MLB histórico (1871–presente) | **Lahman Baseball Database** (download gratuito, SABR) e **Retrosheet** | Importar uma vez para o SQLite; atualizar anualmente |
| Mapa de IDs entre fontes | **Chadwick Bureau Register** (GitHub) | Liga mlbam ↔ bbref ↔ retrosheet ↔ fangraphs ↔ NPB |
| NPB | npb.jp: estatísticas individuais por equipa e época (`/bis/eng/{ano}/stats/idb1_{eq}.html` batting, `idp1_{eq}.html` pitching), registo de jogadores (`/bis/eng/players/`) e páginas individuais em japonês (`/bis/players/{id}.html`, com histórico ano a ano, a confirmar) | Verificado: as páginas de estatísticas individuais por equipa existem. Fazer scraping época a época para construir o histórico; códigos de equipa g,t,db,c,s,d (Central) e h,f,m,e,b,l (Pacific) |
| KBO | eng.koreabaseball.com / koreabaseball.com (Record → jogadores) e mykbostats.com | Scraping por época |
| Jogadores com várias ligas | Juntar pelos IDs do Chadwick + correspondência por nome/data de nascimento | Ex.: um jogador NPB → MLB, ou MLB → LIDOM no inverno |

**Importante:** o Baseball-Reference **não tem API** e os termos de uso não permitem extrair os dados em massa. **Não fazer scraping do Baseball-Reference** (nem usar bibliotecas que o façam): só um link para lá. Os dados vêm das fontes oficiais/abertas acima e são guardados localmente.

**Sincronização**
- Primeira execução: importação de base (Lahman + Chadwick + épocas recentes da MLB/NPB/KBO) com ecrã de progresso; pode demorar alguns minutos
- Diariamente (durante a época de cada liga): atualizar as estatísticas da época corrente
- Páginas de jogador abertas pela primeira vez: buscar on-demand e guardar em cache

**Modelo de dados**: `players` (bio, nomes em várias escritas), `player_ids` (fonte → id), `batting_seasons` / `pitching_seasons` / `fielding_seasons` (player, ano, liga, equipa, linha completa), `league_season_averages` (para OPS+/ERA+), `awards`.

### 4.9 "Modo Torneio" 🏆 (WBC + finais das ligas principais)
O Modo Torneio (hero, tema especial, bracket, notificações próprias) liga-se em três situações:

| Evento | Destaque | Exclusividade |
|---|---|---|
| **World Baseball Classic** | Máximo | Os jogos do WBC aparecem primeiro; as outras ligas continuam visíveis, mais abaixo |
| **World Series (MLB)** | Máximo | **Exclusivo**: enquanto decorre, a homepage, a faixa "Live" e as notícias mostram **só a World Series** |
| **Japan Series (NPB)** | Máximo | **Exclusivo**, como a World Series |
| Finais da LIDOM, LVBP, KBO (Korean Series) | Alto | Hero e tema do torneio no topo; as outras ligas continuam visíveis mais abaixo |

**Regras da exclusividade (World Series / Japan Series):**
- Ativação no dia do Jogo 1 (com antevisão desde que os finalistas ficam definidos) até ao fim do último jogo + 1 dia (celebração do campeão)
- A homepage passa a mostrar só a final: hero com o resultado da série (ex.: `LAD leads 3–2`), próximo jogo com contagem decrescente, os jogos da série, as notícias da final, os líderes da série e um caminho até à final (bracket dos playoffs)
- As outras ligas **não aparecem** na homepage nem na faixa "Live", e as notificações das outras ligas ficam **em pausa** (exceto as das equipas favoritas, se eu ativar essa opção). Continuam acessíveis pela barra lateral para quem as quiser abrir
- **Se a World Series e a Japan Series coincidirem** (acontece muitas vezes no fim de outubro): só estas duas finais aparecem. A World Series é o hero principal e a Japan Series um hero secundário, logo abaixo. Nada de outras ligas
- **Se o WBC coincidir com outro evento** (improvável): o WBC é o principal
- Cada final tem o seu tema: World Series com o dourado/azul-marinho do troféu, Japan Series com vermelho/branco e detalhes inspirados em Nippon; animação de campeão (confetti + carta "Champions") quando a série termina
- Botão discreto "Show other leagues" para desligar temporariamente a exclusividade

#### World Baseball Classic
O WBC não é anual, mas **quando acontece (qualificações + torneio) tem o maior destaque da app**.

**Ativação automática** (vale para todos os eventos da tabela): o "Modo Torneio" liga-se sozinho a partir do calendário/estado dos playoffs na fonte de dados (desde ~2 semanas antes do 1.º jogo até ao fim da final) e desliga-se depois. Pode ser ligado/desligado em Definições.

**Durante o torneio:**
- **Homepage transformada**: hero de ecrã inteiro do WBC no topo (bandeiras, fase atual, próximo jogo grande com contagem decrescente), faixa "Ao vivo" com os jogos do WBC primeiro e notícias do WBC à cabeça do ranking
- **Tema especial**: a paleta passa para um visual internacional (dourado do troféu + cores das bandeiras), mantendo a identidade de estádio à noite; animação de entrada ao abrir a app no 1.º dia do torneio
- **Página do torneio** (`/wbc`):
  - Pools com classificação (V-D, run differential, critérios de desempate do WBC: TQB/runs allowed por inning)
  - **Bracket** interativo dos quartos à final, que se preenche à medida que os jogos acabam
  - Calendário completo no fuso de Lisboa, com o estádio e a cidade
  - **Seleções**: página por país com o plantel (ligando cada jogador à sua página no Diamond Reference, com a liga/equipa de clube) e as cartas de beisebol com uma moldura especial "WBC"
  - Líderes do torneio e estatísticas de todos os jogadores
  - História: vencedores de todas as edições (2006, 2009, 2013, 2017, 2023, 2026), MVPs e recordes
- **Gamecast** completo para todos os jogos (dados da MLB Stats API, ver abaixo)
- **Notificações próprias** (ligadas por defeito durante o torneio): início/fim de todos os jogos das fases a eliminar, todos os jogos do Japão, dos EUA, da Rep. Dominicana, da Venezuela e da Coreia, e momentos raros
- **Seleções favoritas**: escolher seleções a seguir (sugeridas no onboarding: Japão, EUA)

**Fora do torneio:** um cartão discreto na homepage e na barra lateral ("World Baseball Classic 2030 · faltam X dias"), mais a página `/wbc` com a história, os vencedores e o plantel campeão da última edição. Quando houver qualificações, o cartão cresce.

**Dados:** o WBC está na MLB Stats API como desporto internacional (verificar o `sportId` e o `leagueId` via `v1/sports` e `v1/league?sportId=51`; testar com os jogos de mar 2026, que servem também de fixtures para o modo replay). Notícias: MLB.com/world-baseball-classic, WBSC.org, mais as fontes japonesas, coreanas e latinas já previstas (traduzidas), filtradas por "WBC" / "World Baseball Classic" / "侍ジャパン" / "WBC 대표팀" / "Clásico Mundial".

**Reutilizável:** o mesmo motor de "Modo Torneio" (configurado por evento: datas, ligas, exclusividade, tema) serve também para o **Premier12** e o **beisebol nos Jogos Olímpicos LA 2028**, com destaque alto mas não exclusivo.

**Dados das finais:** MLB: `v1/schedule/postseason/series?season=` e `gameType=W` (World Series); NPB: Japan Series no scraper da npb.jp (日本シリーズ); LIDOM/LVBP: `gameType=F`/`L` na MLB Stats API (confirmar os códigos); KBO: Korean Series no scraper da KBO.

## 5. Direção visual (redecidido em 2026-12-11: **"Night broadcast": HUD de transmissão / telemetria**)

O dono pediu para mudar totalmente o visual "noite no estádio + vintage", que parecia feito por IA: quer algo **futurista e espetacular**. O jogo ao vivo (diamante, lâmpadas da contagem, quadro de entradas) ficou como estava em conceito, redesenhado no novo sistema.

**Conceito:** grafismo de transmissão desportiva / telemetria (F1 TV, ecrãs de estádio). Base quase preta com grelha fina, painéis de linha fina com **cantos cortados** (chanfro em dois cantos), marcas de registo, um ticker de resultados no topo, números grandes em monoespaçada, e as **cores das próprias equipas** (lidas dos logótipos) a dar a cor ao ecrã.

Paleta (tokens em `src/theme/tokens.css`):
- Fundo `#07080A` / painel `#0D0F13` / linhas brancas a 8–17 %
- Um só acento elétrico: **volt `#D4FF3A`**; vermelho ao vivo `#FF4130`; vitória `#3DDC97`; campeão `#F2C14E`
- Cor de destaque por liga (mantida) e cor de cada equipa nos cartões, tabelas e bracket
- Modo claro: papel `#ECEDE8`, tinta `#0A0B0E`, acento em verde-oliva para texto (contraste AA)

Princípios:
- **Tipografia**: Archivo variável, expandida (largura 125 %) e pesada nos títulos, condensada nos rótulos e nomes de equipa; JetBrains Mono para números e rótulos de telemetria; Doto (dot-matrix) para dígitos LED; Source Serif 4 para notícias
- **Movimento** (Framer Motion, respeita "reduzir movimento"): entradas em cascata, barra de separador que desliza, dígitos que mudam com animação, ticker contínuo, lâmpadas da contagem
- Nada de cartões arredondados genéricos, gradientes roxos nem texturas de estádio
- Modo escuro por defeito e modo claro; desktop-first, adaptado a telemóvel e tablet (fase 14)
- Acessível: contraste AA, bases ocupadas com preenchimento e contorno (nunca só cor), estados com texto

## 6. Idioma e formatos
- **Toda a app em inglês**: interface, menus, botões, notificações, páginas "About the league", mensagens de erro e notícias. Nenhum texto em português na UI (este documento está em português só para mim e para o Claude Code). Os nomes de ecrãs e separadores descritos neste documento em português aparecem na app em inglês (ex.: "Ao vivo agora" → **Live Now**, "Escolhe as tuas ligas" → **Choose your leagues**, "Hoje / Resultados" → **Today / Scores**, "Classificação" → **Standings**, "Líderes" → **Leaders**, "Sobre a liga" → **About the league**, "Definições" → **Settings**). Nomes de equipas e jogadores na romanização oficial, com o nome original (kanji/hangul) ao lado nas páginas de jogador
- Horas no fuso **Europe/Lisbon**, com a hora local do jogo em tooltip
- Formatos: datas em inglês (`Thu, Dec 10`), hora 24 h no fuso Europe/Lisbon. Strings centralizadas num ficheiro `en.json` (i18n preparado, mas só inglês)

---

## 7. Legal / uso
- Projeto **pessoal, não comercial**
- Respeitar robots.txt/termos nos scrapers, limitar a frequência e fazer cache
- Notícias: só título, resumo curto e link
- Logótipos/fotos via URLs públicos, só para uso pessoal

---

## 8. Estrutura de pastas sugerida
```
/electron
  main.ts              (janela, bandeja, ciclo de vida, auto-arranque)
  preload.ts           (contextBridge: API tipada para o renderer)
  ipc/                 (handlers: schedule, game, standings, news, prefs)
  providers/           (mlbStats.ts, npb.ts, kbo.ts, types.ts)
  news/                (feeds.ts, ingest.ts, dedupe.ts, tag.ts)
  live/                (liveWatcher.ts: polling e deteção de eventos)
  notify/              (rules.ts, notifier.ts)
  db/                  (schema.ts Drizzle, migrations/)
/src                   (renderer React)
  routes/              (Home, League, Game, Team, Player, Settings, Onboarding)
  components/          (Diamond, CountLights, LedScoreboard, ManualLineScore, TicketCard, NewsCard, LeagueCard...)
  theme/               (tokens, fontes, texturas SVG)
/content/leagues       (mlb.mdx, lidom.mdx, lvbp.mdx, ...)
/tests/fixtures        (JSON/HTML gravados de cada fonte)
```

---

## 9. Testes com dados reais
- **Agora (dez–jan):** testar o ao vivo com **LVBP, LIDOM, LBPRC, LMP**, que estão em época na mesma API da MLB. A ABL dá jogos de manhã (hora de Lisboa).
- Gravar fixtures de um jogo inteiro (feed/live a cada 10 s) para reproduzir o jogo em modo "replay" durante o desenvolvimento, sem depender de haver jogos.
- MLB/NPB/KBO fora de época: usar o histórico (ex.: jogos de 2026) para testar os ecrãs.

---

## 10. Fases de construção (ordem pela prioridade das ligas)

1. **Fundação**: Electron + Vite + React + Tailwind, IPC seguro, SQLite, design tokens, tipografia, layout base com barra lateral, bandeja
2. **Adaptador MLB Stats** (MLB + LIDOM + LVBP + restantes ligas de inverno): calendário, linescore, live, boxscore, classificações, com testes de fixtures
3. **Gamecast**: diamante, contagem, linescore, play-by-play, com modo replay ✅ (feito em 2026-12-11)
4. ✅ (feito em 2026-12-11) **Homepage + páginas de liga** (dados reais das ligas de inverno), incluindo a **página de equipa** com a época atual (plantel, calendário, resultados) e o começo da história do clube (registo época a época a partir das classificações da fonte)
5. ✅ (feito em 2026-12-11; os líderes chegaram com as estatísticas da fase 7) **Adaptador NPB** (prioridade 2): calendário, resultados, linescore, classificações, líderes
6. ✅ **Agregador de notícias + tradução** (DeepL Free + fallback opus-mt + glossário). *Feito em 2026-12-11: o fallback offline só serve para espanhol (o opus-mt de japonês/coreano é inutilizável); JA/KO precisam de chave DeepL.* Mostradas numa **faixa de rodapé "News"** que vai passando (como o ticker de resultados): notícias gerais na Home, só as da liga na página de cada liga
7. ✅ (feito em 2026-12-12) **Diamond Reference, parte 1**: pesquisa global, páginas de jogador (MLB + ligas de inverno via MLB Stats API), líderes e tabelas de estatísticas por liga, cartas de beisebol
8. ✅ (feito em 2026-12-12) **Diamond Reference, parte 2**: ~~histórico Lahman~~ (decidido: sem Lahman; OPS+/ERA+ pelas médias da liga da API MLB, sem estádio) + registo Chadwick, jogadores NPB pelo npb.jp (retirados só com nome romanizado), jogadores juntos entre MLB e NPB; **história completa das equipas**: ~~títulos~~ (feito em 2026-12-11), época a época de todas as épocas da fonte, recordes do clube (MLB Stats)
9. ✅ (feito em 2026-12-13) **Onboarding + preferências + favoritos** (as regras de notificação ficam guardadas; o envio é a fase 11)
10. ✅ (feito em 2026-12-14; fases reordenadas a pedido do dono) **KBO + ligas novas**: adaptador KBO (calendário, linescore, classificações, playoffs, estatísticas da época atual, histórico desde 2010, página de equipa), NBL (Reino Unido) e Colômbia pela plataforma WBSC, Série do Caribe retirada. Taiwan (CPBL) ficou de fora: sem fonte grátis utilizável
11. ~~**Notificações**~~ (retirada em 2026-12-21: o site não tem contas, favoritos nem notificações)
12. ✅ (feito em 2026-12-21) **Modo Torneio**: motor genérico que se liga sozinho + WBC (`/wbc`, pools, bracket, seleções com cartas "WBC") + World Series e Japan Series exclusivas na Home (temas próprios, animação do campeão) + finais da LIDOM/LVBP com destaque sem exclusividade. Testar em modo replay com o WBC 2026 e a World Series/Japan Series 2026; os playoffs da LIDOM/LVBP em janeiro servem de teste real
13. ✅ (feito em 2026-12-21) **Páginas "About the league"** (conteúdo em inglês: história, formato, playoffs, estádios, regras próprias, lendas)
14. ✅ (feito em 2026-12-21) **Adaptar para telemóvel**: barra lateral em gaveta abaixo de 1024 px, páginas sem scroll lateral a 375 px (tabelas largas e bracket com scroll próprio), o desktop fica igual
15. ✅ (feito em 2026-12-21) **Polimento** visual, incluindo o **look de cada liga mais próximo da sua imagem e branding atuais** (cores da marca nas páginas de liga e de equipa, faixa da marca, dentro do visual "Night broadcast"; pedido do dono, 2026-12-21), sem números de secção, e **revisão de performance** (páginas e bibliotecas em ficheiros à parte, animações carregadas depois, grão e brilhos mais leves, cache e pesquisa do browser sem leituras/escritas em massa)
16. ✅ (feito em 2026-12-22) **Robustez e velocidade**: separadores abertos sobrevivem a uma publicação, uma fonte lenta não segura a Home, menos pedidos ao vivo, logótipos que voltam a ser pedidos, títulos por página, texto ≥ 11 px e selecionável

**Versão web** (feita em 2026-12-21, antes da fase 12): o site Boxscore no GitHub Pages substitui a app de PC, que ficou guardada na tag `v1.0-desktop` / ramo `desktop` (ver CLAUDE.md, "Versão web: Boxscore").

**Fica para depois** (decidido em 2026-12-21; não entra nas fases acima):
- Modo "Bar de desporto": vários jogos ao vivo numa grelha
- Vista de calendário internacional ("o que há para ver hoje, a qualquer hora")
- Gamecast: probabilidade de vitória (MLB, `v1/game/{pk}/winProbability`) e zona de strike com os lançamentos do batedor
- Fonte grátis para a CPBL (Taiwan; hoje só a Wikipedia chinesa, sem jogos um a um)
- Fonte mais completa para a KBO (boxscores, épocas passadas) para a tirar de "Soon", e páginas de jogador KBO pelo site inglês
- Chave DeepL grátis (Secret `DEEPL_API_KEY`) para as notícias em japonês e coreano
- About the league: mapa das equipas e cidades, estádios e lendas nas ligas europeias e na ABL (fontes fracas), links das lendas para as páginas de jogador
- Modo Torneio: líderes da série (a fonte só dá estatísticas por época), clube NPB dos jogadores das seleções (a API não o dá) e moldura "WBC" nas cartas; Premier12 e Jogos Olímpicos 2028 pelo mesmo motor

Critério de "feito" em cada fase: funciona com dados reais, testes a passar, e verificado no site aberto (screenshots via Playwright, `npm run test:e2e`).

---

## 11. Decisões em aberto
- [x] Plataforma → **só desktop (Electron)**
- [x] Alojamento → **local no PC**; notificações enquanto a app estiver aberta ou na bandeja
- [x] Estilo → ~~mistura: noite no estádio + detalhes vintage~~ → **"Night broadcast" (HUD de transmissão), decidido em 2026-12-11**
- [x] Orçamento → **só fontes grátis**
- [x] Sistema operativo → **Windows**
- [x] Equipa favorita → **Athletics (MLB)**
- [x] Notícias → **em inglês; as de ES/JA/KO são traduzidas automaticamente**
- [x] Prioridade → **MLB > NPB > LIDOM = LVBP = KBO > restantes; o WBC passa à frente de tudo enquanto decorre; durante a World Series / Japan Series só essas finais aparecem**
- [x] Língua → **toda a app em inglês**
- [x] Jogadores → **base de dados estilo Baseball-Reference ("Diamond Reference") com cartas de beisebol**
- [x] Notificações por defeito → início/fim de jogo, pontos da minha equipa, momentos raros, notícias importantes

---

## 12. Configuração necessária (o dono faz uma vez)
- Ficheiro `.env` na raiz (nunca entra no git; criar `.env.example` com os nomes):
  ```
  DEEPL_API_KEY=xxxxxxxx:fx      # opcional; sem chave, usa a tradução offline
  ```
- A chave DeepL também pode ser colada em Definições → Translation (guardada com `safeStorage` do Electron)

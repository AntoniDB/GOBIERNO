# KNOWN_ISSUES.md — Problemas conocidos y deuda técnica

---

## 1. Corrupción en snapshot (post-judicial) vs regimeType (pre-judicial) — ✅ RESUELTO (F3.5, sept 2026)

**Descripción original:** Había una divergencia entre el valor de corrupción que se usa para clasificar el tipo de régimen y el que se persiste en el snapshot histórico — `turn.ts` clasificaba régimen con corrupción **pre-judicial** (PASO 7, antes de `advanceJudicialCases`) mientras el snapshot usaba corrupción **post-judicial** (PASO 14, después).

**Qué se encontró al investigar (antes de tocar nada):** un refactor de una sesión anterior (no documentado en su momento) ya había movido TODA la clasificación de régimen fuera de `turn.ts` — hoy `classifyRegime` solo se llama desde `snapshot.ts:65` (PASO 14) y `classifyFromMetrics` desde `game-over.ts` (PASO 15), **ambos después** de PASO 9 (`advanceJudicialCases`), y ambos recalculan `calculateGlobalCorruption(state.officials)` de forma fresca en ese punto. El `globalCorruption`/`classifyRegime` que este issue describía en `turn.ts` habían quedado **completamente muertos** (confirmado por ESLint: `no-unused-vars` en ambos) — la divergencia que este issue documentaba ya no existía en el código, solo en la documentación.

**Qué se hizo:** eliminado el import de `classifyRegime` y la variable `globalCorruption` muertos en `turn.ts` (PASO 7 completo), con un comentario explicando por qué — el flujo real (snapshot + game-over, ambos post-judicial) ya era coherente y no necesitó ningún cambio de lógica. Verificado: 489/489 tests siguen en verde (ningún test dependía de la variable muerta).

**Archivos:** `src/lib/engine/turn.ts` (PASO 7 eliminado), `src/lib/engine/snapshot.ts:65`, `src/lib/engine/game-over.ts` (sin cambios, ya correctos).

---

## 2. Backfill de nuevas entidades para partidas existentes — ✅ RESUELTO (F0.2, sept 2026)

**Descripción original:** Cada sesión que agrega entidades nuevas al modelo de datos deja las partidas existentes sin esos registros. El motor tiene fallbacks (ej: sin enfermedades → `calculateHealth` viejo), pero los valores mostrados no reflejan la nueva mecánica hasta que el jugador crea una partida nueva.

**Corrección aplicada — patrón `ensureSeedIntegrity`** (tal como proponía el commit `77bad4e`):
- `src/lib/seed-integrity.ts` (nuevo): `ensureSeedIntegrity(gameId)`, llamada al inicio de `getGameState()` (`app/actions/game.ts`). Un `COUNT` por entidad antes de escribir — no toca partidas que ya están completas.
- Cubre las dos entidades que ya tenían script de backfill manual: enfermedades (+ `DiseasePrevalence`) y bienes comerciables (+ `TradeFlow`). Los scripts `scripts/backfill-diseases.ts` y `scripts/backfill-trade-data.ts` quedaron redundantes y se borraron.
- **DRY además de backfill:** el catálogo de 14 enfermedades y la generación de bienes/flujos de comercio vivían duplicados verbatim en 3 archivos (`seed-game.ts`, los 2 scripts). Extraídos a fuente única en `game-factory.ts` (`DISEASE_CATALOG`, `generateTradeGoodsAndFlows(population)`) — `seed-game.ts` (partida nueva) y `seed-integrity.ts` (backfill) consumen exactamente los mismos datos, así que nunca pueden divergir.

**Hallazgo adyacente corregido de paso:** `app/actions/game.ts` (usado por `dashboard`, `congreso` y `justicia` al cargar página) **nunca hidrataba** `tradeGoods`/`tradeFlows`/`tradeBalance`/`totalImports`/`totalExports`/`sanctionsMultiplier` en `GameState` — el panel de comercio (`trade-panel.tsx`) aparecía vacío hasta el primer `advanceMonth` (que sí los hidrata, en `app/actions/turn.ts`). Sin esto, backfillear filas de `TradeGood` no se veía en el dashboard. Corregido con el mismo mapeo que ya usaba `turn.ts`.

**Alcance NO cubierto** (fuera de lo que pedían los 2 scripts existentes, evaluar si hace falta más adelante): `Region` también puede faltar en partidas muy viejas (`regions.length === 0` cae a `calculateHealth` legacy en `indicators.ts:401`), pero a diferencia de diseases/trade, la tabla `Region` ya existía desde el esquema inicial (stub de fase 2) — su estado "vacío vs con columnas por defecto de una migración posterior" es más ambiguo y no se investigó a fondo. Revisar si una partida realmente antigua (previa a `add_health_regions`) se beneficiaría de un backfill similar.

---

## 3. Componente IndicatorCards muerto — ✅ RESUELTO

**Estado:** Eliminado en `77bad4e`. El componente `src/components/game/indicator-cards.tsx` existía pero nunca fue importado ni renderizado en el dashboard. El dashboard usa sus propias tarjetas inline (`MiniIndicatorCard`, `IndicatorCard`). Si en el futuro se decide unificar la UI de indicadores, este componente puede resucitarse desde el historial de git.

---

## 4. Costos fijos en USD no escalan con poblacion — ✅ RESUELTO (F0.1, sept 2026)

**Descripción original:** Varios costos del motor estaban definidos como
montos fijos en USD en `balance.ts`, sin escalar con el tamaño del pais.

**Corrección aplicada:**
- `src/lib/balance.ts` — nuevo `REFERENCE_POPULATION` (50M, población de
  `estable_democratico`) y `scaleByPopulation(baseline, population?)`, que
  devuelve `baseline` sin cambios si `population` se omite.
- `Organism.monthlyBudget` de la Contraloría (único costo fijo real de
  organismo — Fiscalía e Inteligencia los crea el jugador con slider libre en
  `create-organism.tsx`, sin costo fijo): escalado en `seed-game.ts` via el
  nuevo `BALANCE.COMPTROLLER_INITIAL_BUDGET`.
- `LawCatalog.cost` y `effectsJson.monthlyCost`: como `LawCatalog` es una
  tabla **global** (sin `gameId`, compartida entre partidas), el escalado NO
  se persiste — ocurre al hidratar `GameState` en `app/actions/{turn,game}.ts`
  y al listar el catálogo en `app/actions/congress.ts`, usando la población
  de cada partida. Esto además corrige retroactivamente TODAS las partidas
  existentes sin necesidad de backfill.
- `HOSPITAL_COSTS`, `MEDICAL_RESEARCH_COST`: escalados en
  `long-running-decisions.ts` (`buildHospitalConstructionInput`,
  `buildMedicalResearchInput`, ambas con `population` opcional).
- `PROGRAM_*_COST`: escalados en `programs.ts:defaultCostFor`.
- `CANDIDATE_HIRE_COST_BASE/PER_SAME_ROLE`, `MEDIA_BUY_AFFINITY_COST`:
  escalados en `turn.ts` (servidor) y en los componentes que los muestran
  (`candidates-panel.tsx`, `program-launch-modal.tsx`).

**Hallazgo durante la corrección:** este documento y `BALANCE.md` afirmaban
que el balance estaba calibrado contra "un pais default de 10M", pero
**ningún preset real usa 10M** — van de 25M (`post_conflicto`) a 80M
(`pobre_con_potencial`, no ~10M como decía este documento). Se usó 50M
(`estable_democratico`) como referencia real tras confirmar con Antonio.

**Tests:** `tests/engine/programs.test.ts` actualizado (1 aserción asumía
costo sin escalar); los 330 tests restantes pasaron sin modificarse.

---

## 5. `npm run build` falla — el type-check de la app lleva roto varias sesiones — ✅ RESUELTO (sept 2026)

**Descripción:** `npm run build` (Next.js + `tsc`) no compila. Se descubrió
al verificar F0.1, pero **no está relacionado con el escalado de costos** —
son tipos faltantes en `src/lib/engine/types.ts` desde antes de esta sesión.

- ✅ Corregido en F0.1: `Ideology` e `LawCatalogEntry` se usaban en 6 archivos
  (`candidates.ts`, `congress.ts`, `app/actions/{game,turn,congress}.ts`,
  `components/game/congress/law-catalog.tsx`,
  `app/(game)/congreso/page.tsx`) importándolos desde `types.ts`, pero nunca
  estuvieron declarados ahí. Reconstruidos (shape confirmado contra el uso
  real: `asIdeology()` en los 3 `app/actions/*.ts`).
- ✅ Corregido en F0.1: `types.ts` tenía 3 líneas huérfanas fuera de cualquier
  interfaz (duplicado de `mediaCoverages`/`mediaPolls` tras el cierre de
  `TurnOutput`, línea ~397) — syntax error real que `npx eslint types.ts`
  detectaba pero `tsc`/`next build` toleraba silenciosamente. Eliminadas.
- ✅ Corregido en la auditoría de documentación (sept 2026, ver #6): el error
  de `fin/page.tsx:120` (`gameOver.description`) era la punta de un gap
  mucho más grande en `GameOverResult` — resuelto de raíz.

**Por qué nadie lo notó originalmente:** `npx vitest run` (usado como
verificación de cada sesión) transpila cada test file con esbuild sin
type-check de programa completo — nunca ejecuta `tsc` sobre `src/app/**`.
`next dev` es más permisivo que `next build`. Cada sesión desde F0.1 rastreó
el CONTEO de errores de `tsc --noEmit` como regla de "no aumentar el
baseline", pero nadie investigó QUÉ eran esos errores hasta la auditoría de
documentación de sept 2026 (#6/#7/#8) — el conteo por sí solo escondía que
la mayoría no eran del mismo tipo de bug ni estaban en el mismo lugar.

**Estado final (sept 2026):** `npm run build` **compila limpio, exit code
0** — confirmado dos veces seguidas para descartar un fluke. El camino fue
`fin/page.tsx` → `advisor.ts` → `ai.ts` → `seed-integrity.ts`, cada uno
resuelto de raíz en la misma auditoría (ver #6, #7, y los 2 casts de JSON
de Prisma que se arreglaron de paso al cerrar #7). El baseline de
`tsc --noEmit` bajó de 139 a **95** — y los 95 restantes están **100% en
archivos de test** (ver #8), cero en `src/`. Seguir rastreando este número
en cada fase; **95 es el nuevo baseline**, no 139 ni 101.

**Recomendación:** correr `npm run build` (no solo `vitest run`) antes de
cerrar cualquier sesión futura — ya compila limpio, así que cualquier
regresión futura se detecta de inmediato. Los 95 errores restantes son
puramente de fixtures de test (#8), catalogados y sin afectar la ejecución
real.

---

## 6. `GameOverResult`/`TurnInput`/`DiseaseStateInput` — tipos incompletos o sin declarar — ✅ RESUELTO (auditoría de documentación, sept 2026)

**Descripción:** encontrado al auditar si el proyecto está bien documentado
(a pedido de Antonio) — nadie había desglosado nunca los 139 errores de
`tsc --noEmit` por causa raíz, solo se verificaba que el conteo no subiera.

- `GameOverResult` solo declaraba `finalApproval`/`totalTurns` (el fallback
  de `app/actions/turn.ts` al recargar una partida ya `FINISHED`), pero
  `game-over.ts` (la detección real de fin de partida, las 6 condiciones)
  siempre construye `description`/`regimeType`/`approval`/`corruption`/
  `treasury`/`gdp`, y `perdida_electoral` además `votePercent`/
  `perClassVotes` — ninguno de esos 8 campos estaba declarado. Esto rompía
  la compilación de `game-over.ts` Y de `fin/page.tsx` (que los lee) — el
  error original de KNOWN_ISSUES #5. **Hallazgo adicional:** como
  `approval`/`gdp` pasaron a ser opcionales (la forma fallback no los
  produce), `fin/page.tsx` tenía un bug latente real: `gameOver.approval
  .toFixed(1)` habría explotado en runtime al recargar una partida ya
  terminada. Corregido con fallbacks (`?? gameOver.finalApproval ?? 0`).
- `TurnInput` no declaraba `investigations`/`voteBuyingPartyIds`, usados por
  `turn.ts`, `justicia/page.tsx` y `lib/ai/prompts/advisor.ts` desde antes
  de esta auditoría.
- `types.ts` no compilaba **consigo mismo**: `GameState.diseases`/
  `diseasePrevalences` referencian `DiseaseStateInput`/
  `DiseasePrevalenceStateInput`, dos interfaces que nunca se declararon en
  ningún archivo. Reconstruidas contra el mapeo real de Prisma en
  `app/actions/game.ts`/`turn.ts`.
- `GameOverConfig` (usado solo en `game-over.ts`) tampoco estaba declarado.
- Efecto colateral de declarar `DiseaseStateInput` correctamente: un filtro
  en `health-crises.ts` que antes recibía `any` implícito (por el tipo
  faltante) empezó a fallar con un tipo ahora más estricto — corregido
  ajustando la anotación del callback, sin cambiar la lógica.
- `MinistryState`/`OfficialState` ganaron campos nuevos en sesiones
  anteriores (`producedResources`/`consumedResources`/`healthBudgetSplit`
  en `MinistryState`; `specialty` en `OfficialState`, F4.2) que
  `app/actions/advisor.ts`, `app/actions/ai.ts` y
  `src/lib/engine/candidates.ts` nunca propagaron a sus propios mappers/
  builders de esos tipos — corregidos con el mismo mapeo que ya usa
  `app/actions/game.ts`.

**Archivos:** `src/lib/engine/types.ts` (interfaces nuevas/corregidas),
`src/app/(game)/fin/page.tsx`, `src/app/actions/{advisor,ai}.ts`,
`src/lib/engine/{candidates,health-crises}.ts`.

**Verificación:** `tsc --noEmit` bajó de 139 a 101 errores. `npx vitest run`
850/850 sin cambios (ninguno de estos gaps afectaba la ejecución real, solo
el type-check de programa completo). `eslint` sin advertencias nuevas
(confirmado con `git stash`).

---

## 7. `advisor.ts`/`ai.ts` construían un `GameState` incompleto — ✅ RESUELTO (sept 2026)

**Descripción original:** `loadGameStateWithSnapshot` (`advisor.ts`) y su
equivalente en `ai.ts` declaraban devolver `Promise<GameState | null>`, pero
el objeto que construían solo tenía los ~20 campos que existían cuando se
escribieron — les faltaban `programs`, `resourceStocks`, `regions`,
`diseases`, `diseasePrevalences`, `countries`, `treaties`,
`populationSegments` y ~15 más (todo lo agregado en Fase 3-5).

**Decisión tomada (la opción "correcta", no la mecánica):** en vez de
completar el literal con ~22 defaults arbitrarios, se auditó qué campos
leen realmente `buildAdvisorPrompt` y `buildEventPrompt` (los únicos 2
consumidores) — 23 campos, ninguno de los ~22 que faltaban. Se creó
`AiGameContext` (`src/lib/ai/types.ts`), un `Pick<GameState, ...>` con
exactamente esos 23 campos, y se cambiaron las firmas de
`loadGameStateWithSnapshot`/`loadGameStateForPrompt`/`buildAdvisorPrompt`/
`buildEventPrompt`/`fillIndicatorsFromSnapshot` de `GameState` a
`AiGameContext`. Efecto colateral positivo: destapó que `advisor.ts`
consultaba y mapeaba `senators` de Prisma sin usarlos nunca (ni en el
prompt ni en el valor devuelto) — eliminado, una consulta menos por cada
llamada al asesor.

**De paso, reemplazó 2 tipos muertos:** `EventContext`/`CoverageContext`
(`lib/ai/types.ts`) estaban declarados desde antes pero ninguna función
real los usaba (`buildEventPrompt`/`buildCoveragePrompt` siempre tomaron
`GameState`/parámetros sueltos, no esos tipos) — eliminados al agregar
`AiGameContext` en su lugar.

**También resuelto de paso (misma familia — JSON de Prisma vs interfaz
tipada):** los 2 errores de `src/lib/seed-integrity.ts` (`classAffinity`
necesitaba `Prisma.InputJsonValue` en vez de `Record<string, unknown>`;
`category` de `TradeGood` necesitaba el enum `TradeGoodCategory` de Prisma,
no el `string` de `TradeGoodSeed` — mismo cast que ya usan `game.ts`/
`turn.ts` en la dirección inversa) y el cast de `RegimeMetricsState` desde
JSON en `advisor.ts` (`as unknown as AiGameContext["regimeMetrics"]`).

**Resultado: `npm run build` compila limpio (exit code 0)** — ver #5.

**Archivos:** `src/lib/ai/types.ts` (`AiGameContext` nuevo),
`src/lib/ai/prompts/{advisor,events}.ts`, `src/app/actions/{advisor,ai}.ts`,
`src/lib/seed-integrity.ts`.

**Verificación:** `tsc --noEmit` bajó de 101 a 95 (todos los que quedan son
de test, ver #8). `npx vitest run` 850/850 sin cambios. `eslint` limpio en
los 6 archivos tocados (sin advertencias, ni siquiera preexistentes).

---

## 8. Fixtures de tests desactualizados frente a `MinistryState`/`OfficialState` — ⚠️ PENDIENTE, catalogado (sept 2026)

**Descripción:** los 95 errores restantes de `tsc --noEmit` (100% del
baseline actual — ver #5/#7) están en **archivos de test**
(`tests/engine/*.test.ts`, `tests/ai/*.test.ts` — 24 archivos,
`game-over.test.ts` con 17 es el peor caso), todos con la
MISMA causa raíz que #6 pero en fixtures de test en vez de código de
producción: los helpers `crearMinisterio()`/`crearOficial()` (con distintos
nombres según el archivo) se escribieron antes de que `MinistryState`
ganara `producedResources`/`consumedResources`/`healthBudgetSplit` y
`OfficialState` ganara `specialty` (F4.2), y nunca se actualizaron.

**Por qué no se corrigió en esta auditoría:** son ~24 archivos con sus
propios helpers de fixture (no un registro central) — una corrección real
requeriría tocar cada uno y confirmar que ninguno ya declaraba esos campos
con otro nombre. Mecánico pero grande; **no afecta la ejecución de los
tests** (`npx vitest run` transpila cada archivo con esbuild sin
type-check de programa completo, ver #5) — los 850 tests pasan igual.
Buen candidato para una sesión de limpieza dedicada, no para intercalar
con feature work.

**Cómo verificar el progreso futuro:** `DATABASE_URL="postgresql://x" npx
tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | sed -E 's/\(.*//' |
sort | uniq -c | sort -rn` — agrupa el conteo por archivo, así queda claro
qué helper de fixture falta actualizar en cada uno.

---

## 9. `@ts-nocheck` en la capa de persistencia — decisión de diseño, ahora documentada (encontrado en auditoría, sept 2026)

**Descripción:** `src/app/actions/{game,turn,decisions,seed-game}.ts` y
`prisma/seed.ts` (5 archivos) llevan `// @ts-nocheck` desde antes de esta
sesión, cada uno con su propio comentario explicando por qué: *"Capa de
persistencia: mapeo entre tipos planos del motor y Prisma 7. Los tipos
estrictos de JSON/enums de Prisma 7 son incompatibles con objetos planos"*.
**No es un descuido** — es una decisión de diseño deliberada y ya
auto-documentada inline, pero invisible en cualquier doc de nivel proyecto
hasta ahora (ni `AGENTS.md` ni este archivo la mencionaban). El motor
(`src/lib/engine/*`) sí está completamente tipado.

**Por qué importa documentarlo:** el conteo de `tsc --noEmit` (95, ver
#5/#6/#7/#8) **no incluye ningún error de estos 5 archivos** — están
completamente fuera del type-check. `advisor.ts`/`ai.ts` (mismo directorio,
también mapean Prisma → tipos planos) deliberadamente NO tienen
`@ts-nocheck` — y de hecho SÍ se mantuvieron estrictos a propósito: el
drift que tenían (#7) se corrigió en vez de silenciarse, confirmando que
la ausencia de `@ts-nocheck` ahí es intencional, no un olvido. No se
resolvió en esta auditoría retirar `@ts-nocheck` de los 5 archivos
centrales (probablemente destaparía una cantidad grande de errores nuevos,
del mismo tipo que #6-#8 pero nunca antes contados) — sigue siendo una
decisión de diseño válida, ahora solo documentada.

**Acción tomada:** ninguna en el código — se agregó una referencia en
`AGENTS.md` (sección "Documentos complementarios") señalando que la capa
`app/actions/*.ts` de persistencia usa `@ts-nocheck` deliberadamente y por
qué, para que la próxima sesión no lo confunda con deuda técnica al
encontrarlo.

---

## 10. `react-hooks/static-components` — componentes definidos dentro del render — ⚠️ PENDIENTE, catalogado (sept 2026)

**Descripción:** `npx eslint .` (corrida completa del repo, nunca antes
ejecutada como parte de la rutina de verificación — cada fase solo compara
los archivos tocados contra un baseline de `git stash`, nunca el repo
entero) reporta 19 errores de `react-hooks/static-components` en
`src/app/(game)/reportes/page.tsx` y `src/components/game/media-card.tsx`:
componentes de React definidos **dentro** del cuerpo de otro componente
(recreados en cada render, lo que puede causar remonts innecesarios o
pérdida de estado local de esos sub-componentes). Patrón real de bug de
performance/correctness, no solo estilo — los `Bar`/`StatCell` de las
páginas nuevas de esta sesión (`relaciones-exteriores`, `infraestructura`)
se definieron a propósito a nivel de módulo, evitando este problema.

**Por qué no se corrigió en esta auditoría:** son 2 archivos preexistentes
no relacionados con el trabajo de esta sesión; la corrección (mover los
componentes internos a nivel de módulo) es mecánica pero requiere revisar
qué props necesitan en cada caso — se cataloga para una sesión de limpieza
dedicada en vez de mezclarla con esta auditoría.

**Hallazgo relacionado:** la corrida completa de `eslint .` también reveló
71 errores preexistentes de `no-explicit-any` (concentrados en
`app/actions/game.ts`, `lib/engine/programs.ts` y
`tests/engine/health-crises.test.ts`) y 5 de `ban-ts-comment` (los mismos 5
archivos de `@ts-nocheck` del ítem #9) — ninguno nuevo de esta sesión
(confirmado: son los mismos 3 archivos de siempre, no archivos tocados en
ninguna fase reciente). **Recomendación:** agregar `npx eslint .`
(repo completo, no solo archivos tocados) a la rutina de cierre de fase,
al menos ocasionalmente — el diff-contra-`git-stash` por archivo nunca iba
a detectar esto porque ningún phase tocó estos 3 archivos.

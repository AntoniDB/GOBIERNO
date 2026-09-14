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
de Prisma que se arreglaron de paso al cerrar #7). Con #8 también resuelto,
**`tsc --noEmit` da 0 errores en todo el proyecto** (era 139 al iniciar
esta auditoría). **El nuevo baseline es 0** — cualquier error de `tsc` a
partir de ahora es una regresión real, no ruido histórico que tolerar.

**Recomendación:** correr `npm run build` Y `tsc --noEmit` (no solo
`vitest run`) antes de cerrar cualquier sesión futura — ambos compilan
limpio ahora, así que cualquier regresión futura (en `src/` o en tests) se
detecta de inmediato, sin tener que decidir primero si un error nuevo es
"parte del ruido de siempre".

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

## 8. Fixtures de tests desactualizados frente a `MinistryState`/`OfficialState` — ✅ RESUELTO (sept 2026)

**Descripción original:** los 95 errores restantes de `tsc --noEmit` (100%
del baseline en ese momento — ver #5/#7) estaban en **archivos de test**
(`tests/engine/*.test.ts`, `tests/ai/*.test.ts` — 24 archivos,
`game-over.test.ts` con 17 el peor caso), con dos causas raíz reales (no
una sola como se pensó al catalogar el ítem):

1. La misma que #6 pero en fixtures: `MinistryState` ganó
   `producedResources`/`consumedResources`/`healthBudgetSplit` y
   `OfficialState` ganó `specialty` (F4.2), y los ~24 helpers locales
   (`crearMinisterio()`/`crearOficial()`, nombres distintos por archivo, sin
   registro central) nunca se actualizaron.
2. **`GameState` mismo creció mucho más de lo que #6/#8 asumían** —
   `programs`, `resourceStocks`, `regions`, `diseases`,
   `diseasePrevalences`, `countries`, `treaties`, `populationSegments` y
   ~12 más se agregaron en Fase 3-5 y varios fixtures antiguos (algunos de
   antes de F3.1) nunca los incorporaron. Un par de errores sueltos más:
   un `ActiveLawState` con `key` en vez de `lawKey`, dos `MediaState` con
   `ideologicalAffinity` como string categórico (`"CENTER"`) en vez de
   `Ideology` — resabios de un formato anterior al que existe hoy — y un
   `beforeEach` sin importar en `tests/ai/generator.test.ts`.

**Corrección:** los ~24 archivos, campo por campo, verificando con
`tsc --noEmit` después de cada uno. La mayoría se resolvió con 2
inserciones sistemáticas (los 3 campos de `MinistryState`, el 1 de
`OfficialState`) más, donde hacía falta, los ~20 campos de crecimiento de
`GameState` con valores por defecto vacíos/cero — **solo los que
realmente faltaban en cada archivo**, no un bloque ciego.

**Error real cometido y corregido en el camino (documentado por
transparencia):** el primer intento de automatizar la detección de "qué
campos ya están presentes" usó `new RegExp(`\b${key}:`)` — pero `\b`
dentro de un STRING de JS (no un literal de regex) es el carácter de
backspace, no un ancla de límite de palabra, así que la detección de
presencia nunca funcionó y el script insertó los 20 campos en TODOS los
archivos sin importar si ya existían. En 5 archivos con datos reales de
`regions`/`diseases` ya declarados (`health-3a-integration.test.ts` y
otros 4), esto creó **claves duplicadas dentro del mismo literal** —
JS/TS se queda con la ÚLTIMA, así que los datos reales quedaron
silenciosamente tapados por arrays vacíos, rompiendo 8 tests. Detectado
de inmediato al correr `npx vitest run` después del cambio (nunca se
comiteó el estado roto) — revertidos esos 5 archivos con `git checkout` y
rehechos con una versión corregida del script (`indexOf` en vez de
regex). Lección: para detección de "ya existe" en texto, un `.includes()`
simple es más seguro que una regex con escapes en un string de JS.

**Resultado: `tsc --noEmit` da 0 errores en todo el proyecto** — bajó de
95 a 0. Es la primera vez documentada que esto pasa. Sumado a #5/#7/#10,
`npm run build`, `npx eslint .` (76 problemas, todos catalogados en #9/#10
como intencionales o pendientes de otra sesión) y ahora `tsc --noEmit`
están los 3 en su mejor estado documentado del proyecto.

**Verificación:** `npx vitest run` 850/850 en verde en cada paso
intermedio (nunca se avanzó al siguiente archivo con tests rotos).
`npm run build` sigue compilando limpio. `eslint` sin cambios (76,
ninguno nuevo).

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

**Por qué importa documentarlo:** el conteo de `tsc --noEmit` (0 desde que
se cerró #8, ver #5/#6/#7/#8) **no incluye ningún error de estos 5
archivos** — están completamente fuera del type-check. `advisor.ts`/`ai.ts` (mismo directorio,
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

## 10. `react-hooks/static-components` — componentes definidos dentro del render — ✅ RESUELTO (sept 2026)

**Descripción original:** `npx eslint .` (corrida completa del repo, nunca
antes ejecutada como parte de la rutina de verificación — cada fase solo
compara los archivos tocados contra un baseline de `git stash`, nunca el
repo entero) reportaba 19 errores de `react-hooks/static-components` en
`src/app/(game)/reportes/page.tsx` y `src/components/game/media-card.tsx`:
componentes de React definidos **dentro** del cuerpo de otro componente
(recreados en cada render, lo que puede causar remounts innecesarios o
pérdida de estado local de esos sub-componentes). Patrón real de bug de
performance/correctness, no solo estilo — los `Bar`/`StatCell` de las
páginas nuevas de esta sesión (`relaciones-exteriores`, `infraestructura`)
se definieron a propósito a nivel de módulo, evitando este problema.

**Corrección:**
- `reportes/page.tsx`: `ChartCard` (no cerraba sobre nada del componente,
  solo envolvía `children`) movido tal cual a nivel de módulo.
- `media-card.tsx`: `Btn` cerraba sobre `medium`/`currentAction`/
  `setMediaAction` del componente padre — movido a nivel de módulo
  recibiendo `active`/`onClick` ya resueltos como props en vez de cerrar
  sobre el estado del padre. Los 5 call-sites (`<Btn action="..." .../>`)
  pasaron a un helper `actionButton(action, label, danger?)` que construye
  esos props — el helper en sí es una función normal (minúscula, invocada
  como `{actionButton(...)}`, no como JSX `<ActionButton />`), así que no
  vuelve a caer en la misma regla.

**Verificación:** los 19 errores desaparecieron (`eslint .` completo bajó
de 95 a 76 problemas — exactamente los 19 de menos). `npx vitest run`
850/850 sin cambios. `tsc --noEmit` sin cambio (95, ver #5/#8 — este ítem
era puramente de `eslint`, no de `tsc`). `npm run build` sigue compilando
limpio (ver #5/#7).

**Hallazgo relacionado, aún pendiente:** la corrida completa de `eslint .`
también reveló 71 errores preexistentes de `no-explicit-any` (concentrados
en `app/actions/game.ts`, `lib/engine/programs.ts` y
`tests/engine/health-crises.test.ts`) y 5 de `ban-ts-comment` (los mismos 5
archivos de `@ts-nocheck` del ítem #9, un falso positivo — ver #9, no se
van a quitar) — ninguno nuevo de esta sesión, ninguno relacionado con este
ítem, no corregidos (los `any` requerirían tipar cada caso, criterio caso
por caso, no una limpieza mecánica). `eslint .` completo queda en 76
problemas tras resolver este ítem. **Recomendación:** agregar `npx eslint .`
(repo completo, no solo archivos tocados) a la rutina de cierre de fase,
al menos ocasionalmente — el diff-contra-`git-stash` por archivo nunca iba
a detectar esto porque ningún phase tocó estos 3 archivos.

---

## 11. 5 componentes muertos en `src/components/game/` — ✅ RESUELTO (sept 2026)

**Descripción:** al construir la vista `/relaciones-exteriores`
(sept 2026) y luego `/infraestructura`, se agregaron sus links de
navegación a `src/components/game/sidebar.tsx` — pero ese componente
**no lo importa nadie**. El layout real (`src/app/(game)/layout.tsx`) usa
`GameShell` (`game-shell.tsx`), que renderiza su propia navegación inline
con un array `NAV_ITEMS` separado y NO tiene ni tuvo nunca un import de
`sidebar.tsx`. Confirmado con `grep` (cero resultados en todo `src/app`,
sin imports dinámicos). `sidebar.tsx` databa de "sesión 2/3" — quedó
huérfano desde que `game-shell.tsx` lo reemplazó con su propia
navegación inline en la sesión de "Rediseño GOV.OS Arkon" (mucho antes de
esta auditoría), y nadie lo borró.

**Consecuencia real:** los links a `/relaciones-exteriores` e
`/infraestructura` — ambas vistas terminadas y funcionando — **nunca
aparecieron en la navegación real de la app**, solo en un componente
fantasma. Las páginas seguían siendo accesibles por URL directa, pero
invisibles para cualquiera navegando desde el menú.

**Corrección:** agregados ambos links a `NAV_ITEMS` en `game-shell.tsx`
(los que sí se renderizan) y borrado `sidebar.tsx` (dead code confirmado,
mismo criterio que el ítem #3 de este archivo).

**Cómo se detectó:** al implementar F6.1 (tutorial guiado), se leyó
`game-shell.tsx` para enganchar el tutorial ahí y se notó que su
`NAV_ITEMS` no coincidía con `sidebar.tsx` — ninguna verificación previa
había comprobado que los links agregados fueran realmente visibles en la
app corriendo (imposible en este entorno sin base de datos/navegador; el
ritual de verificación de cada sesión se limitó a `tsc`/`eslint`/tests,
que no detectan un componente huérfano).

**Segundo hallazgo, mismo patrón (encontrado al implementar F6.2 — avance
automático):** `src/components/game/hud.tsx` (una barra superior con
Tailwind/shadcn, botón "Avanzar" propio) y
`src/components/game/advance-button.tsx` (el botón que importaba, con su
propio guard `useRef`) — **tampoco los importa nadie.** `game-shell.tsx`
tiene su PROPIA implementación del botón "AVANZAR" inline (con su propio
`handleAdvance`, sin `useRef` — se apoya solo en `disabled={isLoading}` y
en las defensas del servidor: `INSERT ... ON CONFLICT` + idempotencia
`===`, documentadas en `ISSUES.md`). Mismo origen que `sidebar.tsx`: ambos
quedaron huérfanos del "Rediseño GOV.OS Arkon", nunca se borraron.
Confirmado con `grep` en todo `src/` (cero imports reales — el único
"match" de `advance-button` fuera de `hud.tsx` es un comentario en
`pending-decision-modal.tsx`, no un import).

**Corrección:** borrados `hud.tsx` y `advance-button.tsx` (dead code
confirmado). No hubo consecuencia funcional esta vez (a diferencia de
`sidebar.tsx`) porque ninguna ruta real dependía de ellos — puro
mantenimiento antes de que alguien vuelva a editarlos por error pensando
que son el componente activo (como pasó con `sidebar.tsx`).

**Tercer y cuarto hallazgo, misma sesión — se hizo la pasada dedicada:**
tras el segundo hallazgo (`hud.tsx`/`advance-button.tsx`) se corrió un
barrido rápido de todo `src/components/` buscando archivos que ningún
otro archivo importa. Primer intento con un script ingenuo (grep por
`"@/components/.../archivo"` exacto) dio **falsos positivos** —
`law-proposal-modal.tsx`, `program-launch-modal.tsx`,
`create-organism.tsx`, `investigation-order.tsx` SÍ se usan, solo que con
import relativo (`"./archivo"`) en vez del alias `@/...` — el script no
los detectaba. Repetido buscando el nombre exportado en cualquier estilo
de import, confirmó 2 huérfanos reales:

- `approval-breakdown.tsx` (`ApprovalBreakdown`) y `event-feed.tsx`
  (`EventFeed`) — mismo patrón que los 3 anteriores: Tailwind/shadcn
  (`Card`/`Badge`/`ScrollArea`), no la convención brutalista inline-style
  de las páginas activas, mismo origen pre-"Rediseño GOV.OS Arkon".
  `event-feed.tsx` importaba `ai-narrative.tsx` — verificado que ESE sí
  se usa desde `medios/page.tsx` (una página real), así que borrar
  `event-feed.tsx` no dejó un huérfano en cascada.
- Se revisó también `src/components/ui/*` (shadcn) — 3 primitivos sin uso
  (`avatar`, `breadcrumb`, `tabs`), pero esos NO se tocan: son parte del
  kit de shadcn instalado completo, no código de aplicación huérfano: es
  normal y esperable tener primitivos de UI sin usar.

**Corrección:** borrados los 5 en total: `sidebar.tsx`, `hud.tsx`,
`advance-button.tsx`, `approval-breakdown.tsx`, `event-feed.tsx`.

**Lección para la próxima vez que se sospeche código muerto:** verificar
presencia del import por NOMBRE EXPORTADO (`grep "ComponentName\b"`), no
por ruta de import — los imports relativos (`"./archivo"`) no incluyen el
path completo y dan falsos positivos de "huérfano" si se busca por ruta.

**Verificación (los 5 borrados):** `npx vitest run` 876/876 sin cambios,
`tsc --noEmit` en 0 (se mantiene), `eslint` sin advertencias nuevas,
`npm run build` compila limpio (se mantiene).

**Hallazgo relacionado, aún pendiente (no de este ítem):** la corrida
completa de `eslint .` también reveló 71 errores preexistentes de
`no-explicit-any` (concentrados en `app/actions/game.ts`,
`lib/engine/programs.ts` y `tests/engine/health-crises.test.ts`) y 5 de
`ban-ts-comment` (los mismos 5 archivos de `@ts-nocheck` del ítem #9, un
falso positivo — ver #9, no se van a quitar) — ninguno nuevo de esta
sesión, ninguno relacionado con código muerto, no corregidos (los `any`
requerirían tipar cada caso, criterio caso por caso, no una limpieza
mecánica). `eslint .` completo queda en 76 problemas. **Recomendación:**
agregar `npx eslint .` (repo completo, no solo archivos tocados) a la
rutina de cierre de fase, al menos ocasionalmente.

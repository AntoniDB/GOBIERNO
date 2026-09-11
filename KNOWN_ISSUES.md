# KNOWN_ISSUES.md — Problemas conocidos y deuda técnica

---

## 1. Corrupción en snapshot (post-judicial) vs regimeType (pre-judicial)

**Descripción:** Hay una divergencia entre el valor de corrupción que se usa para clasificar el tipo de régimen y el que se persiste en el snapshot histórico.

- **`snapshot.ts:57`**: `calculateGlobalCorruption(state.officials)` — se ejecuta en el PASO 14, *después* de que los casos judiciales (PASO 9: `advanceJudicialCases`) modifican la corrupción de officials condenados. El snapshot guarda la corrupción **post-judicial**.
- **`regime.ts:60-65`**: `classifyRegime` recibe `corruption` desde `turn.ts:710` donde se calculó en el PASO 7, *antes* de que los casos judiciales modifiquen officials. La clasificación de régimen usa corrupción **pre-judicial**.

**Impacto:** En la práctica es mínimo porque los casos judiciales rara vez modifican la corrupción de suficientes officials como para cambiar la clasificación de régimen en un solo turno. El delta típico es <1 punto de corrupción global. Además, al turno siguiente la corrupción post-judicial ya está sincronizada vía `updateOfficialCorruption` (PASO 6) y todo converge.

**No es urgente porque:**
- Lleva sin causar problemas visibles desde la Sesión 4 (marzo 2025)
- El impacto numérico es marginal (<1% de corrupción global)
- La clasificación de régimen usa thresholds amplios (20, 35, 55, 70) que amortiguan pequeñas variaciones

**Sesión futura para resolverlo:** cuando se profundice el Ministerio de Justicia (Sesión Justicia-2 o similar), donde los casos judiciales van a tener más impacto sistémico. En ese momento, el orden de los pasos del motor debería reorganizarse para que la corrupción usada en `classifyRegime` sea coherente con la del snapshot.

**Archivos y líneas:**
- `src/lib/engine/turn.ts:624` — PASO 7: `calculateGlobalCorruption`
- `src/lib/engine/turn.ts:710` — PASO 10: `classifyRegime` usa variable local del PASO 7
- `src/lib/engine/turn.ts:654` — PASO 9: `advanceJudicialCases` modifica officials después del PASO 7
- `src/lib/engine/snapshot.ts:57` — PASO 14: recalcula corrupción con officials ya modificados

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

## 3. Componente IndicatorCards muerto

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

## 5. `npm run build` falla — el type-check de la app lleva roto varias sesiones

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
- ⚠️ **Sin resolver, encontrado pero NO corregido en F0.1** (fuera de su
  alcance): `src/app/(game)/fin/page.tsx:120` usa `gameOver.description`,
  pero el tipo `GameOverResult` no declara ese campo. Es el único error que
  `npm run build` sigue reportando tras F0.1.

**Por qué nadie lo notó:** `npx vitest run` (usado como verificación de cada
sesión) transpila cada test file con esbuild sin type-check de programa
completo — nunca ejecuta `tsc` sobre `src/app/**`. `next dev` es más
permisivo que `next build`. Ninguna sesión documentada corrió `npm run build`
antes de esta.

**Recomendación:** correr `npm run build` (no solo `vitest run`) antes de
cerrar cualquier sesión futura, y revisar si hay más discrepancias de tipos
acumuladas en `src/app/**` — esta puede no ser la única.

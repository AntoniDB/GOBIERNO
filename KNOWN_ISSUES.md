# KNOWN_ISSUES.md — Problemas conocidos y deuda técnica

---

## 1. ~~Corrupción en snapshot (post-judicial) vs regimeType (pre-judicial)~~ — RESUELTO

**Estado:** Ya no existe. Revisado en 2026-09-27: en el código actual, `classifyRegime`
solo se invoca una vez, dentro de `createMonthSnapshot` (`snapshot.ts:60`), que corre
en el PASO 14 de `turn.ts` — después de que `advanceJudicialCases` (PASO 9) ya modificó
la corrupción de los officials. `regimeType` y `corruption` del snapshot leen por lo
tanto el mismo valor post-judicial, calculado en el mismo paso. El `classifyRegime`
que este documento describía llamándose desde el PASO 7/10 con una variable
pre-judicial ya no existe: en algún refactor posterior a este documento, la llamada
se centralizó en `snapshot.ts` y quedó como código muerto la variable
`globalCorruption` del PASO 7 y el import de `classifyRegime` en `turn.ts` (ninguno
se usaba). Ambos se eliminaron en este commit.

**Archivos modificados:**
- `src/lib/engine/turn.ts` — eliminado PASO 7 (`globalCorruption` sin uso) y los
  imports muertos de `calculateGlobalCorruption` y `classifyRegime`.

---

## 2. ~~Backfill de nuevas entidades para partidas existentes~~ — RESUELTO

**Problema original:** cada sesión que agregaba entidades por partida (enfermedades, bienes de comercio) dejaba las partidas existentes sin esos registros hasta correr un script manual, y el catálogo estaba copiado en 4 lugares (`seed-game.ts`, 2 scripts de backfill y `engine/trade.ts`).

**Solución:** patrón `ensureSeedIntegrity`, que repone lo que falte al cargar la partida.
- `src/lib/seed-catalogs.ts` — única fuente de verdad de los catálogos (`DISEASE_CATALOG`, `TRADE_GOOD_CATALOG`). Lo usan la creación de partidas, el motor y la reparación.
- `src/lib/seed-integrity.ts` — `ensureSeedIntegrity(prisma, gameId)`. Un solo `count` por carga; solo si algo falta abre una transacción con advisory lock por partida (re-chequea dentro del lock, así cargas concurrentes no duplican). Idempotente, no pisa datos existentes y nunca lanza (si falla, registra el error y la partida carga igual).
- Se invoca desde `getGameState` (`actions/game.ts`) y `advanceMonth` (`actions/turn.ts`).
- Se eliminaron `scripts/backfill-diseases.ts` y `scripts/backfill-trade-data.ts`.

**Cómo agregar una entidad nueva por partida (Educación-1, Defensa-1, ...):**
1. Agregar su catálogo a `seed-catalogs.ts` y usarlo en `createInitialGame`.
2. Agregar un `SeedStep` a `SEED_STEPS` en `seed-integrity.ts` (`isMissing` con conteos + `fill` idempotente) y su conteo en `findMissingSteps`.

**Limitación conocida:** repone entidades *ausentes*; no corrige valores de entidades ya existentes (si cambia un parámetro del catálogo, las partidas viejas conservan el suyo). Si hiciera falta, sería una migración de datos explícita.

**Verificación:** tests en `tests/persistence/seed-integrity.test.ts` y prueba manual contra Postgres 16 real (partida con 10/14 enfermedades y sin comercio + 8 cargas concurrentes → 1 sola repara, 14 enfermedades/14 prevalencias/2 bienes/2 flujos sin duplicados; segunda pasada no hace nada; partida nueva no requiere reparación).

---

## 3. ~~Componente IndicatorCards muerto~~ — RESUELTO

**Estado:** Eliminado en `77bad4e` (comprobado: el archivo no existe y nada lo referencia). El componente `src/components/game/indicator-cards.tsx` existía pero nunca fue importado ni renderizado en el dashboard. El dashboard usa sus propias tarjetas inline (`MiniIndicatorCard`, `IndicatorCard`). Si en el futuro se decide unificar la UI de indicadores, este componente puede resucitarse desde el historial de git.

---

## 4. ~~Costos fijos en USD no escalan con población~~ — RESUELTO

**Causa de fondo (descubierta al atacarlo):** los presets (25M–80M de habitantes)
no se aplicaban desde `98ac4e8`, así que toda partida corría a 10M/1.000M y el
balance "calibrado a 10M" era un efecto de ese bug, no una decisión. Ver
`ISSUES.md` Incidencia #3. Restaurado en este cambio.

**Resuelto — se escalan por población** (`scaleCost` en `engine/cost-scale.ts`,
referencia `BALANCE.COST_REFERENCE_POPULATION` = 10M; con 10M el factor es 1, así
que las partidas existentes no cambian):
- Programas de Salud-3A (`PROGRAM_*_COST`), hospitales (`HOSPITAL_COSTS`) e investigación (`MEDICAL_RESEARCH_COST`)
- Contratación de candidatos (`candidateHireCost`, compartido por motor y UI)
- Compra de afinidad mediática (`MEDIA_BUY_AFFINITY_COST`)

Fórmula: `costo = costoBase × población / 10M`. Mantiene constante el peso del costo
respecto del ingreso mensual (`45 × población`). Los valores de `balance.ts` son
costos BASE (a 10M).

**Resuelto — leyes y organismos** (referencia propia, `BALANCE.LAW_COST_REFERENCE_POPULATION` = 50M):
los costos de leyes y organismos **no** se calibraron a 10M: el catálogo se escribió el
21-22/06/2026, cuando los presets sí se aplicaban (25M–80M). A 10M pesaban 100%–200% del
ingreso solo por el bug de los presets. Se toma 50M (preset `estable_democratico`; media de
los presets ≈ 47M) como la población para la que los valores del catálogo son "el costo
real": la ley mediana (400M/mes) pesa ≈18% del ingreso y la más cara (900M) ≈40%. Es una
decisión de balance y es un solo número: subirlo abarata todas las leyes y organismos.
- **Leyes**: el motor cobra `effectsJson.monthlyCost × población / 50M` (`economy.ts`,
  `scaleLawCost`). El catálogo en la DB no se modifica (se escala al cobrar). La UI
  (`law-catalog.tsx`, `active-laws.tsx`) muestra el costo escalado y reemplaza el badge
  crudo `monthlyCost: +400000000` por "Costo/mes: M$ X".
- **Organismos**: la Contraloría sembrada se escala a la población del preset
  (`seed-game.ts`) y el slider de `create-organism.tsx` escala su rango (M$ 50–500 a 50M).
  El monto se guarda ya escalado, así que **los organismos de partidas existentes no cambian**.
- Efecto en partidas existentes (que corren a 10M por el bug de los presets): sus leyes
  activas pasan a costar 1/5 de lo que costaban (ahora pesan lo mismo que en un país de 50M).

**Sigue sin escalar, a propósito:** `BASE_SALARY_PER_MINISTER` (un sueldo no depende del
tamaño del país) y la capacidad hospitalaria (ver #5).

**Archivos:** `src/lib/engine/cost-scale.ts`, `src/lib/balance.ts`, `programs.ts`,
`long-running-decisions.ts`, `candidates.ts`, `turn.ts` (compra de afinidad y contratación),
`program-launch-modal.tsx` y `candidates-panel.tsx` (UI muestra el costo escalado), `economy.ts`, `seed-game.ts`,
`law-catalog.tsx`, `active-laws.tsx`, `create-organism.tsx`.

---

## 5. ~~Colapso hospitalario saturado siempre (calibración)~~ — RESUELTO

**Problema original:** `detectHospitalCollapse` comparaba `población_región × sickRate% × 8%` con las camas
de la región. Con `sickRate ≈ 40%` (incluye crónicas y salud mental) la saturación era de 50× a 1.600×
el umbral (`COLLAPSE_SATURATION_THRESHOLD` = 1,5), capada en severidad 100, y las camas de los presets
no escalaban con la población. El evento `HOSPITAL_COLLAPSE` se disparaba sin parar en cualquier partida
(medido antes del cambio: 5–6 colapsos en 8 meses en los 4 presets) con su penalización de aprobación y
de mortalidad, sin responder a las decisiones del jugador.

**Solución:**
- `engine/hospital-capacity.ts` (nuevo) centraliza `regionBeds`, `regionBedDemand` y `regionSaturation`.
  El detector de colapso y la mortalidad por saturación (`calculateNationalSaturationMortality`) usan las
  mismas funciones, de modo que ya no pueden desalinearse.
- Demanda = población de la región × `sickRate%` × `BALANCE.HOSPITALIZATION_SHARE` (0,0005). Las camas
  están en "unidades de juego" (~160× menos que las reales), así que la fracción hospitalizada es una
  unidad abstracta calibrada con `sickRate ≈ 49%` (valor 0,00042; la primera versión usaba 41 % → 0,0005, que no era
  el sickRate real de una partida nueva, ver #11): red inicial estable 0,3–1,2; pobre/crisis 1,4–3,2 en
  regiones rurales; post-conflicto hasta 10.
- Las camas, establecimientos y costo operativo de cada preset se escalan con la población
  (`scaleHealthNetwork`, referencia 10M `HEALTH_NETWORK_REFERENCE_POPULATION`), igual que los demás
  costos (#4). Construir un hospital añade camas escaladas por la misma razón.

**Verificación (Postgres real, 4 presets × 12 turnos, tras corregir #11):** colapsos 0/6/6/9 (estable/pobre/
crisis/post-conflicto): las regiones rurales de los presets pobres siguen saturadas por diseño y el jugador las
alivia construyendo hospitales. Antes del cambio eran 6/6/6/5 en solo 8 turnos. 24 tests nuevos o reescritos (módulo, escalado, calibración por
preset, colapso estable = 0 en 12 meses y post-conflicto sí colapsa, construir hospitales alivia).

**Limitaciones:**
- Las partidas ya creadas se migran al cargarlas (backfill, ver #15).
- `HOSPITALIZATION_SHARE` es una calibración de diseño, no un dato real.
- El hallazgo de que el `sickRate` partía en ~4 % y subía ~3 pts/mes (preexistente) se corrigió en #11.

---

## 6. ~~LRD: el costo mensual lo define el cliente~~ — RESUELTO

**Problema original:** `newLongRunningDecisions` y `newPrograms` llegaban con `name`, `totalMonths`
y `monthlyCost` (y `effectOnCompletion`) definidos por el navegador, y el motor los usaba tal cual.
Un cliente manipulado podía abaratar o acortar una obra, o enviar un costo **negativo** (el motor
resta `totalCost` del tesoro cada mes, así que sumaba dinero). Lo mismo con el presupuesto de un
organismo nuevo.

**Solución — el cliente solo elige tipo y parámetros; el motor decide el resto:**
- `buildDecision` / `createNewDecisions` (`long-running-decisions.ts`): `HOSPITAL_CONSTRUCTION`
  `{regionId, level}` y `MEDICAL_RESEARCH` `{diseaseIds}` (1–2). Nombre, duración y costo salen de
  `BALANCE` y del estado (costo escalado por población); los parámetros se reconstruyen desde el
  estado. Se rechazan tipos desconocidos (incluido `OBRA_DE_PRUEBA`, que quedó solo como no-op
  interno), niveles inválidos, regiones/enfermedades inexistentes y más de 2 enfermedades.
- `createNewPrograms` (`programs.ts`): el costo siempre es `defaultCostFor`; la vacunación exige una
  enfermedad existente con vacuna y toma el nombre del estado.
- Presupuesto de organismos: `clampOrganismBudget` lo acota al rango `[50M, 500M]` escalado por
  población (`ORGANISM_BUDGET_MIN/MAX`); el slider de la UI usa el mismo rango.
- Lo rechazado se descarta y el jugador recibe una notificación ("Decisión/Programa rechazado").
- API honesta: `TurnInput` ya no tiene `name`/`totalMonths`/`monthlyCost`/`effectOnCompletion`;
  el store envía `startLongRunningDecision(type, parameters)` y `startProgram(type, parameters)`;
  se eliminaron `buildHospitalConstructionInput` y `buildMedicalResearchInput`.
- `effectOnCompletion` se guardaba pero ningún código lo leía; ahora siempre es `{}`.

**Verificación:** tests unitarios y de `processTurn` (con mutación comprobada) y prueba de punta a
punta contra Postgres 16 real con un cliente hostil (costo −9e12, 1 mes, región inexistente, tipo
`OBRA_DE_PRUEBA`, vacuna inexistente, presupuesto −5e12): en la base quedó la obra a 64M × 24 meses,
el programa a 24M, el organismo a 80M y 3 rechazos avisados.

---

## 7. ~~Leyes con costo que nunca se cobra~~ — RESUELTO

**Problema original:** `LawCatalog.cost` solo se mostraba en la UI; el motor cobraba únicamente
`effectsJson.monthlyCost`. De las 43 leyes, 17 mostraban un costo que nunca se cobraba
(`salud-universal` 1.000M, `educacion-publica-gratuita` 800M…) y 3 con `cost` negativo
(`privatizacion-empresas`, `reforma-afp`, `extincion-dominio`) nunca daban dinero.

**Decisión (diseño):** `cost` es un **costo único al promulgar**; negativo = ingreso único.
- Las leyes con `monthlyCost` (20) **no** tienen costo único: en todo el catálogo su `cost`
  repite el monto mensual (hay un test que lo garantiza), así que cobrarlo también sería
  contar el gasto dos veces. Siguen cobrándose cada mes como antes.
- El costo se escala por población con la misma referencia que el resto de leyes (50M).

**Implementación:** `lawCostProfile` y `resolveLawEnactments` (`engine/economy.ts`, puras y
con tests). El cobro ocurre en `advanceMonth` (`actions/turn.ts`) justo después de la
votación del Senado, que se resuelve fuera del motor: se ajusta `newState.treasury` y
`monthSnapshot.treasury` (el snapshot es la base del turno siguiente) y se emite una
notificación "Costo/Ingreso por promulgación". La UI muestra "M$ X/mes", "M$ X (único)"
o "INGRESO M$ X", y el modal de propuesta avisa si el tesoro no alcanza.

**Política de fondos insuficientes:** la ley se promulga igual y el tesoro puede quedar
negativo (igual que ya ocurre con los déficits: `calculateTreasury` no recorta a 0). Si se
prefiere bloquear la promulgación sin fondos, hay que decidir qué pasa con la propuesta ya
votada.

**Guard contra duplicados (corrige un bug previo):** `ActiveLaw` no tiene restricción de
unicidad y el motor auto-propone `estado-emergencia` en cada brote; una ley ya vigente que
se volvía a aprobar se duplicaba. Ahora una ley vigente (o repetida en el mismo turno) no se
vuelve a promulgar, ni a cobrar, ni a duplicar.

**Nota:** `abenomics` define además `effectsJson.treasury: -1.000M`, que ningún código aplica.
Se deja como dato muerto a propósito: su `cost` (1.000M) ya se cobra como costo único, y
aplicar también ese efecto lo contaría dos veces.

**Verificación:** tests en `tests/engine/cost-scale.test.ts` y prueba de punta a punta contra
Postgres 16 real con dos partidas idénticas (control vs. ley aprobada): la diferencia de tesoro
coincide exactamente con el costo escalado (gasto de 800M, ingreso de 3.200M a 80M, 0 para leyes
con costo mensual o sin costo), el snapshot persistido lo refleja y la re-aprobación no duplica.

---

## 8. ~~Déficit estructural desde el primer turno~~ — RESUELTO

**Problema original:** los 8 ministerios iniciales sumaban exactamente 100% del ingreso, así que
cualquier gasto fijo (la Contraloría sembrada pesa el 6,7% del ingreso en todos los presets, más los
sueldos) producía déficit desde el turno 1: −75M a −240M al mes según el preset, con tesoros de
500M a 8.000M (el preset `crisis_economica`, con 500M, se quedaba sin fondos en ~5 meses sin tocar
nada). Además la UI definía "Restante" y "Déficit" contra el 100% de los ministerios e ignoraba los
gastos fijos, así que el 100% que mostraba no era el equilibrio real.

**Solución:**
- `initialMinistryBudgetTotal(población, funcionarios)` (`game-factory.ts`) calcula la suma de los
  presupuestos iniciales como `100% − gastos fijos de arranque / ingreso` (93,3% en todos los presets,
  porque la Contraloría escala con la población) y `generateMinistries(total)` reparte ese total entre
  los 8 ministerios en décimas, por el método del mayor resto y con los mismos pesos relativos. Se
  redondea hacia abajo, así que el balance inicial es 0 o un superávit de menos de 0,1% del ingreso.
- `calculateCommittedSpending[Percent]` (`economy.ts`): gasto comprometido fuera de los ministerios
  (salarios, organismos, leyes, sub-decisiones, obras y programas en curso, importaciones activas).
  `calculateExpenses` se refactorizó para exponer ese gasto fijo sin cambiar su resultado.
- UI (`budget-slider.tsx`, `ministerios/page.tsx`): "Restante" y "Déficit" se miden contra
  `100% − gastos fijos`, y se muestra el porcentaje de gastos fijos comprometidos.
- `BALANCE.INITIAL_COMPTROLLER_BUDGET` y `BALANCE.ACTIVE_POPULATION_SHARE` sustituyen dos literales.

**Efectos a tener en cuenta:**
- Solo afecta a partidas **nuevas**: los presupuestos de las existentes están persistidos y siguen
  sumando 100% (con la UI corregida ahora ven su déficit real).
- Al bajar cada presupuesto ~6,7%, los indicadores de arranque se mueven menos de 1 punto (pobreza
  +0,8, crimen +0,9, educación −0,6, seguridad alimentaria −0,5, desempleo +0,3) y la inflación baja
  de 0,33 a 0,20 porque desaparece el déficit. El PIB no cambia (depende de la eficiencia).
- La holgura fiscal inicial es 0 por diseño: cualquier gasto nuevo (ley, programa, obra, organismo)
  genera déficit salvo que el jugador recorte ministerios. Los gastos fijos que el jugador añada
  después se reflejan solos en la UI.

**Verificación:** 30 tests (reparto exacto, balance inicial ≥ 0 y < 0,1% para cada preset y 30–60
funcionarios, gasto comprometido; con mutación comprobada); prueba contra Postgres 16 real con los 4
presets (balance +0,02–0,03% del ingreso, variación del tesoro del primer turno de +0,2M a +1,0M en
vez de −75M a −240M) y prueba en navegador (barra "93,3% + 6,7% gastos fijos" sin aviso de déficit;
al subir Economía +8 aparece "Déficit: 8,2%").

---

## 9. ~~`subDecisionChanges` se acepta sin validar~~ — RESUELTO

**Problema original:** `processTurn` (PASO 1b) escribía cualquier clave y valor del cliente en
`ministry.subDecisions`, y `budgetAdjustments` con `NaN` dejaba el presupuesto en `NaN` (`Math.max/min`
propagan `NaN`) y contaminaba el tesoro de esa partida.

**Solución:**
- `engine/sub-decisions.ts` define las sub-decisiones válidas de cada ministerio con su tipo y rango
  (`SUB_DECISION_SPECS`), tomados de los que ofrece la UI. El motor acepta solo claves conocidas del
  ministerio con el tipo correcto, **acota** los números al rango y rechaza lo demás (claves
  inventadas o heredadas como `constructor`/`__proto__`, tipos incorrectos, `NaN`/`Infinity`,
  ministerios desconocidos). Cada rechazo llega al jugador como aviso "Sub-decisión rechazada".
- Los tres numéricos que la UI dejaba sin tope (salario mínimo, tropas activas, jueces y fiscales)
  tienen ahora un techo holgado (10.000 / 2.000.000 / 50.000, muy por encima de los valores
  iniciales). Es un valor de diseño arbitrario y se cambia en un solo sitio. La UI toma su rango del
  motor y acota lo que se escribe a mano.
- `budgetAdjustments` rechaza valores no numéricos o no finitos con aviso (antes un `NaN` pasaba).
- Un test lee `sub-decisions.tsx` y falla si algún control de la UI no coincide con los specs
  (tipo, mínimo, máximo, paso) o si falta alguno, para que no se desalineen.

**Verificación:** 44 tests nuevos (unitarios, de `processTurn` y de consistencia UI/motor, con
mutación comprobada).

---

## 10. ~~Las sub-decisiones no afectan a la simulación~~ — RESUELTO (propuesta de balance)

**Problema original:** ninguna fórmula del motor leía `subDecisions`; mover "Dureza penal" o
"Tasa de interés" no cambiaba nada, contra `SPEC.md:270`.

**Solución:** `engine/sub-decision-effects.ts` aplica la tabla `SUB_DECISION_EFFECTS` (`balance.ts`):
cada sub-decisión es un efecto lineal respecto de su valor sembrado sobre indicadores, aprobación por
clase y costo mensual (detalle, fórmula y tabla completa en `BALANCE.md`). Con los valores iniciales el
efecto es 0, así que una partida nueva no cambia. Los grupos que el SPEC define como "suma 100"
(etapas de educación, prioridades sociales) se normalizan, lo que además cierra el hueco de que fueran
sliders independientes. La UI muestra bajo los sliders el efecto de la configuración actual.

**Los coeficientes son una propuesta mía, no una decisión del SPEC** (que solo dice que modifican
"los indicadores correspondientes"). Se eligieron con magnitudes moderadas (un extremo mueve el
indicador principal ~1–3 puntos) y se ajustan en un solo sitio; `SUBDECISION_EFFECT_SCALE` los
atenúa o desactiva todos a la vez. Conviene que el diseñador los revise.

**No cubierto:**
- ~~Solapes con otros sistemas (`vacunacion`/`saludMental` con los programas de Salud-3A, `servicioMilitar`
  con la ley `servicio-militar-obligatorio` y `becas` con `becas-merito`): los efectos se sumaban.~~
  Resuelto en #12.
- No hay efecto sobre las métricas de régimen (`regime.ts`) ni sobre eventos o fin de partida;
  Defensa solo toca empleo, crimen, aprobación y costo.
- Las decisiones aplican el mismo mes (los indicadores se recalculan de cero cada turno); no hay
  inercia ni demora.
- Los números de inflación y corrupción mensual del motor son pequeños, así que esos canales pesan poco.

**Verificación:** 33 tests de la tabla y de las fórmulas (con mutación comprobada) y 4 de `processTurn`;
prueba en navegador real (Playwright + Postgres): sin cambios al iniciar, efectos visibles al mover el
salario mínimo, valor escrito a mano acotado a 10.000 y turno avanzado con la decisión persistida.

---

## 11. ~~Epidemiología: rampa del sickRate y sickRate insensible a la política de Salud~~ — RESUELTO

**Problema original** (hallado midiendo el #5, preexistente):
- Las prevalencias de las 14 enfermedades se sembraban en 0. El `sickRate` arrancaba en ~4 % y subía ~3 pts/mes
  (la recuperación mueve 0,2–0,4 pp/mes por enfermedad hacia su objetivo, la hipertensión tardaba ~70 meses), y
  la esperanza de vida caía ~1 año por mes (estable: 77,0 → 70,7 en 8 meses).
- El objetivo de esa recuperación era `base + contagio` e ignoraba la eficiencia de Salud: el equilibrio quedaba en
  ≈61 % con cualquier política (61,3 % con eficiencia 20; 60,4 % con 100), contra SPEC.md ("función de
  Salud.eficiencia"). La fórmula que sí usa la eficiencia (`calculateDiseasePrevalence`) solo se ejecutaba si no
  había prevalencias.
- `LE_SICK_FACTOR` (0,28) estaba calibrado con sickRate ≈ 20 % (BALANCE.md decía que la esperanza de vida no
  usaba sickRate, pero el código sí): con 45–60 % restaba 13–17 años.

**Solución:**
- `diseaseTargetPrevalence` (`engine/diseases.ts`) es el único objetivo de prevalencia: siembra, recuperación
  mensual y mínimos de los programas lo usan. `calculateDiseasePrevalence` delega en él.
- Las prevalencias se siembran en el equilibrio con eficiencia 55 (`initialDiseasePrevalence`,
  `DISEASE_SEED_HEALTH_EFFICIENCY`) tanto al crear partidas como al reponer enfermedades faltantes
  (`ensureSeedIntegrity`).
- Los programas miden su mínimo sobre el equilibrio (antes sobre `prevalenceBase`; con la eficiencia ya incluida en
  el equilibrio, la prevención habría quedado sin efecto).
- `LE_SICK_FACTOR` 0,28 → 0,12 (penalización ≈ 5,6–5,8 años en una partida normal, como la calibración original).
- `HOSPITALIZATION_SHARE` 0,0005 → 0,00042 (ver #5): se había calibrado con un sickRate de 41 % que no era el real.

**Verificación (Postgres real, 4 presets × 12–24 turnos):** sickRate plano ≈ 46–51 % desde el mes 1 (antes 4 % →
26 % en 8 meses); esperanza de vida 74 / 70 / 71 / 69 años al mes 1 y estable después (antes 77 → 71 en 8 meses
por la rampa). Tests nuevos con mutación comprobada (siembra en 0, objetivo sin eficiencia).

**Limitaciones:**
- Las partidas ya creadas se migran al cargarlas (backfill, ver #15).
- La eficiencia de Salud solo mueve la prevalencia a 0,2–0,4 pp/mes por enfermedad: un cambio de política tarda meses
  en notarse en el sickRate (diseño existente, no cambiado).
- La esperanza de vida sigue bajando levemente con el tiempo (≈0,1–0,4 años en 12 meses) por otros indicadores (pobreza,
  crimen), no por epidemiología. Investigado en #14.

---

## 12. ~~Sub-decisiones que solapan con programas y leyes~~ — RESUELTO (propuesta de balance)

**Problema original** (anotado en el #10): cuatro sub-decisiones del SPEC modelan lo mismo que un programa de
Salud-3A o una ley, y sus efectos se sumaban: con un programa de salud mental activo el interruptor
`saludMental` volvía a restar enfermos, sumar aprobación y cobrar costo; con la ley de Servicio Militar
Obligatorio el interruptor repetía su golpe de aprobación; lo mismo con `vacunacion` y `becas`.

**Solución:** regla "lo específico reemplaza a lo genérico". `SUB_DECISION_OVERLAPS` (`balance.ts`) declara, para cada
par, qué programa o ley lo reemplaza y qué canales se anulan mientras esté activo (`engine/sub-decision-effects.ts`):

| Sub-decisión | Reemplazo | Se anula |
|---|---|---|
| Salud · `saludMental` | programa `MENTAL_HEALTH_PROGRAM` activo | indicadores, aprobación y costo |
| Salud · `vacunacion` | programa `VACCINATION_CAMPAIGN` activo (cualquiera) | indicadores, aprobación y costo |
| Educación · `becas` | ley `becas-merito` vigente | indicadores, aprobación y costo |
| Defensa · `servicioMilitar` | ley `servicio-militar-obligatorio` vigente | solo la aprobación |

El servicio militar anula solo la aprobación porque la ley no modela empleo ni crimen (`defenseEfficiency` no lo lee
ningún cálculo) y su costo es otro (la ley es un pago único, el interruptor son cuarteles mensuales). `subDecisionDeltas`
recibe ahora el contexto (programas y leyes del estado) en los tres enganches (indicadores, gasto/PIB y aprobación) y la
UI avisa bajo los sliders cuando una sub-decisión no suma efecto propio por este motivo. Un programa CANCELLED o una ley
no vigente no anulan nada, y con el valor sembrado no hay efecto que anular.

**Es una propuesta de diseño**, no del SPEC. Se ajusta en una sola tabla. Conviene que el diseñador la revise, sobre todo
que una campaña de una sola enfermedad anule también el castigo de apagar la vacunación general.

**Verificación:** 21 tests nuevos (integridad de la tabla contra el catálogo de leyes y la tabla de efectos, lógica,
enganches en `calculateHealthRegional`/`calculateEducation`/`calculateExpenses`/`calculateApprovalByClass`) con mutación
comprobada (quitar el contexto de aprobación o de gasto, o ignorar `suppress`). **No lo he probado en navegador:** el
aviso de la UI es JSX trivial y solo se comprobó con `tsc` y `next build`.

**No cubierto:** no hay solape declarado entre `PREVENTION_EDUCATION` y `vacunacion` (la prevención también baja
transmisibles), ni entre otras sub-decisiones y leyes de efecto parecido (p. ej. `salario mínimo`); se deja a juicio del diseñador.

---

## 13. ~~BALANCE.md desactualizado respecto del código~~ — RESUELTO

**Problema original:** el documento llevaba valores y fórmulas de sesiones antiguas: inflación (2,5 / 0,3 en vez de 0,2 /
0,02), pobreza, desempleo y alimentación (factores y bases), corrupción base (0,5 en vez de 1,5) y las fórmulas de régimen,
golpe de estado y pérdida electoral. Las fórmulas hablaban de "eficiencia" cuando el código usa el **impacto**
(`eficiencia × (1 − e^(−presupuesto%/12))`).

**Solución:** se revisaron contra el código todas las secciones de indicadores, aprobación, corrupción, régimen y fin de
partida, y se reescribieron. Un test (`tests/balance-doc.test.ts`) compara cada constante citada como `` `NOMBRE` (valor) ``
con `balance.ts` y falla si se desalinean (comprobado con mutación).

**Divergencia con el SPEC (resuelta actualizando el SPEC):** el SPEC pedía "fin de mandatos máximos" y que la pérdida
electoral dependiera de "aprobación baja", y describía el golpe con umbrales fijos. El código eliminó el límite de mandatos
(las elecciones siguen cada 5 años mientras se gane), decide la elección por el % de votos de las clases (< 50 % pierde) y
calcula el golpe con un riesgo ponderado. Por decisión del diseñador se actualizó el SPEC (§9) a este comportamiento.

---

## 14. ~~Deriva lenta de la esperanza de vida~~ — CERRADO como decisión de diseño

**Estado:** cerrado sin cambios de balance. Causa medida: la corrupción crece +0,3 puntos/mes por funcionario sin vigilancia → baja la eficiencia ministerial → empeoran pobreza, desempleo, crimen, alimentación y PIB per cápita → baja la esperanza de vida. Es la dinámica prevista en el SPEC §4.4: un gobierno pasivo se degrada despacio y se combate con organismos, leyes y casos judiciales. Si se reabre, las alternativas descartadas están al final de la sección de causa (efectividad sembrada de la Contraloría ≈50, bono de autonomía gradual). Los dos hallazgos del final siguen **pendientes de investigar y no forman parte de este cierre**.

**Qué se midió** (Postgres real, 4 presets × 36 turnos sin intervención del jugador): la esperanza de vida baja
≈0,1–0,4 años por año (p. ej. estable 72,5 → 71,9, pobre 70,8 → 69,9 en 36 meses).

**Causa:** no es la fórmula de la esperanza de vida ni la epidemiología (sickRate plano ≈46–48 %). Es la corrupción:
- Cada funcionario suma `CORRUPTION_BASE_INCREASE` (1,5) al mes y la única reducción sembrada es la Contraloría con
  efectividad 40 y autonomía 70: `3 × 40/100 = 1,2` (el bono de +1 por autonomía exige `> 70` y la sembrada vale 70).
  Neto: **+0,3 puntos/mes por funcionario**, medido: corrupción global 6,1 → 13–15 en 30 meses en el preset estable.
- La corrupción del ministro baja la eficiencia de su ministerio (≈ −0,2 puntos/mes: Salud 66 → 60, Economía 60 → 56 …) y
  con ella el impacto de cada ministerio en pobreza, desempleo, crimen, alimentación y PIB per cápita (todos empeoran
  despacio: en el preset estable la pobreza sube 1,1 puntos y el PIB per cápita baja ≈4 % en 36 meses). Esos indicadores restan a la esperanza de vida (`LE_CRIME/POVERTY/FOOD/GDP_FACTOR`).
- En los presets pobres la corrupción se estabiliza (~27–29) y la deriva sale de la misma cadena con otro punto de partida.

**Es dinámica coherente con el SPEC §4.4** (la corrupción crece sin vigilancia y se combate con organismos, leyes y
casos judiciales), no un artefacto numérico. Lo frágil es que el signo dependa de un umbral (`autonomía > 70` con
autonomía sembrada 70, efectividad 40 vs 50 que daría neto 0). **Decisión del diseñador: dejarlo como está** (el gobierno que no
hace nada se degrada despacio; se combate con organismos, leyes y casos judiciales). Alternativas descartadas por ahora: subir la
efectividad sembrada de la Contraloría a ~50 (neto 0) o hacer gradual el bono de autonomía.

**Otros hallazgos del mismo barrido (pendientes de investigar, no forman parte del cierre; sin cambios):**
- Un desastre cuesta `severidad × población × 2` USD: en el preset estable (tesoro 8 B) uno de severidad 52 se llevó 5,2 B; en
  los presets pobres (tesoro 0,5–2 B) uno de severidad 31 deja el tesoro en ≈0, y como el balance sembrado es ≈ +0,03 % del
  ingreso (#8) el tesoro tarda años en recuperarse. Escala bien con la población; lo que descuadra es tesoro inicial vs
  ingreso mensual.
- Los eventos de protesta suben el crimen de golpe (`severidad × 0,5` puntos): con severidad 100 el crimen del mes llegó a 88.

---

## 15. ~~Backfill de partidas existentes (red hospitalaria y prevalencias)~~ — RESUELTO

**Problema:** los arreglos del #5 (camas escaladas por población) y del #11 (prevalencias sembradas en equilibrio) solo
valían para partidas nuevas; las creadas antes conservaban camas sin escalar (más saturadas) y prevalencias en 0 que subían
despacio durante años.

**Solución:** migraciones de datos versionadas. `Game.seedVersion` (migración `20261005000000_game_seed_version`, por
defecto 0) guarda cuántas se aplicaron; las partidas nuevas nacen con `SEED_VERSION` (1). `ensureSeedIntegrity` (que ya corre
al cargar la partida y al avanzar el turno, con lock por partida y re-chequeo) ejecuta una sola vez, para las de versión < 1:
- **Red hospitalaria:** camas, establecimientos y costo de cada región × (población inicial del preset / 10M), incluidas las
  camas ya construidas. No vuelve a escalar una red que ya lo está (detecta que sus camas ≈ factor × plantilla).
- **Prevalencias:** las que quedaron por debajo del equilibrio con la eficiencia **actual** de Salud suben hasta él. No se tocan
  las que ya están por encima (bajan solas, 0,2–0,4 pp/mes) ni las cubiertas por un programa activo (conservan el efecto de la
  campaña; `isDiseaseCovered`, que además comparte lógica con la recuperación mensual).
- Luego marca la partida con `SEED_VERSION`. Para una migración futura: subir `SEED_VERSION` y añadir un paso.

**Efecto visible para el jugador (una vez, al cargar):** en una partida antigua el `sickRate` salta de su valor "en rampa" al
de equilibrio (≈ 49 %), y la esperanza de vida baja en consecuencia unos años (con factor 0,12 por punto de sickRate). Es el
valor al que la partida habría llegado de todos modos en 1–5 años, y es el de una partida nueva.

**Verificación:** 18 tests con Prisma simulado (pasos, idempotencia, doble escalado, camas construidas, programas, lock y
re-chequeo; mutación comprobada de la defensa anti-doble-escalado, de los programas y del marcado de versión) y prueba en
Postgres real: una partida con red sin escalar y prevalencias en 0 pasa de 3.800 a 19.000 camas (=las de una nueva) y
prevalencia media 4,6, queda en `seedVersion` 1, una segunda carga no cambia nada y el turno siguiente da sickRate 48,5.

**Límites:** no se corrige el historial de snapshots (los sickRate/esperanza de vida pasados quedan como estaban). Las
migraciones corren también en partidas terminadas la próxima vez que se carguen.

---

## 16. ~~Guardar el turno tardaba >20 s contra una base remota (P2028)~~ — RESUELTO

**Problema:** `advanceMonth` guardaba el turno con ~85 `update`/`upsert` uno a uno dentro de una transacción interactiva de
Prisma sin timeout explícito (5 s). Contra Postgres local son ~1 ms cada una; contra un VPS (≈200 ms de ida y vuelta) el turno
tardaba 38 s y fallaba con `P2028 … expired transaction`.

**Solución:** la persistencia sale a `app/actions/turn-persistence.ts` y los bucles por fila pasan a una sentencia por tabla
(`turn-batch.ts`: `UPDATE … FROM unnest(…)`, `INSERT … ON CONFLICT`, `createMany`). Los números viajan como texto con cast a
`float8` para conservar el comportamiento ante `NaN`. El timeout es configurable (`DATABASE_TRANSACTION_TIMEOUT_MS`, 60 s;
`getTransactionOptions` en `lib/db-config.ts`) y lo usan el turno, el comercio y `seed-integrity`.

**Verificación (Postgres real):** 4 presets × 12 turnos aplicando el código anterior y el nuevo sobre el mismo estado
(SAVEPOINT + ROLLBACK) dejan las mismas 18 tablas; operaciones por turno 85 → 15; con 200 ms simulados el turno pasa de 38 s a
5,7 s. Test permanente con tope de operaciones por turno y que no crecen con el número de filas.

**Pendiente:** crear una partida sigue haciendo cientos de inserts uno a uno (≈40 s con 200 ms de latencia). En producción, con
la app en el mismo servidor que Postgres, no se nota.

---

## 17. ~~Los candidatos nacían con `skill = NaN` (`advanceMonth` no cargaba los indicadores)~~ — RESUELTO

**Problema** (hallado por el test de equivalencia del #16): `buildGameState` (la ruta de `advanceMonth`) no cargaba `gdp`,
`povertyRate`, `unemploymentRate`, `sickRate`, `crimeRate`, `foodSecurity`, `educationLevel`, `inflation` ni `lifeExpectancy`
(`getGameState` sí). Lo que corre antes de recalcular los indicadores los leía como `undefined`. El caso visible: los
candidatos de cada 6 meses calculan su número y habilidad con `educationLevel`, así que **todos nacían con `skill = NaN`** y
nunca salían 2-3 a la vez. Contratar a uno como ministro o director hacía `NaN` la eficiencia del ministerio (los `Math.min/max`
propagan `NaN`) y, con ella, todos los indicadores.

**Solución:** `snapshotIndicators` (`lib/initial-economy.ts`) da los indicadores del último snapshot (o del preset) y lo usan
`getGameState` y `advanceMonth`. Migración de datos v2 (`seedVersion` 2): repone `skill = 50` en los funcionarios que ya lo
tienen en `NaN` (idempotente, solo toca los `NaN`; la eficiencia ministerial se recalcula sola el turno siguiente).

**Efecto en el juego:** los candidatos ahora tienen habilidad real (40-95 según la educación) y, con educación > 70, salen 2-3.
Cualquier otro cálculo previo al recálculo que leyera esos campos pasa de `undefined` a los valores del mes anterior.

**Verificación:** 5 tests nuevos (incluida una regresión que reproduce el `NaN`), migración probada en Postgres real y
equivalencia de persistencia con candidatos reales (0 funcionarios con `NaN`).

---

# Issues hallados probando la app contra la base remota

Ambos están resueltos (abajo, el diagnóstico original y la solución).

## 18. ~~Al crear un organismo, el personal y la autonomía elegidos no se aplican~~ — RESUELTO

**Qué pasa:** en "Crear organismo" (p. ej. Fiscalía Anticorrupción) el jugador configura presupuesto, personal, autonomía y
titular; al avanzar el mes el organismo aparece con valores por defecto, no con lo configurado.

**Causa (verificada en el código):**
- `components/game/justicia/create-organism.tsx` (`handleCreate`, línea 98) guarda en `pendingInput.newOrganisms` solo
  `{ name, monthlyBudget, headOfficialId }`. **`staff` y `autonomyLevel` existen en el formulario (estados y sliders) pero nunca
  se envían.**
- El tipo `TurnInput.newOrganisms` (`engine/types.ts:393`) tampoco tiene esos campos, y el motor (`engine/turn.ts:216-225`) crea
  el organismo con `staff: 10`, `effectiveness: 50` y `autonomyLevel: 50` fijos.
- El presupuesto sí viaja, pero el motor lo acota con `clampOrganismBudget` (`engine/cost-scale.ts:44`, rango `ORGANISM_BUDGET_MIN/MAX`
  escalado por población): si el jugador espera exactamente su valor y el tope lo cambia, no se le avisa.

**Impacto:** la autonomía decide cuánto reduce la corrupción el organismo y su riesgo político (`corruption.ts`, `game-over.ts`
usan `autonomyLevel`), así que el jugador cree configurar algo que el motor ignora.

**Solución:** `TurnInput.newOrganisms` acepta `staff` y `autonomyLevel`; el formulario los envía (vía la acción `createOrganism` del
store) y el motor los valida con `engine/organism-config.ts` (`resolveOrganismConfig`): personal entero 5-50 (def. 10), autonomía
0-100 (def. 50), valores no numéricos descartados con aviso "Configuración de organismo ajustada", y un aviso informativo si el
presupuesto se acota al rango del país. Las peticiones antiguas (sin esos campos) siguen funcionando con los valores por defecto.
Constantes en `balance.ts` (`ORGANISM_STAFF_*`, `ORGANISM_AUTONOMY_DEFAULT`). El aviso "Nuevo organismo creado" ya no muestra la
clave interna del tipo.

**Verificación:** 22 tests nuevos (con mutación: volver a fijar 10/50 los hace fallar) y prueba en navegador real (Playwright +
Postgres): se crea una Fiscalía Anticorrupción con personal 35 y autonomía 90 % y, tras avanzar, la lista de organismos muestra
Staff 35 y Autonomía 90 %.

**Relacionado (sin verificar a fondo):** `newOrganisms` está indexado por tipo, así que crear dos del mismo tipo en un mes sobrescribe
el primero, y no se comprueba si ya existe uno de ese tipo.

## 19. ~~Los desplegables muestran el código (id / clave) en vez del nombre al seleccionar~~ — RESUELTO

**Qué pasa:** al elegir el titular de un organismo, el campo muestra el identificador del funcionario (p. ej. un UUID) en vez de
su nombre. Lo mismo ocurre con el tipo de organismo (muestra `ANTICORRUPTION_PROSECUTION` en vez de "Fiscalía Anticorrupción").

**Causa (verificada):** los `Select` son de Base UI (`@base-ui/react/select`). Su `SelectValue` muestra el **valor** crudo salvo que
el `Select` reciba la prop `items` (mapa valor → etiqueta) o `SelectValue` reciba una función hija que formatee el valor
(documentado en `SelectValue.d.ts`). Ninguno de los tres usos del proyecto lo hace:
- `components/game/justicia/create-organism.tsx:148` (tipo) y `:175` (titular)
- `components/game/justicia/organism-list.tsx:136` (selector de organismo / titular)

**Solución:** los tres `Select` reciben `items` (mapa valor → etiqueta, derivado de las mismas listas que los `SelectItem`); el valor
vacío se pasa como `null` para conservar el texto de ayuda. Un test (`tests/ui-select-labels.test.ts`) falla si algún archivo con
`<SelectValue>` tiene un `<Select>` sin `items`, para que no vuelva a pasar al añadir desplegables.

**Verificación:** en navegador real el tipo muestra "Fiscalía Anticorrupción" y el titular "Ofelia Cruz Perez (Fiscal)". El diálogo
"Asignar titular" de `organism-list.tsx` lleva el mismo arreglo y lo cubre el test, pero no se abrió en el navegador.

## 20. ~~Los déficits se borraban sin costo (piso del tesoro en 0)~~ — RESUELTO (Economía, Fase 1)

**Qué pasaba:** `trade.ts` descontaba las importaciones con `treasury = max(0, treasury − importaciones)` y los desastres hacían lo
mismo en `turn.ts`. Como el paso de comercio corre después de cobrar ingresos y gastos, cualquier tesoro negativo del mes
volvía a 0: el déficit desaparecía sin deuda, intereses ni consecuencia.

**Solución:** se quitaron los dos pisos y el faltante de caja se financia con deuda pública (`engine/fiscal.ts:settlePublicDebt`,
PASO 13b), que paga intereses como gasto fijo y se amortiza con el superávit. Detalle y constantes en BALANCE.md, sección
"Política fiscal y deuda pública".

## 21. ~~La inflación no tenía memoria (y la crisis económica nunca se disparaba)~~ — RESUELTO (Economía, Fase 2)

**Qué pasaba:** `calculateInflationSimple` recalculaba la inflación desde cero en cada llamada (≈0,2). El 18 % inicial de
`crisis_economica` desaparecía en el mes 1; el shock de inflación de los eventos se sumaba al estado pero el snapshot, la
pobreza y la aprobación volvían a recalcularla (se perdía); y `events.ts` comparaba la constante `BASE_INFLATION` (0,2) con el
umbral 15, así que la crisis económica no podía ocurrir.

**Solución:** inflación anual con inercia, credibilidad y Banco Central (`engine/monetary.ts`), calculada una vez por mes y
leída del estado por los demás. La crisis usa la inflación real con efectos reescalados. Ver BALANCE.md, "Política monetaria".

## 22. ~~IDs del motor que se repiten entre partidas: una partida pisa filas de otra~~ — RESUELTO

**Qué pasaba (verificado en la e2e de la Fase 2):** el motor generaba ids como `org-{año}-{mes}-{i}` (organismos), `cand-…`
(candidatos), `invest-…` y `auto-…` (casos judiciales), `lrd-…` y `prog-…`, sin la partida, y la persistencia los guarda con
`upsert` / `ON CONFLICT ("id") DO UPDATE`. Si dos partidas creaban algo el mismo mes de juego, la segunda **actualizaba la fila de
la primera** y nunca creaba la suya (el Banco Central de una partida no se guardó porque `org-1-1-0` ya existía en otra).

**Solución:**
- `engine/ids.ts:entityId` arma esos ids con la partida: `prefijo-{gameId}-…` (sin `gameId`, p. ej. en tests, usa el seed).
  `GameState.gameId` se carga desde `Game.id` en los dos `buildGameState`. Sigue siendo determinista.
- Defensa en la persistencia: `turn-batch.ts:assertIdsBelongToGame` comprueba en una sola consulta, antes de escribir, que
  ningún id de funcionarios, organismos, casos, decisiones de varios meses o programas pertenezca a otra partida; si alguno
  choca, aborta el turno (la transacción se revierte) en vez de pisar datos ajenos.
- Verificado con Postgres: dos partidas que crean un Banco Central y reciben candidatos el mismo mes guardan cada una lo suyo,
  y un id plantado en otra partida hace fallar el turno sin tocar esa fila.

**Datos existentes:** por decisión del usuario no se migran. Las filas ya cruzadas (de partidas jugadas antes del arreglo)
quedan como están; las partidas nuevas no generan choques.

## 23. ~~Las crisis sanitarias suben la aprobación~~ — RESUELTO

**Qué pasaba (verificado):** `approval.ts:isNegativeEventType` no incluía `DISEASE_OUTBREAK`, `HOSPITAL_COLLAPSE`, `MEDICATION_SHORTAGE`
ni `MALPRACTICE_SCANDAL` (ni `LEAK`, la filtración que expone corrupción), así que contaban como eventos **positivos**: un colapso
hospitalario (severidad 100) subía la aprobación del mes a ~90 %. Explicaba los saltos 45 → 93 → 45 de las pruebas e2e.

**Solución:** los cinco tipos pasan a negativos (el avance médico sigue siendo positivo) y tienen su peso por clase en
`EVENT_CLASS_IMPACT` (antes caían en el 1,0 por defecto). Tests por tipo en `tests/engine/approval.test.ts`.

## 24. ~~Un evento negativo moderado hundía la aprobación del mes~~ — RESUELTO

**Qué pasaba (verificado):** el impacto era `severidad × APPROVAL_EVENT_WEIGHT (0,1) × 10 × peso de clase`: el ×10 estaba oculto en el
código. Una protesta de severidad 36 quitaba ~58 puntos a la clase pobre; un desastre de 36 bajó la aprobación de 40 a 7 en
`post_conflicto` y disparó un golpe de estado en el mes 2. Varios eventos en el mismo mes se sumaban sin tope.

**Solución:** `APPROVAL_EVENT_WEIGHT` pasa a 0,2 (puntos por punto de severidad, sin el ×10 oculto) y los eventos del mes se suman por
separado (negativos / positivos) con tope por clase (`APPROVAL_EVENT_MAX_PENALTY` 25, `APPROVAL_EVENT_MAX_BONUS` 10). Una protesta de
severidad 36 resta ~11 puntos a la clase pobre. BALANCE.md, sección "Aprobacion".

**Inercia de la aprobación:** el colapso hospitalario de severidad 100 que producen los escenarios pobres (Issue 11) seguía
costando ~21 puntos de aprobación en el mes en que ocurre y disparaba un golpe en `post_conflicto` (4 de 6 partidas, mes 3), porque
la aprobación se recalculaba cada mes sin memoria. Ahora cada clase se acerca al valor objetivo una fracción `APPROVAL_INERTIA`
(0,35) por mes y esa aprobación vigente es la que leen el panel, el snapshot, el fin de partida y las elecciones (antes el fin de
partida usaba otra cuenta, con todos los eventos históricos). BALANCE.md, sección "Aprobacion".

**Verificación (Postgres, 6 partidas × 36 turnos por escenario, sin intervención del jugador):** las 24 partidas sobreviven y la
aprobación general queda entre 31 y 56 (antes de los arreglos, 4–100). Con mala gestión sostenida (presupuestos al 2 %, corrupción
85) el juego sí termina en golpe de estado en 1–3 meses.

## 25. ~~Los efectos de los eventos sobre desempleo, enfermos, crimen y alimentación se perdían al cerrar el turno~~ — RESUELTO

**Qué pasaba (confirmado: los tests nuevos fallan sin el arreglo):** `applyEventEffects` sumaba deltas de `unemploymentRate`, `sickRate`,
`crimeRate` y `foodSecurity` al estado (paso 11b), pero `createMonthSnapshot` y el paso 8 del mes siguiente recalculaban esos
indicadores desde su fórmula: el delta nunca llegaba al snapshot ni al mes siguiente. Solo persistían el costo al tesoro y la inflación.
Afectaba a la crisis económica (`unemploymentIncrease`), las olas de criminalidad, las protestas, los desastres y las epidemias. Las magnitudes
originales (`severidad × 2` puntos de crimen o de enfermos) nunca se habían visto en juego y habrían sido enormes.

**Solución:** cada evento suma un *choque* a su indicador (`engine/shocks.ts`, `GameState.indicatorShocks`, `Game.indicatorShocks`):
`indicador = fórmula + choque`, el choque se disipa `EVENT_SHOCK_RETENTION` (0,7) por mes y se acota a ±`EVENT_SHOCK_MAX` (25).
Las fórmulas de desempleo, enfermos, crimen y alimentación lo suman; el crimen y la pobreza heredan el del desempleo. Magnitudes reescaladas
(`EVENT_CRIME_SURGE_CRIME` 0,1 / `EVENT_PROTEST_CRIME` 0,03 / `EVENT_DISASTER_FOOD` 0,15 / `EVENT_EPIDEMIC_SICK` 0,1 puntos por punto de
severidad; la crisis económica ya traía 0,05 de desempleo). BALANCE.md, sección "Choques de eventos sobre los indicadores". Las partidas
existentes arrancan sin choques (migración `20261102000000_indicator_shocks`).

## 26. ~~Varios efectos de los eventos no se aplicaban a nada~~ — RESUELTO

**Qué pasaba (verificado con grep en `src/`):** `getEventEffects` declaraba `healthMinistryPenalty` (epidemia), `corruptionIncrease` y
`reputationDamage` (escándalo), `economicDisruption` (protesta), `securityPressure` (ola de criminalidad), `militarySubordinationPenalty` y
`stabilityDamage` (golpe), `infrastructureDamage` (desastre), `gdpPenalty` (crisis económica) y `approvalPenalty` (también en `health-crises.ts`),
y ningún código los leía: los eventos prometían efectos que no ocurrían. Las magnitudes (p. ej. −3 × severidad de subordinación militar) nunca se habían visto.

**Solución (decisión del usuario: conectar todos):** cada efecto tiene destino y magnitud reescalada con constantes en `balance.ts`:
PIB, eficiencia de Salud y Seguridad (choques que se disipan, `shocks.ts`), corrupción y reputación de funcionarios, subordinación militar y
libertades civiles (`event-effects.ts`) y aprobación (`approval.ts` lee `approvalPenalty`). Tabla completa en BALANCE.md, "Choques de eventos
sobre los indicadores". Sin migración (los choques nuevos viajan en el mismo JSON de #25).

**Verificación:** `tests/engine/event-effects.test.ts` (18 tests); Postgres: 24 partidas × 36 turnos sobreviven (aprobación 31–56) y un turno con crisis
económica, golpe y escándalo forzados cambia PIB, régimen, corrupción y reputación como indica la tabla.

## 27. ~~El PIB caía ~8 % en 24 meses sin intervención del jugador~~ — RESUELTO

**Qué se observaba (e2e, 24 meses sin tocar nada, 4 partidas por escenario):** PIB t24/t1 = 0,93 (`estable_democratico`), 0,91 (`pobre_con_potencial`),
0,91 (`crisis_economica`) y 0,97 (`post_conflicto`).

**Causa (verificada en el código y con la e2e):** cada funcionario suma `CORRUPTION_BASE_INCREASE` (1,5) por mes y la Contraloría con la que nace la partida
(efectividad 40) restaba solo `COMPTROLLER_CORRUPTION_REDUCTION` (3) × 0,4 = 1,2: la corrupción subía +0,3/mes (en `estable_democratico` de 5,7 a 11,8 en 24 meses).
La eficiencia ministerial es `(1 − corrupción/100) × habilidad`, así que bajaba ~0,2 puntos por mes y el PIB (∝ eficiencia de Economía) cada vez menos,
arrastrando recaudación, calificación y aprobación. Ningún mecanismo pasivo la compensaba (la efectividad de los organismos no mejora sola) y el SPEC (4.4) pide
que la Contraloría reduzca "−2 a −5/mes según efectividad", mientras la inicial daba −1,2.

**Solución:** `COMPTROLLER_CORRUPTION_REDUCTION` 3 → 3,75 (40 % × 3,75 = 1,5): la Contraloría inicial compensa el aumento base. Un jugador pasivo mantiene su corrupción
y su PIB; mejorar exige actuar (Fiscalía, leyes, sub-decisiones de Justicia) y empeorar es desmantelar los controles. Decisión del usuario.

**Verificación (Postgres, 24 meses sin intervención, 4 partidas por escenario):** PIB t24/t1 = 1,01 / 1,03 / 1,02 / 1,02 y la corrupción global queda plana o baja
levemente (los casos judiciales abiertos suman su efecto disuasivo). Prueba de 3,6 en lugar de 3,75: 1,03 / 0,98 / 0,98 / 1,04 (indistinguible dentro del ruido
de 4 partidas), así que se mantiene 3,75 por ser el equilibrio exacto con la Contraloría inicial. Test unitario del equilibrio en `tests/engine/corruption.test.ts`. Extremos (24 meses, `estable_democratico`): pasivo plano (corrupción 6,3 → 6,3); con la Contraloría
disuelta la corrupción sube a 36,5 y el PIB cae 37 %; con una Fiscalía Anticorrupción la corrupción baja a ~0. Supervivencia (4 escenarios × 6 partidas × 36 meses): todas sobreviven, aprobación 31–56.

## Nota para producción: Auth.js exige host de confianza

Con `next start` (modo producción) Auth.js v5 responde `UntrustedHost: Host must be trusted` y el inicio de sesión falla si no se
define `AUTH_TRUST_HOST=true` (o `AUTH_URL` con la URL pública). En `next dev` no hace falta. Está en `.env.example` y el README.

---

# Registro de la línea de profundización de ministerios (numeración propia: prefijo L)

Estos issues vienen de la línea de trabajo de los ministerios (Trabajo, Ciencia, Geopolítica, Medio Ambiente, Infraestructura, Relaciones Exteriores, ...) que se fusionó con esta. Tenían su propia numeración 1–11, que choca con la de arriba: se conservan con prefijo `L` (L1 … L11). Los tres primeros (corrupción en el snapshot, backfill, IndicatorCards) coinciden con los #1, #2 y #3 de arriba y no se repiten.

## L4. Costos fijos en USD no escalan con poblacion — ✅ RESUELTO (F0.1, sept 2026)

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

## L5. `npm run build` falla — el type-check de la app lleva roto varias sesiones — ✅ RESUELTO (sept 2026)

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

## L6. `GameOverResult`/`TurnInput`/`DiseaseStateInput` — tipos incompletos o sin declarar — ✅ RESUELTO (auditoría de documentación, sept 2026)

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

## L7. `advisor.ts`/`ai.ts` construían un `GameState` incompleto — ✅ RESUELTO (sept 2026)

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

## L8. Fixtures de tests desactualizados frente a `MinistryState`/`OfficialState` — ✅ RESUELTO (sept 2026)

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

## L9. `@ts-nocheck` en la capa de persistencia — decisión de diseño, ahora documentada (encontrado en auditoría, sept 2026)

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

## L10. `react-hooks/static-components` — componentes definidos dentro del render — ✅ RESUELTO (sept 2026)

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

## L11. 5 componentes muertos en `src/components/game/` — ✅ RESUELTO (sept 2026)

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

---

# Pendientes tras la reconciliación de las dos líneas (nov 2026)

## R1. Los tipos de obra de los demás ministerios no tienen interfaz — ABIERTO
La línea de ministerios definió 14 tipos de decisión de larga duración (obras y reformas de Economía, Seguridad, Educación, Defensa, Justicia, Agricultura,
Desarrollo Social) con su lógica en el servidor (`buildMinistryProject`), pero ningún botón en la interfaz las inicia. Además faltaban sus valores en el enum
de la base de datos (corregido en la migración `20261107000000_ministry_projects_enum`). Falta: un panel por ministerio que las lance.

## R2. Contaminación (`pollutionSources`) sin cablear — ABIERTO
El modelo de fuentes de contaminación de Medio Ambiente existe en el esquema y el motor, pero no se siembra, no se persiste ni entra en el turno. Se dejó
`pollutionSources` opcional en `GameState` para no romper partidas. El `NATURAL_DISASTER` de Medio Ambiente sí se emite y se guarda (enum corregido).

## R3. Dos escalas de costos por población — ABIERTO (deuda de diseño)
`scaleCost`/`scaleLawCost` (referencia 10 M) y `scaleByPopulation` (referencia 50 M) conviven. Unificarlas cambia costos ya calibrados; ver BALANCE.md, «Reconciliación».

## R4. Dos fuentes de `CAPITAL_FLIGHT` — ABIERTO (menor)
El evento aleatorio por calificación (línea fiscal) y el detector por inflación/transparencia con penalización de productividad (línea de ministerios) emiten el
mismo tipo con efectos distintos. No chocan, pero un jugador puede ver dos avisos del mismo nombre.

## R5. Las decisiones de crisis bloquean el avance del mes — NOTA
`advanceMonth` exige resolver antes las decisiones pendientes (`resolvePendingDecision`). Cualquier simulación automática (`scripts/simulate.ts`, pruebas de
supervivencia) debe resolverlas; las opciones con efectos (p. ej. hospitales militares: −3 de subordinación militar) acumuladas mes a mes llevan a golpe de estado.

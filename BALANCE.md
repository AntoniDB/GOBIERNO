# BALANCE.md — Formulas del motor y donde ajustarlas

Todas las constantes de balance estan centralizadas en `src/lib/balance.ts`. Para ajustar la simulacion, modifica los valores en ese archivo.

---

## Indicadores sociales

Todos los indicadores se recalculan desde cero cada turno. Donde abajo dice **impacto** de un ministerio
se refiere a `indicators.ts:getMinistryImpact`:

```
impacto = eficiencia × (1 − e^(−presupuesto% / 12))      // 0 si el presupuesto es 0; sin ministerio: 25
```

A cada fórmula se le suman además los efectos de las leyes activas (`effectsJson.<indicador>`) y de las
sub-decisiones (ver "Sub-decisiones de ministerio").

### Pobreza (`indicators.ts:calculatePoverty`)
```
pobreza = POVERTY_SOCIAL_DEV_FACTOR * impactoDesarrolloSocial
        + POVERTY_UNEMPLOYMENT_FACTOR * desempleo
        + POVERTY_INFLATION_FACTOR * inflacion
        + POVERTY_BASE
          (clamped a [0, 100])
```
- `POVERTY_SOCIAL_DEV_FACTOR` (-0.5): mas impacto de Desarrollo Social → menos pobreza
- `POVERTY_UNEMPLOYMENT_FACTOR` (0.5): mas desempleo → mas pobreza
- `POVERTY_INFLATION_FACTOR` (0.3): mas inflacion → mas pobreza
- `POVERTY_BASE` (43)

### Desempleo (`indicators.ts:calculateUnemployment`)
```
desempleo = UNEMPLOYMENT_ECONOMY_FACTOR * impactoEconomia + UNEMPLOYMENT_BASE
           (clamped a [2, 50])
```
- `UNEMPLOYMENT_ECONOMY_FACTOR` (-0.26): mas impacto economico → menos desempleo
- `UNEMPLOYMENT_BASE` (25)

### Salud / Enfermos (`indicators.ts:calculateHealthRegional`)
```
// Modo con catalogo de enfermedades (Sesion Salud-2):
sickRate = 1 − Π(1 − prevalence_i)   // probabilidad de union sobre 14 enfermedades
diseaseMortality = Σ(prevalence_i × mortalityRate_i)  // aditiva, para el motor

// Fallback sin enfermedades (modo anterior):
enfermos = SICK_HEALTH_FACTOR * impactoSalud + SICK_BASE
           (clamped a [0, 50])
```
- **Cambio en Salud-2**: el sickRate paso de ~20% (modelo antiguo, solo agudos) a ~40% (modelo Π con 14 enfermedades incluyendo cronicas y salud mental). Esto es epidemiológicamente correcto: ~40-50% de la poblacion tiene al menos 1 condicion de salud en cualquier pais. Los thresholds del dashboard se recalibraron: verde ≤25%, amarillo 25-45%, rojo >45%.
- `SICK_HEALTH_FACTOR` (-0.34) y `SICK_BASE` (28): mas impacto de Salud → menos enfermos (solo modo fallback)
- `LE_DISEASE_FACTOR` (0.04): impacto de mortalidad por enfermedades en esperanza de vida (nuevo en Salud-2)
- `LE_SATURATION_FACTOR` (0.10): impacto de saturacion hospitalaria en esperanza de vida (nuevo en Salud-2)
- La esperanza de vida resta `LE_SICK_FACTOR × sickRate` (0,12; era 0,28, ver Issue 11) y, además, un término
  muy pequeño de `diseaseMortality` (≈0,03 años). *(Esta línea decía antes que usaba solo `diseaseMortality`;
  no era cierto.)*
- Ver `diseases.ts` para el calculo completo de prevalencia por enfermedad y "Epidemiología (Issue 11)" abajo.

### Seguridad alimentaria (`indicators.ts:calculateFoodSecurity`)
```
alimentacion = FOOD_AGRICULTURE_FACTOR * impactoAgricultura + FOOD_BASE
                (clamped a [0, 100])
```
- `FOOD_AGRICULTURE_FACTOR` (0.35): mas impacto de Agricultura → mas seguridad alimentaria
- `FOOD_BASE` (54)

### Crimen (`indicators.ts:calculateCrime`)
```
crimen = CRIME_SECURITY_FACTOR * impactoSeguridad
       + CRIME_POVERTY_FACTOR * pobreza
       + CRIME_UNEMPLOYMENT_FACTOR * desempleo
       + CRIME_BASE
         (clamped a [0, 100])
```
- `CRIME_SECURITY_FACTOR` (-0.35): mas impacto de Seguridad → menos crimen
- `CRIME_BASE` (29)
- `CRIME_POVERTY_FACTOR` (0.3): mas pobreza → mas crimen
- `CRIME_UNEMPLOYMENT_FACTOR` (0.4): mas desempleo → mas crimen

### Educacion (`indicators.ts:calculateEducation`)
```
educacion = EDUCATION_EDU_FACTOR * impactoEducacion + EDUCATION_BASE
```

### Inflacion (`monetary.ts:calculateInflation`)
Inflación **anual** (%) con memoria; se calcula una vez por mes (paso 8 del turno) y los demás
indicadores la leen del estado. Detalle en "Política monetaria (Economía, Fase 2)".
```
inflación = anterior + INFLATION_ADJUST × credibilidad × (equilibrio − anterior)
equilibrio = INFLATION_TARGET + presiones × (1 + INFLATION_CRED_AMPLIFIER × (1 − credibilidad))
```
- `INFLATION_CRISIS_THRESHOLD` (15): por encima, penalización de aprobación de todas las clases.
- Los presets arrancan con su inflación (2,5 / 6 / 18 / 10) y desde ahí convergen a la meta.

---

## Aprobacion (`approval.ts:calculateApprovalByClass`)

La aprobación tiene **inercia** (`smoothApproval`, paso 13 del turno): `calculateApprovalByClass` da la aprobación
*objetivo* del mes (lo que dicen hoy las condiciones) y la de cada clase se acerca a ella:

```
aprobación(t) = aprobación(t−1) + APPROVAL_INERTIA × (objetivo − aprobación(t−1))
```

- `APPROVAL_INERTIA` (0.35): un mes malo aislado baja la aprobación ~1/3 de lo que cayó el objetivo y se recupera en pocos
  meses; una situación sostenida la arrastra (≈90 % del camino en 5 meses).
- La aprobación guardada de cada clase (`SocialClass.approval`) es la única que se usa: el panel, el snapshot, el fin de partida
  (golpe, renuncia, asesinato, estado fallido), las elecciones (votos = aprobación vigente de cada clase × su población), los eventos
  y las mociones del Congreso. `currentApproval` = promedio ponderado de esas aprobaciones. Antes el fin de partida la recalculaba
  con TODOS los eventos históricos y sin memoria, distinta de la que ve el jugador.
- El impacto de las coberturas de medios (paso 12b) se suma a la aprobación previa antes de acercarla al objetivo, así que se
  disipa en unos meses (antes se perdía: el paso 13 lo sobrescribía).
- Prueba e2e con mala gestión sostenida (presupuestos al 2 %, corrupción 85): el juego sí termina en golpe, en pocos meses.

Aprobación objetivo:

```
objetivo = APPROVAL_BASE (50)
           + efectos de leyes activas
           + efectos de sub-decisiones (por clase)
           - impacto de eventos negativos del mes (Σ puntos del evento * classMultiplier, con puntos = effectsApplied.approvalPenalty
             o, si no lo declara, severidad * APPROVAL_EVENT_WEIGHT;
             máx. APPROVAL_EVENT_MAX_PENALTY); los no negativos suman APPROVAL_EVENT_POSITIVE_FACTOR de eso
             (máx. APPROVAL_EVENT_MAX_BONUS)
           - (pobreza − 30) * APPROVAL_INDICATOR_WEIGHT si pobreza > 30% y clase es POBREZA/EXTREMA_POBREZA
           - (inflacion − INFLATION_CRISIS_THRESHOLD) * APPROVAL_INDICATOR_WEIGHT si supera el umbral
           - corrupcion promedio de funcionarios * APPROVAL_CORRUPTION_WEIGHT
           (clamped [0, 100])
```
- `APPROVAL_BASE` (50): punto de partida
- `APPROVAL_EVENT_WEIGHT` (0.2): puntos de aprobación por punto de severidad (antes había además un ×10 oculto:
  una protesta de severidad 36 quitaba 58 puntos a la clase pobre y un desastre moderado causaba un golpe)
- `APPROVAL_EVENT_POSITIVE_FACTOR` (0.5): fracción que suman los eventos positivos
- `APPROVAL_EVENT_MAX_PENALTY` (25) y `APPROVAL_EVENT_MAX_BONUS` (10): tope mensual de los eventos por clase
- Negativos: epidemia, escándalo, protesta, ola de crimen, golpe, desastre, crisis económica, brote de enfermedad,
  colapso hospitalario, escasez de medicamentos, mala praxis y filtración. Positivos: avance médico, descubrimiento y otros
- `APPROVAL_INDICATOR_WEIGHT` (0.3): peso de pobreza/inflacion en aprobacion
- `APPROVAL_CORRUPTION_WEIGHT` (0.2): penalizacion por corrupcion

**Impacto de eventos por clase** (`EVENT_CLASS_IMPACT`):
| Evento | EXTREMA_POBREZA | POBREZA | MEDIA | ELITE |
|--------|-----------------|---------|-------|-------|
| EPIDEMIC | 1.5 | 1.3 | 0.7 | 0.3 |
| PROTEST | 1.6 | 1.6 | 0.6 | 0.2 |
| SCANDAL | 0.4 | 0.5 | 1.2 | 1.3 |
| CRIME_SURGE | 0.5 | 0.8 | 1.3 | 0.7 |
| COUP_ATTEMPT | 0.3 | 0.5 | 1.3 | 1.4 |
| DISASTER | 1.5 | 1.3 | 0.7 | 0.3 |
| ECONOMIC_CRISIS | 0.7 | 1.0 | 1.4 | 0.6 |
| DISEASE_OUTBREAK | 1.5 | 1.3 | 0.7 | 0.3 |
| HOSPITAL_COLLAPSE | 1.5 | 1.3 | 0.8 | 0.3 |
| MEDICATION_SHORTAGE | 1.3 | 1.2 | 0.9 | 0.4 |
| MALPRACTICE_SCANDAL, LEAK | 0.4 | 0.5 | 1.2 | 1.3 |

Un tipo que no está en la tabla pesa 1.0 en todas las clases.

---

## Corrupcion (`corruption.ts`)

### Corrupcion individual (`updateOfficialCorruption`)
```
deltaCorrupcion = CORRUPTION_BASE_INCREASE (1.5)
                + (presupuesto% − 20) * CORRUPTION_BUDGET_FACTOR (0.1)   // solo si el ministerio supera el 20 %
                - Contraloria: COMPTROLLER_CORRUPTION_REDUCTION (3.75) * efectividad/100
                  (+1 con autonomia > 70, −0,5 con autonomia < 30)
                - Fiscalia Anticorrupcion: ANTICORRUPTION_CORRUPTION_REDUCTION (2) * efectividad/100
                - CORRUPTION_DETERRENCE_BY_CASES (0.5) * casos judiciales abiertos
                - leyes anticorrupcion (effectsJson.corruption < 0) y sub-decisiones de Justicia
```
Resultado acotado a [0, 100].

**Equilibrio inicial (Issue 27).** La Contraloría con la que nace cada partida (efectividad 40) resta 40 % × `COMPTROLLER_CORRUPTION_REDUCTION` (3.75) = 1,5, igual que
`CORRUPTION_BASE_INCREASE` (1.5): un jugador pasivo mantiene su corrupción, la eficiencia de sus ministerios y su PIB. Con el valor anterior (3) la reducción era 1,2, la
corrupción subía +0,3/mes, la eficiencia bajaba ~0,2 puntos/mes y el PIB caía ~8 % en 24 meses. Para mejorar hay que actuar (Fiscalía Anticorrupción, leyes, sub-decisiones
de Justicia, casos); disolver la Contraloría devuelve la subida de +1,5/mes. Medición (e2e, 24 meses sin intervención, 4 partidas por escenario): PIB t24/t1 de 0,93 / 0,91 / 0,91 / 0,97
(`estable_democratico`, `pobre_con_potencial`, `crisis_economica`, `post_conflicto`) a 1,01 / 1,03 / 1,02 / 1,02. Extremos en `estable_democratico` (24 meses): pasivo, corrupción 6,3 → 6,3 y PIB
230 → 229 mil millones; con la Contraloría disuelta, corrupción 6,5 → 36,5 y PIB 189 → 119 (−37 %); con una Fiscalía Anticorrupción nueva, la corrupción baja a ~0 y el PIB sube ~3 %.

### Corrupcion global (`calculateGlobalCorruption`)
```
promedio ponderado: role MINISTER peso=3, otros peso=1
```

---

## Regimen (`regime.ts`)

7 metricas (0-100): powerConcentration, pressFreedom, judicialIndependence, politicalPluralism, civilLiberties, transparency, militarySubordination.

Se mueven con acciones del jugador y se regeneran gradualmente (si no cambiaron ese turno) hacia su propio
baseline (`REGIME_BASELINE`: powerConcentration 30, pressFreedom 70, judicialIndependence 60, politicalPluralism 70,
civilLiberties 70, transparency 50, militarySubordination 60) a `REGIME_REGENERATION_RATE` (0,5) por mes.

Clasificacion (`regime.ts:classifyRegime`, en este orden; `avg` = promedio de las 7 metricas):
- Democracia plena: pressFreedom, judicialIndependence y politicalPluralism todas > `REGIME_FULL_DEMOCRACY` (70)
- Estado fallido: crimen > 80, corrupcion > 80, aprobacion < 15
- Dictadura: powerConcentration > 85 y avg < 20
- Democracia defectuosa: avg > `REGIME_DEFECTIVE_DEMOCRACY` (55)
- Regimen hibrido: avg > `REGIME_HYBRID` (35)
- Autoritarismo electoral: avg > `REGIME_AUTHORITARIAN` (20)
- Dictadura: avg ≤ 20

---

## Condiciones de fin de partida (`game-over.ts`)

| Condicion | Desencadenante |
|-----------|---------------|
| Estado fallido | crimen > 80, corrupcion > 80, aprobacion < 15 |
| Juicio politico | voto del Congreso (mocion) |
| Golpe de estado | riesgo > 50, con `riesgo = COUP_BASE_RISK (5) + 0,32·(100 − subordinacion militar) + 0,28·(100 − aprobacion) + 0,22·corrupcion − 0,15·impactoDefensa − 0,10·efectividadInteligencia` (constantes `COUP_*`, acotado a [0, 100]) |
| Renuncia forzada | aprobacion < 10 por 6 meses consecutivos |
| Perdida electoral | elecciones cada 5 anios: pierdes si el % de votos (aprobacion de cada clase ponderada por su poblacion) es < 50 % |
| Fin de mandato | **no existe** (decisión de diseño, SPEC §9): no hay límite de mandatos; las elecciones siguen cada 5 años mientras ganes |
| Asesinato | aprobacion < 15 + inteligencia con autonomia < 30 (prob. 3%/mes) |

---

## Donde ajustar

Para rebalancear la simulacion:

1. **Dificultad**: modifica `getPresetConfig` en `src/lib/game-factory.ts` (corrupcion inicial, frecuencia de eventos)
2. **Economia rapida/lenta**: `BALANCE.BASE_MONTHLY_INCOME_PER_CAPITA`, `INFLATION_DEFICIT_FACTOR`
3. **Aprobacion reactiva**: `APPROVAL_*` en balance.ts
4. **Eventos frecuentes**: umbrales en `events.ts:triggerRandomEvents`
5. **Regimen fragil/resistente**: velocidad de regeneracion en `regime.ts:regenerateRegimeMetrics`
6. **Programas de Salud y medicos**: `PROGRAM_*`, `HOSPITAL_*`, `MEDICAL_*`, `MEDICS_*` en balance.ts

---

## Ministerio de Educación — núcleo común (F3.1, sept 2026)

Primer ministerio profundizado siguiendo el patrón de registros que dejó
lista la Fase 1 (ver sección siguiente). Antes de F3.1, las sub-decisiones
`primaria`/`secundaria`/`superior`/`enfoqueSTEM`/`becas` existían en la UI
pero **ningún cálculo del motor las leía** — confirmado por grep antes de
empezar la sesión. `educationLevel` era solo `eficiencia × presupuesto`,
igual para cualquier reparto entre niveles.

**Las 4 piezas** (`src/lib/engine/education.ts`):

1. **Catálogo — `EducationLevel`** (PRIMARY/SECONDARY/TERTIARY):
   ```
   qualityIndex_nivel = EDUCATION_BASE
     + EDUCATION_EDU_FACTOR × ministryImpact × (shareNivel / 33.33) × teacherFactor
   enrollmentRate = EDUCATION_ENROLLMENT_BASE + factor×quality + factor×pobreza
   dropoutRate    = EDUCATION_DROPOUT_BASE - factor×quality + factor×pobreza
   completionRate = enrollmentRate × (1 - dropoutRate/100)
   ```
   Con reparto balanceado (33/33/34) y sin escasez de docentes, converge al
   mismo valor que el cálculo legacy — por eso `calculateAggregateEducationLevel`
   puede reemplazar a `calculateEducation` sin discontinuidad para partidas
   que nunca tocaron los sliders.

2. **Programas** — `SCHOLARSHIP_PROGRAM` (baja deserción en TERTIARY),
   `LITERACY_CAMPAIGN` (sube matrícula en PRIMARY), `TEACHER_TRAINING` (sube
   calidad en los 3 niveles). El toggle legacy `becas` se mantiene sin
   efecto por compatibilidad, igual que `vacunacion`/`saludMental` en Salud.

3. **Recursos** — Educación produce `teachers` (nivel TERTIARY) y los
   **autoconsume** (PRIMARY+SECONDARY necesitan planta docente): desinvertir
   en superior degrada la calidad de los OTROS niveles vía escasez, sin
   tocar `efficiency` de gestión. También produce `engineers`
   (TERTIARY × `enfoqueSTEM`) — sin consumidor todavía, se acumula a la
   espera de Economía-3/Infraestructura, igual que `medical_professionals`
   esperó a que existiera Salud.

4. **Crisis** — `TEACHER_STRIKE` (el nivel con peor `qualityIndex` sostenida
   puede entrar en huelga, penalidad temporal) y `BRAIN_DRAIN` (aprobación
   baja + stock de profesionales formados → parte emigra).

**Ajustar:** todas las constantes viven en el bloque
"Catálogo de niveles educativos (F3.1...)" de `balance.ts`, agrupadas por
sub-sistema (matrícula/deserción, producción de recursos, programas, crisis).

**Fuera de alcance de F3.1** (documentado, no implementado): LRD propios
(construcción de universidades, reformas curriculares) y desglose regional
del catálogo — quedan para una eventual profundización completa en Fase 4,
si Educación resulta elegida.

---

## Ministerio de Economía — núcleo común (F3.2, sept 2026)

Segundo ministerio profundizado con el patrón de registros. Antes de F3.2,
`gdp`/`inflation` eran fórmulas agregadas (`economy.ts:calculateGDP`,
`calculateInflationSimple`) que no distinguían sectores productivos, y el
organismo `CENTRAL_BANK` existía en el esquema **sin ninguna lógica que lo
leyera** — confirmado por grep antes de empezar la sesión. `PHASE2.md` §7
pedía resolver el modelo monetario; se adelantó a esta sesión en vez de
Fase 5, aprovechando que Economía ya estaba en el orden de la Fase 3.

**Las 4 piezas** (`src/lib/engine/economic-sectors.ts`):

1. **Catálogo — `EconomicSector`** (PRIMARY/INDUSTRIAL/SERVICES):
   ```
   productividad_sector = ECONOMY_SECTOR_BASE
     + ECONOMY_SECTOR_FACTOR × ministryImpact × policyModifier(sector, politicaIndustrial)
     - penalidadCrisisActiva
   outputShare_sector   → converge a un reparto proporcional a la
                          productividad relativa, con ECONOMY_SHARE_DRIFT_RATE
                          (5%/mes) para que no salte de golpe en un turno
   gdp = calculateGDPWithSectors(state)  → pondera cada outputShare por su
                                            productividad (factor 0-1)
   ```
   `politicaIndustrial` (0=proteccionismo, 100=apertura) ya existía como
   slider sin efecto; ahora sube INDUSTRIAL cerca de 0 y SERVICES cerca de
   100, simétrico alrededor del neutral (50). Con reparto neutral y sin
   crisis activas, converge al mismo orden de magnitud que el cálculo
   legacy — mismo criterio de continuidad que Educación.

2. **Modelo monetario** — resuelve `PHASE2.md` §7 y el organismo
   `CENTRAL_BANK` huérfano:
   ```
   dampingTasaInteres = 1 - (tasaInteres - ECONOMY_NEUTRAL_INTEREST_RATE)
                             × ECONOMY_INTEREST_RATE_DAMPING_FACTOR
   dampingBancoCentral = 1 - autonomyLevel/100 × effectiveness/100
                             × ECONOMY_CENTRAL_BANK_DAMPING_FACTOR
   inflation = clamp(inflationBase × dampingTasaInteres × dampingBancoCentral,
                      ECONOMY_INFLATION_DAMPING_MIN, ECONOMY_INFLATION_DAMPING_MAX) × base
   ```
   Sin `CENTRAL_BANK` en `organisms`, `dampingBancoCentral = 1.0` (sin
   cambio de comportamiento respecto a antes de F3.2) — mismo criterio de
   fallback que `resource-balance.ts` usa para ministerios sin perfil.

3. **Programas** — `EMPLOYMENT_PLAN`, `SME_CREDIT`, `EXPORT_PROMOTION`, uno
   por sector (PRIMARY/INDUSTRIAL/SERVICES respectivamente), cada uno sube
   `productivity` de su sector hacia un tope. **Decisión de diseño
   importante:** el diseño original de `EMPLOYMENT_PLAN` decrementaba
   `state.unemploymentRate` directamente; se descartó *antes* de escribirlo
   por el mismo bug documentado dos veces en `ISSUES.md` — PASO 4c
   (programas) corre antes de PASO 8 (indicadores desde cero), así que
   cualquier programa que toque un campo transitorio recalculado
   (`unemploymentRate`, `gdp`, `inflation`, `educationLevel`) queda borrado
   ese mismo turno. Los 3 programas de Economía tocan en cambio el campo
   PERSISTENTE `EconomicSector.productivity`, que PASO 8 **lee** para
   recalcular `gdp` — nunca lo sobrescribe. Confirmado con Antonio vía
   pregunta directa antes de implementar (ver commit F3.2).

4. **Recursos** — Economía produce `industrial_output`
   (`INDUSTRIAL.productivity × INDUSTRIAL.outputShare × ECONOMY_INDUSTRIAL_OUTPUT_FACTOR`),
   sin consumidor todavía — se acumula a la espera de Infraestructura
   (Fase 5), igual que `engineers` (Educación) espera a Economía-3/Infraestructura.

5. **Crisis** — `CAPITAL_FLIGHT` (inflación alta + transparencia baja →
   penalidad temporal de productividad, con duración en meses) y
   `BANK_RUN` (inflación muy alta + Banco Central débil/ausente →
   descuento inmediato de tesorería y penalidad a SERVICES, sin duración:
   el golpe es puntual, no una racha).

**Ajustar:** todas las constantes viven en el bloque "Sectores económicos y
modelo monetario (F3.2...)" de `balance.ts`, agrupadas por sub-sistema
(catálogo, monetario, programas, crisis).

**Fuera de alcance de F3.2** (documentado, no implementado): LRD propios
(planes de desarrollo sectorial plurianuales) y desglose regional del
catálogo — mismo criterio que Educación, quedan para Fase 4 si Economía
resulta elegida.

---

## ⚠️ BUGFIX post-F3.1/F3.2: catálogos deben usar drift, no snap (sept 2026)

Antes de empezar F3.3, se detectó por inspección (no por un test fallando)
que los 6 programas persistentes de F3.1/F3.2 (SCHOLARSHIP_PROGRAM,
LITERACY_CAMPAIGN, TEACHER_TRAINING, EMPLOYMENT_PLAN, SME_CREDIT,
EXPORT_PROMOTION) eran **no-ops reales**: `updateEducationLevels`/
`updateEconomicSectors` (PASO 8) recomputaban qualityIndex/enrollmentRate/
dropoutRate/productivity **de golpe** desde la fórmula ministerial,
ignorando el valor que el programa acababa de tocar en PASO 4c (antes).
Confirmado empíricamente con un test ad-hoc: con o sin programa activo, el
resultado de `updateEconomicSectors` era numéricamente idéntico.

Se coló porque cada `applyX()` se probaba en aislamiento (mutar + verificar
al instante) y ningún test ejercitaba la secuencia completa PASO 4c → PASO 8.

**Fix aplicado:** esos campos ahora CONVERGEN (drift) hacia el objetivo de
fórmula en vez de saltar de golpe — mismo patrón que ya usaba `outputShare`
desde F3.2 (`ECONOMY_SHARE_DRIFT_RATE`), generalizado al resto de campos que
los programas tocan (`EDUCATION_CATALOG_DRIFT_RATE`,
`ECONOMY_PRODUCTIVITY_DRIFT_RATE`). El bono de un programa activo ahora
persiste una fracción `(1 - DRIFT_RATE)` por turno en vez de desaparecer al
instante.

**Regla para cualquier catálogo nuevo de aquí en adelante (F3.3+): si un
programa puede tocar un campo del catálogo, ese campo DEBE converger por
drift hacia el objetivo de fórmula — nunca reemplazarlo de golpe.** Y el
test de ese programa debe simular la secuencia PASO 4c → PASO 8 (aplicar
el programa, luego llamar a `updateX(state)`), no solo probar `applyX()`
aislado — ver los tests de regresión en `education.test.ts`,
`economic-sectors.test.ts` y `security.test.ts` como plantilla.

**Nota aparte, no afectada por este bug:** los efectos de CRISIS (huelga
docente, fuga de capitales, etc.) no sufren este problema porque se aplican
en PASO 11, DESPUÉS del PASO 8 de ese mismo turno — el efecto sí persiste
hasta el próximo mes, momento en que se reaplica fresco mientras la crisis
siga activa (`remainingMonths > 0`). Solo los PROGRAMAS persistentes
(aplicados en PASO 4c, ANTES de PASO 8) tenían este problema.

---

## Ministerio de Seguridad — núcleo común (F3.3, sept 2026)

Tercer ministerio profundizado. Antes de F3.3, las sub-decisiones
`patrullajeUrbano`/`politicaDrogas`/`inversionCarceles` existían en la UI
pero **ningún cálculo del motor las leía** — `crimeRate` solo dependía de
eficiencia×pobreza×desempleo (`calculateCrime`, indicators.ts).

**Las 4 piezas** (`src/lib/engine/security.ts`):

1. **Catálogo — `SecurityCategory`** (VIOLENT/PROPERTY/DRUG_TRAFFICKING):
   ```
   incidencia_VIOLENT/PROPERTY = BASE − EFICIENCIA_FACTOR × ministryImpact × patrullajeUrbano/100
                                  + factor×pobreza (+ factor×desempleo en PROPERTY)
   incidencia_DRUG_TRAFFICKING = BASE − EFICIENCIA_FACTOR × ministryImpact
                                  × (1 + represividad × BONUS_REPRESIVO)
   incidencia -= clearanceRate_mes_anterior × DETERRENCE_FACTOR   (deterrencia)
   clearanceRate = BASE + EFICIENCIA_FACTOR×ministryImpact + INVERSION_FACTOR×inversionCarceles
   ```
   `incidenceRate`/`clearanceRate` usan DRIFT desde el día 1 (lección del
   bugfix de arriba) — `SECURITY_CATALOG_DRIFT_RATE`.

2. **Tensión eficacia vs libertades civiles** (SPEC §4.1, señalada por el
   plan como la razón de ser de este ministerio): `politicaDrogas`
   represiva suprime `DRUG_TRAFFICKING` de forma directa, pero
   `applyDrugPolicyRegimePressure` presiona `regimeMetrics.civilLiberties`
   a la baja cada mes mientras se mantenga esa postura (postura preventiva
   la recupera levemente). `civilLiberties` es un campo que
   `calculateRegimeMetrics` ACUMULA vía deltas (no lo recalcula de cero
   cada turno, a diferencia de `crimeRate`/`gdp`/`educationLevel`), así que
   tocarlo directamente aquí es seguro — pero debe aplicarse DESPUÉS de
   `regenerateRegimeMetrics` en `turn.ts`, no antes: si se aplica antes,
   `regenerateRegimeMetrics` compara el valor contra sí mismo como "sin
   cambios este turno" y la regeneración pasiva lo cancela parcialmente.

3. **Programas** — `COMMUNITY_POLICING` (baja VIOLENT+PROPERTY),
   `ANTI_TRAFFICKING_TASKFORCE` (baja DRUG_TRAFFICKING), `PRISON_REFORM`
   (sube clearanceRate en las 3 categorías).

4. **Recursos** — produce `prison_capacity` (inversionCarceles ×
   ministryImpact), sin consumidor todavía — espera a Justicia (F3.5),
   igual que `industrial_output` esperó a Infraestructura.

5. **Crisis** — `ORGANIZED_CRIME_ESCALATION` (tráfico + violencia altos a
   la vez → pico temporal de VIOLENT) y `PRISON_RIOT` (poca capacidad
   carcelaria + baja inversión → golpe puntual a libertades civiles; la
   aprobación ya baja sola vía `severity` del evento, no hace falta
   tocarla a mano).

**Ajustar:** todas las constantes viven en el bloque "Ministerio de
Seguridad — catálogo..." de `balance.ts`.

**Fuera de alcance de F3.3** (documentado, no implementado): LRD propios y
desglose regional del catálogo — mismo criterio que Educación/Economía.
`clearanceRate` queda calculado y usado para deterrencia, pero su consumo
real por Justicia (reducir reincidencia, acelerar casos) se implementa en
F3.5 cuando se resuelva la deuda de corrupción pre/post-judicial
(`KNOWN_ISSUES.md` #1).

---

## Ministerio de Defensa — núcleo común (F3.4, sept 2026)

Cuarto ministerio profundizado. Antes de F3.4, `tropasActivas`/
`gastoEquipamiento`/`servicioMilitar` existían en la UI pero **ningún
cálculo del motor las leía** — el riesgo de golpe (`game-over.ts`) solo
usaba `efficiency×budgetPercent` del ministerio, agregado, sin generales
individuales. Resuelve el TODO histórico de
`resource-balance.ts`/`game-factory.ts`: *"generales individuales con
lealtad y facción hacen emergente golpe_estado, hoy un roll de
probabilidad"*.

**Las 4 piezas** (`src/lib/engine/defense.ts`):

1. **Catálogo — `DefenseBranch`** (ARMY/NAVY/AIR_FORCE):
   ```
   readiness_rama = BASE + EFICIENCIA_FACTOR × ministryImpact × equipmentBonus(rama)
     donde equipmentBonus(ARMY) = 1 (estable)
           equipmentBonus(NAVY|AIR_FORCE) = 1 + gastoEquipamiento/100 × BONUS (capital-intensivas)
   loyalty_rama = BASE + SUBORDINACION_FACTOR × regimeMetrics.militarySubordination
                       − CORRUPCION_FACTOR × ministry.internalCorruption
   ```
   `readiness`/`loyalty` usan DRIFT desde el día 1 (`DEFENSE_CATALOG_DRIFT_RATE`)
   — ver la sección de bugfix de F3.1/F3.2 más arriba.

2. **Golpe de estado emergente**: `game-over.ts` **no reemplaza** su
   `defenseImpact` existente (sigue usando `efficiency×budgetFactor`, para
   no romper los tests ya calibrados contra esa fórmula) — en cambio,
   `calculateLoyaltyCoupRiskModifier(state.defenseBranches)` se SUMA como
   término adicional a `coupRisk`, usando la rama **más desleal**, no el
   promedio: un solo general descontento ya es un riesgo, aunque las otras
   dos ramas sean leales. Sin catálogo (partidas previas a F3.4), el
   modificador es 0 — compatibilidad total con partidas/tests existentes.

3. **Programas** — `MILITARY_MODERNIZATION` (sube readiness en las 3
   ramas), `OFFICER_LOYALTY_PROGRAM` (sube loyalty en las 3 ramas),
   `CIVIC_ACTION_PROGRAM` (inyecta directo al **stock** de
   `infrastructure_capacity` — a diferencia de los otros 2, toca un
   recurso, no el catálogo: los stocks de recursos son acumuladores
   aditivos por diseño (`stock[t] += prod[t] − cons[t]`, ver cabecera de
   `resource-balance.ts`), así que no sufren el bug de PASO 4c/PASO 8 y no
   necesitan drift).

4. **Recursos** — Defensa produce Y consume `soldiers` (auto-loop, igual
   que Educación con teachers): conscripción de `tropasActivas` (duplicada
   si `servicioMilitar` está activo) vs. sostenimiento de esas mismas
   tropas. También produce `infrastructure_capacity` (cuerpo de ingenieros
   militares), sin consumidor todavía — espera a Infraestructura (Fase 5).
   Ambos tipos de recurso YA estaban declarados en `RESOURCE_TYPES` desde
   antes de F3.1 (`soldiers`/`infrastructure_capacity`, bonusX calibrado),
   esperando a que Defensa les diera un perfil — resuelve el TODO histórico.

5. **Crisis** — `GENERAL_DEFECTION` (loyalty crítica en alguna rama + baja
   subordinación militar general → penaliza readiness de esa rama
   temporalmente y presiona `militarySubordination` de inmediato, mismo
   patrón que `PRISON_RIOT` con `civilLiberties`) y `EQUIPMENT_CRISIS`
   (gasto muy bajo + readiness de NAVY ya deteriorada → golpe puntual de
   tesorería y readiness, como `BANK_RUN`).

**Ajustar:** todas las constantes viven en el bloque "Ministerio de
Defensa — catálogo de ramas militares" de `balance.ts`.

**Fuera de alcance de F3.4** (documentado, no implementado): oficiales
individuales con nombre/facción propia por rama (el TODO histórico hablaba
de "generales", aquí se modela a nivel de rama agregada, no de individuo —
paridad total con Salud llevaría a un roster de oficiales, candidato para
Fase 4 si Defensa resulta elegida), LRD propios (construcción de bases,
programas de misiles) y desglose regional del catálogo.

---

## Ministerio de Justicia — núcleo común (F3.5, sept 2026)

Quinto ministerio profundizado. Antes de F3.5, `juecesContratados`/
`prioridadCorrupcion`/`durezaPenal` existían en la UI pero **ningún cálculo
del motor las leía**. Al empezar la sesión se investigó primero
`KNOWN_ISSUES.md` #1 (corrupción pre/post-judicial), que el plan asignaba
explícitamente a esta sesión — **resultó ya resuelto por un refactor
anterior no documentado**: `turn.ts` tenía un `globalCorruption`/
`classifyRegime` completamente muertos (confirmado por ESLint), y la
clasificación de régimen real vive hace tiempo solo en `snapshot.ts`
PASO 14 y `game-over.ts` PASO 15, ambos después de `advanceJudicialCases`
(PASO 9) — ya usaban corrupción post-judicial de forma consistente. Se
eliminó el código muerto y se marcó el issue resuelto, sin tocar lógica.

**Las 4 piezas** (`src/lib/engine/justice-caseload.ts`):

1. **Catálogo — `JusticeCaseload`** (CORRUPTION/CRIMINAL/CIVIL, mismos
   valores que el enum `CaseType` ya existente):
   ```
   backlogRate_tipo = BASE − EFICIENCIA_FACTOR × ministryImpact × allocation(tipo)
                          + CASELOAD_FACTOR × casosActivosReales(tipo)
   convictionRate_tipo = BASE + EFICIENCIA_FACTOR × ministryImpact × allocation(tipo)
                              + DUREZA_FACTOR × durezaPenal   (solo CORRUPTION/CRIMINAL, no CIVIL)
   ```
   `allocation(tipo)`: CORRUPTION y CRIMINAL **compiten** por la misma
   dotación judicial vía `prioridadCorrupcion` (SPEC §4.1); CIVIL recibe
   asignación fija, ajena al slider. A diferencia de los catálogos
   anteriores, `backlogRate` **lee datos reales** de
   `state.judicialCases` (conteo de casos no cerrados de ese tipo), no
   solo fórmulas ministeriales — por eso se actualiza en PASO 9 (justo
   después de `advanceJudicialCases`/`openAutoCases`), no en PASO 8 como
   los demás catálogos: debe reflejar los casos ya avanzados/cerrados/
   abiertos ese mismo mes, mismo criterio de frescura que llevó a
   resolver `KNOWN_ISSUES.md` #1. `backlogRate`/`convictionRate` usan
   DRIFT desde el día 1 (`JUSTICE_CATALOG_DRIFT_RATE`).

   **Decisión de diseño deliberada:** el catálogo NO reescribe
   `generateVerdict`/`getPhaseThreshold` (`justice.ts`, el sistema de
   simulación caso-por-caso con tests extensos ya calibrados) — es una
   capa nueva encima, más barata y sin riesgo de romper esa simulación.

2. **Programas** — `ANTI_CORRUPTION_TASKFORCE` (baja backlog de
   CORRUPTION), `FAST_TRACK_COURTS` (baja backlog de CRIMINAL),
   `JUDICIAL_TRAINING_PROGRAM` (sube convictionRate en los 3 tipos).

3. **Recursos** — Justicia **consume** `prison_capacity` (producido por
   Seguridad desde F3.3, sin consumidor hasta ahora — resuelve el TODO
   explícito dejado en esa sesión). Demanda proporcional a
   backlog×condena en los tipos penales (CORRUPTION+CRIMINAL). Justicia
   no produce ningún recurso nuevo todavía.

4. **Crisis** — `JUDICIAL_BACKLOG_CRISIS` (backlog crítico en algún tipo +
   baja eficiencia → penaliza convictionRate de ese tipo temporalmente,
   casos caen por prescripción) e `IMPUNITY_SCANDAL` (convictionRate de
   CORRUPTION muy baja + independencia judicial ya débil → golpe puntual
   a `regimeMetrics.judicialIndependence`, mismo patrón que
   `applyDrugPolicyRegimePressure`/`PRISON_RIOT` en Seguridad).

**Ajustar:** todas las constantes viven en el bloque "Ministerio de
Justicia — catálogo de tipos de caso" de `balance.ts`.

**Test adicional de esta sesión (no específico de Justicia):** se
encontraron 5 tests en `resource-balance.test.ts` que usaban una clave de
ministerio REAL (`AGRICULTURE`, `ECONOMY`, luego `JUSTICE`) como placeholder
para probar el fallback "ministerio sin perfil registrado" — cada
profundización de esa clave real (F3.2, F3.4, F3.5) rompía el test. Se
reemplazaron TODOS por una clave sintética `TEST_UNPROFILED_MINISTRY*`
fuera del roster de 8 ministerios, que ningún `MINISTRY_RESOURCE_PROFILES`
podrá reclamar nunca — deja esos tests a prueba de F3.6/F3.7 también.

**Fuera de alcance de F3.5** (documentado, no implementado): conectar
`convictionRate`/`backlogRate` con la deterrencia de
`SecurityCategory.clearanceRate` (Seguridad, F3.3) de forma bidireccional
— se evaluó pero se descartó por el riesgo/costo de tocar fórmulas y tests
ya calibrados de otro ministerio fuera del alcance mínimo de "núcleo
común"; candidato de Fase 4 si Justicia o Seguridad resultan elegidas. LRD
propios y desglose regional del catálogo, mismo criterio que los
ministerios anteriores.

---

## Ministerio de Agricultura — núcleo común (F3.6, sept 2026)

Sexto ministerio profundizado — único con solo 2 sub-decisiones en el SPEC
(`subsidioPequenoProductor`, `infraestructuraRural`), de ahí un catálogo de
2 sectores en vez de 3. Antes de F3.6 esas sub-decisiones eran inertes, y
`calculateFoodSecurity` (indicators.ts) tenía un gap documentado en SPEC
§5: *"función de Agricultura.eficiencia, **importaciones**"* — nunca leía
importaciones, pese a que `trade.ts` (sistema genérico desde Salud-3B-i) lo
hubiera permitido sin cambios.

**Las 4 piezas** (`src/lib/engine/agriculture.ts`):

1. **Catálogo — `AgricultureSector`** (SMALLHOLDER/AGROINDUSTRY):
   ```
   yield_SMALLHOLDER  = BASE + EFICIENCIA_FACTOR × ministryImpact × (subsidioPequenoProductor/100)
                             + INFRA_FACTOR_SMALLHOLDER × infraestructuraRural   (factor mayor)
   yield_AGROINDUSTRY = BASE + EFICIENCIA_FACTOR × ministryImpact × ((100-subsidioPequenoProductor)/100)
                             + INFRA_FACTOR_AGROINDUSTRY × infraestructuraRural  (factor menor)
   ```
   SMALLHOLDER y AGROINDUSTRY **compiten** por `subsidioPequenoProductor`
   (SPEC §4.1: "subsidios al pequeño productor vs grandes empresas");
   SMALLHOLDER se beneficia más de `infraestructuraRural` (caminos para
   llegar al mercado) que AGROINDUSTRY (logística propia — su
   modernización real llega vía el consumo de `industrial_output`, pieza 3
   abajo). `yield`/`landShare` usan DRIFT desde el día 1
   (`AGRICULTURE_CATALOG_DRIFT_RATE`, `AGRICULTURE_LAND_SHARE_DRIFT_RATE`
   — mismo patrón que `productivity`/`outputShare` en Economía).

2. **Seguridad alimentaria con importaciones** — resuelve el gap de SPEC
   §5: `calculateFoodSecurityWithTrade` reemplaza el `calculateFoodSecurity`
   legacy, combinando el rendimiento ponderado del catálogo con
   `calculateFoodImportCoverage` (volumen importado del nuevo bien
   `granos_basicos`, categoría `AGRICULTURAL_STAPLE`, entre demanda
   poblacional — con tope, `FOOD_SECURITY_IMPORT_COVERAGE_CAP`). Solo hizo
   falta una categoría nueva de `TradeGoodCategory` — `trade.ts` en sí no
   se tocó, confirmando que ya era genérico como decía el plan.
   ⚠️ **Limitación conocida:** `ensureSeedIntegrity` siembra bienes
   comerciables solo si el conteo total es 0 — partidas ya existentes con
   los 2 bienes de Salud (`medicamentos_*`) no recibirán `granos_basicos`
   retroactivamente. Fuera de alcance de esta sesión arreglar la
   granularidad de ese backfill; documentado para cuando se necesite.

3. **Programas** — `SMALLHOLDER_SUPPORT_PROGRAM` (sube yield de
   SMALLHOLDER), `AGRIBUSINESS_MODERNIZATION` (sube yield de AGROINDUSTRY),
   `RURAL_INFRASTRUCTURE_PROGRAM` (sube yield en ambos, en menor medida).

4. **Recursos** — Agricultura **consume** `industrial_output` (producido
   por Economía desde F3.2, sin consumidor hasta ahora — resuelve otro
   TODO dangling): mecanización, proporcional al peso de AGROINDUSTRY
   (SMALLHOLDER depende mucho menos). Agricultura no produce ningún
   recurso nuevo todavía.

5. **Crisis** — `DROUGHT` (riego débil → penaliza yield en ambos sectores
   temporalmente) y `CROP_BLIGHT` (el sector con peor yield sostenido
   sufre una plaga, mismo patrón que `TEACHER_STRIKE`).

**Ajustar:** todas las constantes viven en el bloque "Ministerio de
Agricultura — catálogo de sectores" de `balance.ts`.

**Fuera de alcance de F3.6** (documentado, no implementado): implementar
el lado EXPORT de `trade.ts` (`processTradeFlows` hoy solo procesa
`IMPORT`, `direction !== "IMPORT"` se salta explícitamente) — hubiera sido
necesario para que Agricultura *exporte* excedente agrícola, pero es una
función nueva sustancial en un archivo compartido con Salud, fuera del
alcance mínimo de "núcleo común"; candidato de Fase 4/5. LRD propios y
desglose regional del catálogo, mismo criterio que los ministerios
anteriores.

---

## Ministerio de Desarrollo Social — núcleo común (F3.7, sept 2026) — cierra la Fase 3

Séptimo y último ministerio de la Fase 3 — con esto los 7 ministerios
(`HEALTH, EDUCATION, ECONOMY, DEFENSE, SECURITY, JUSTICE, AGRICULTURE,
SOCIAL_DEVELOPMENT`) tienen núcleo común. Antes de F3.7,
`focalizacion`/`prioridadNinos`/`prioridadAdultosMayores`/`prioridadMujeres`
eran inertes — `calculatePoverty` (indicators.ts) ya leía la eficiencia del
ministerio (`getMinistryImpact("desarrollo_social")`), pero nunca las
sub-decisiones en sí.

**Las 4 piezas** (`src/lib/engine/social-development.ts`):

1. **Catálogo — `SocialProgramCoverage`** (CHILDREN/ELDERLY/WOMEN, 1:1 con
   las 3 sub-decisiones de prioridad demográfica):
   ```
   coverageRate_grupo      = BASE + EFICIENCIA_FACTOR × ministryImpact × (prioridad_grupo/100)
                                  + UNIVERSAL_BONUS × focalizacion
   effectivenessRate_grupo = BASE + EFICIENCIA_FACTOR × ministryImpact
                                  + TARGETING_BONUS × (100 − focalizacion)
   ```
   **Tensión focalización vs universalidad real** (SPEC §4.1): en la UI,
   `focalizacion` va de 0=Focalizado (leftLabel) a 100=Universal
   (rightLabel) — universal amplía `coverageRate` pero diluye
   `effectivenessRate` por persona alcanzada; focalizado hace lo opuesto.
   Clásico trade-off de política social real, ahora mecánicamente vivo.
   `coverageRate`/`effectivenessRate` usan DRIFT desde el día 1
   (`SOCIAL_CATALOG_DRIFT_RATE`).

2. **Pobreza con impacto real de programas sociales** —
   `calculatePovertyWithSocialPrograms` extiende `calculatePoverty` (legacy)
   con un segundo término: `− SOCIAL_POVERTY_REDUCTION_FACTOR ×
   promedio(coverageRate × effectivenessRate)` de los 3 grupos. Mismo
   patrón que `calculateFoodSecurityWithTrade` en Agricultura — el legacy
   sigue calculando la base, el catálogo aporta el término que antes
   faltaba.

3. **Programas** — `CHILD_WELFARE_PROGRAM`, `ELDERLY_PENSION_PROGRAM`,
   `WOMEN_EMPOWERMENT_PROGRAM` — cada uno sube `coverageRate` de su grupo.

4. **Recursos** — Desarrollo Social **consume** `engineers` (producido por
   Educación desde F3.1, sin consumidor hasta ahora): construcción y
   mantenimiento de infraestructura social (centros comunitarios,
   guarderías, centros de día), proporcional a la cobertura total.

5. **Crisis** — `WELFARE_FRAUD_SCANDAL` (corrupción interna alta +
   efectividad promedio baja → penaliza coverageRate de los 3 grupos
   temporalmente y presiona `regimeMetrics.transparency` de inmediato,
   mismo patrón que `IMPUNITY_SCANDAL`) y `MARGINALIZED_GROUP_PROTEST` (el
   grupo con peor cobertura + pobreza nacional alta → protesta, penaliza
   `effectivenessRate` de ese grupo, mismo patrón que `TEACHER_STRIKE`).

**Ajustar:** todas las constantes viven en el bloque "Ministerio de
Desarrollo Social — catálogo de cobertura" de `balance.ts`.

**Nota de diseño, no específica de esta sesión:** `calculateSocialMobility`
(indicators.ts, mueve población entre las 4 clases sociales) sigue usando
`calculateEducation`/`calculateGDP` **legacy** internamente, no los
agregados de catálogo de F3.1/F3.2 — inconsistencia preexistente detectada
pero **no corregida aquí**, por ser tangencial a Desarrollo Social y
arriesgar cambiar el comportamiento de un sistema ya funcionando fuera del
alcance de esta sesión. Candidato de limpieza en Fase 4.

**Fuera de alcance de F3.7** (documentado, no implementado): LRD propios y
desglose regional del catálogo, mismo criterio que los 6 ministerios
anteriores.

---

## ✅ Fase 3 completa (sept 2026): los 7 ministerios tienen núcleo común

F3.1 Educación → F3.2 Economía → F3.3 Seguridad → F3.4 Defensa → F3.5
Justicia → F3.6 Agricultura → F3.7 Desarrollo Social. Cada uno con
catálogo propio (reemplazando un indicador agregado inerte o llenando un
gap de SPEC), 2-3 programas persistentes, una entrada de recurso
cross-ministry (mayoría resolviendo un TODO dejado por una sesión
anterior) y 2 crisis propias — siguiendo al pie de la letra el contrato de
"Cómo profundizar un ministerio" documentado abajo, sentado en Fase 1.

Un bug real de alcance transversal (programas persistentes borrados por
PASO 8, ver el bugfix documentado más arriba) se encontró y corrigió a
mitad de la fase, y la regla que dejó ("todo catálogo nuevo usa drift
desde el día 1, todo programa tiene un test que simula PASO 4c → PASO
8/9") se aplicó sin excepciones en F3.3-F3.7.

**Siguiente paso del plan:** Fase 4 (elegir 2-3 ministerios para
profundizar al nivel de Salud, decisión pendiente de playtesting) o Fase 5
(`PHASE2.md` — geopolítica, infraestructura+regiones, resto).

---

## Ministerio de Infraestructura — núcleo común (F5.1, sept 2026)

Primera sesión de Fase 5, elegida por Antonio tras el cierre de la Fase 3.
A diferencia de F3.1-F3.7 (que profundizaban uno de los 8 ministerios
originales), esta sesión **siembra un ministerio nuevo**:
`INFRASTRUCTURE` ya estaba en el enum `MinistryKey` desde el esquema
original del proyecto, pero `generateMinistries()` nunca lo creaba — igual
que el modelo `Infrastructure` (ENERGY/WATER/ROADS/RAIL/INTERNET/HOUSING),
que existía en el esquema desde el inicio sin seed ni lógica.

**Antes de programar, se corrigió `PHASE2.md`**, que tenía 2 ítems
desactualizados por sesiones anteriores: #2 Enfermedades (resuelto en
Salud-3A/3B) y #7 Inflación completa (resuelto en F3.2) — ambos marcados
✅ ahora, con referencia a la sesión que los cerró.

**Las 4 piezas** (`src/lib/engine/infrastructure.ts`):

1. **Catálogo — `Infrastructure`** (6 tipos, ya en el enum
   `InfrastructureType` desde el esquema original):
   ```
   coveragePercent_tipo = BASE + EFICIENCIA_FACTOR × ministryImpact
                               + ALIGNMENT_FACTOR × alignment(tipo, priorizacionUrbanoRural)
                               + NEW_CONSTRUCTION_FACTOR × (100 − inversionMantenimiento)/100
   condition_tipo       = BASE + EFICIENCIA_FACTOR × ministryImpact
                               + MAINTENANCE_FACTOR × inversionMantenimiento/100
   ```
   **Tensión real, no una sola palanca que sube todo:** cada tipo tiene una
   afinidad urbana/rural natural (`INFRASTRUCTURE_URBAN_WEIGHT` — RAIL/
   INTERNET más urbanos, ROADS/WATER más rurales, ENERGY/HOUSING
   intermedios) y `alignment()` premia acercar `priorizacionUrbanoRural` a
   esa afinidad — priorizar un extremo maximiza los tipos afines y
   descuida los opuestos. `inversionMantenimiento` tensiona coveragePercent
   (sube con obra nueva) contra condition (sube con mantenimiento
   preventivo) — otro trade-off real, no un dial que solo suma.
   `coveragePercent`/`condition` usan DRIFT desde el día 1
   (`INFRASTRUCTURE_CATALOG_DRIFT_RATE`).

2. **PIB con bono de infraestructura** — `calculateGDPWithInfrastructure`
   extiende `calculateGDPWithSectors` (Economía, F3.2) con un factor
   multiplicativo por calidad ponderada del catálogo (`coveragePercent ×
   condition` promedio de los 6 tipos). Mismo patrón que las extensiones
   de Fase 3: el legacy sigue calculando la base, esta capa aporta el
   término que faltaba (PHASE2.md §3: "efectos en economía").

3. **Programas** — `RURAL_ELECTRIFICATION_PROGRAM` (sube coveragePercent
   de ENERGY), `BROADBAND_EXPANSION_PROGRAM` (sube coveragePercent de
   INTERNET), `INFRASTRUCTURE_MAINTENANCE_PROGRAM` (sube condition en los
   6 tipos).

4. **Recursos** — INFRASTRUCTURE **consume** `infrastructure_capacity`
   (producido por Defensa desde F3.4, sin consumidor hasta ahora — "espera
   a Infraestructura (Fase 5)", literal en el código de esa sesión — cierra
   ese TODO explícito). Demanda proporcional a la cobertura total en
   expansión.

5. **Crisis** — `INFRASTRUCTURE_COLLAPSE` (el tipo con peor condition
   sostenida falla, penaliza coveragePercent temporalmente + golpe puntual
   de tesorería, mismo patrón que `EQUIPMENT_CRISIS`) y `BLACKOUT_CRISIS`
   (ENERGY con condition Y coverage críticos a la vez → penaliza
   productivity de los 3 sectores económicos por igual, cruzando a
   `economicSectors` directamente — mismo criterio que otras crisis que
   tocan campos compartidos de otro ministerio).

**División regional** (PHASE2.md §5, capa de lectura nueva, no reemplaza
el agregado nacional): `calculateRegionalPoverty`/
`calculateRegionalPovertyBreakdown` combinan `state.povertyRate` (nacional)
con el perfil propio de cada región (`povertyRate`/`povertyModifier`,
sembrados desde Salud-3A pero solo leídos por Salud hasta ahora). Es
informativo/analítico — `state.povertyRate` sigue siendo el único valor
que el resto del motor consume, sin cambios de comportamiento.

**Complicación resuelta al sembrar un ministerio nuevo (no una
profundización):** `generateOfficials()` genera exactamente 8 `MINISTER`
en los índices 0-7, y varios índices posteriores están hardcodeados en
`seed-game.ts` (`JUDGE` 8-10, `PROSECUTOR` 11-13, `GENERAL` 14,
`MINISTRY_DIRECTOR` de Salud 15-17). El noveno ministro se agregó **al
final** del array (índice 18) en vez de entre los 8 originales,
precisamente para no correr esos índices — y `seed-game.ts` se ajustó para
mapear el noveno ministerio a ese último official explícitamente, no por
índice secuencial. `generateMinistries()` también se rebalanceó
(`budgetPercent` de los 8 originales bajado 1pt cada uno, INFRASTRUCTURE
entra con 6%) para mantener la suma en 100.

**Registro de UI:** a diferencia de F3.1-F3.7 (que solo tocaban el
`case` de `sub-decisions.tsx` para un ministerio ya listado), sembrar un
ministerio nuevo requirió agregar `INFRASTRUCTURE` a 6 mapas de
nombre/color/ícono repetidos en otros tantos componentes
(`budget-slider.tsx`, `negotiation-panel.tsx`, `minister-selector.tsx`,
`ministry-view.tsx`, `dashboard/page.tsx`, `ministerios/page.tsx`,
`ministerios/[key]/page.tsx`) — ninguno de esos mapas es generado desde un
único origen de verdad; quedó así, no se generalizó (mismo criterio de
alcance mínimo que el resto de la sesión).

**Ajustar:** todas las constantes viven en el bloque "Ministerio de
Infraestructura — catálogo" de `balance.ts`.

**Limitación conocida, documentada:** `ensureSeedIntegrity` siembra el
**catálogo** `Infrastructure` (6 filas) para partidas existentes que no lo
tengan, pero **no crea un `Ministry` row de INFRASTRUCTURE** para esas
partidas (eso requeriría también un `Official` nuevo y excede el alcance
de un backfill de catálogo) — mismo criterio que la limitación ya
documentada en F3.6 sobre `granos_basicos`. Sin ministerio, las fórmulas
usan su fallback normal (`ministryImpact=25`, sub-decisiones por defecto),
así que el catálogo sigue siendo coherente, solo menos jugable hasta que
la partida se recree.

**Fuera de alcance de F5.1** (documentado, no implementado): vista
`/infraestructura` dedicada (PHASE2.md la sugiere; el catálogo ya se lee
en el panel de ministerio genérico vía `InfrastructureDecisions`, una
vista con mapa conceptual de regiones queda para una sesión de pulido);
`maintenanceCost` del modelo `Infrastructure` es puramente informativo, no
se descuenta del tesoro por separado (el presupuesto ya se descuenta vía
`budgetPercent` genérico, igual que los otros 8 ministerios); conectar
infraestructura a esperanza de vida/salud (PHASE2.md menciona "calidad de
vida" además de economía) — solo se conectó a PIB, candidato de
profundización futura.

---

## Geopolítica (F5.2, sept 2026)

Segunda sesión de Fase 5 — PHASE2.md la marca como "mayor impacto de fase
2". Cierra el bucle que SPEC §4.6 define pero el motor nunca implementó:
**la deriva autoritaria no tenía ningún costo externo**, pese a que
`sanctionsMultiplier` ya existía como campo de `GameState` desde antes de
esta sesión — con un TODO explícito en `TRADE_SANCTIONS_MULTIPLIER`
(`balance.ts`) — y `trade.ts` ya lo aplicaba a los flujos de importación.
Solo faltaba **quién lo calculara**.

**Decisión de alcance deliberada:** no se creó el ministerio
`FOREIGN_AFFAIRS` en esta sesión. PHASE2.md ordena Geopolítica ANTES de
"ministerios nuevos" (ítem #4), y su propio texto de integración habla de
"funciones de relación diplomática, sanciones, alianzas" — no de sembrar
un ministerio. `Country`/`Treaty` (ya en el esquema desde el inicio del
proyecto, sin seed ni lógica) se modelan como mecánica **automática**
derivada de política doméstica (`regimeType`), sin panel de decisiones ni
programas propios todavía — por eso esta sesión no sigue el contrato de 4
piezas de "núcleo común" al pie de la letra (no hay recurso cross-ministry
ni programas: no hay ministerio dueño que los declare).

**Las piezas** (`src/lib/engine/geopolitics.ts`):

1. **`calculateRegimeType`** — misma clasificación que usa `snapshot.ts`
   (`classifyRegime` con crimen agregado F3.3, corrupción de officials,
   aprobación general), recalculada aquí porque `regimeType` es derivado,
   no un campo persistido de `GameState`.

2. **`calculateSanctionsMultiplier`** — resuelve el TODO histórico:
   ```
   Democracia plena:        0.85  (comercio favorable)
   Democracia defectuosa:   0.95
   Régimen híbrido:         1.00  (neutral, sin cambios de comportamiento)
   Autoritarismo electoral: 1.20  (SPEC: "sanciones internacionales suaves")
   Dictadura:               1.50  (SPEC: "sanciones duras")
   Estado fallido:          1.70
   ```
   **Orden de aplicación importante:** se calcula en PASO 8 de `turn.ts`,
   *después* de que PASO 5c (`trade.ts`) ya usó el `sanctionsMultiplier`
   vigente al INICIO de este turno (fijado por el PASO 8 del turno
   anterior). Deliberado, no un bug de orden: aplicar el régimen de este
   turno a un paso que ya corrió sería retroactivo — el efecto del régimen
   sobre el comercio exterior tiene un mes de rezago natural, igual que
   otras cascadas de indicadores en el motor.

3. **`calculateGDPWithGeopolitics`** — extiende
   `calculateGDPWithInfrastructure` (F5.1) con el bono/penalidad de
   inversión extranjera por régimen (SPEC §4.6: *"Democracia plena:
   inversión extranjera +20%"*). Tercer eslabón de una cadena de
   extensiones que ya lleva `calculateGDPWithSectors` (F3.2) →
   `calculateGDPWithInfrastructure` (F5.1) → `calculateGDPWithGeopolitics`
   (F5.2) — cada fase agrega su término sin reescribir la anterior.

4. **Catálogo — `Country`** (5 países vecinos, ya en el esquema):
   `relationStatus` es un **enum discreto** (ALLY/NEUTRAL/HOSTILE), no un
   número — no puede usar drift continuo como los catálogos de la Fase 3.
   En su lugar, cada mes hay una probabilidad
   (`GEOPOLITICS_RELATION_SHIFT_PROB`) de avanzar **un escalón** (no saltar
   directo) hacia el estado objetivo que implica el régimen actual
   (demócrata → ALLY, híbrido → NEUTRAL, autoritario/dictadura/fallido →
   HOSTILE) — mismo espíritu de "no saltar de golpe" que el resto de los
   catálogos, adaptado a un campo categórico vía un state-machine
   probabilístico en vez de una fórmula continua.

5. **Crisis — `DIPLOMATIC_ISOLATION`**: mayoría de países en relación
   HOSTILE + régimen autoritario/dictatorial/fallido → penaliza
   productivity de SERVICES (el sector más expuesto al comercio exterior)
   de inmediato, cruzando a `economicSectors` — mismo criterio que
   `BLACKOUT_CRISIS` (F5.1). Registrada bajo la clave sintética
   `GEOPOLITICS` en `CRISIS_DETECTORS`, que no corresponde a ningún
   `MinistryKey` real — el registro es un `Record<string, CrisisDetector[]>`
   genérico; `turn.ts` itera `Object.values()`, ignora las claves.

**Ajustar:** todas las constantes viven en el bloque "Geopolítica" de
`balance.ts`.

**Fuera de alcance de F5.2** (documentado, no implementado): `Treaty`
(firma de alianzas/pactos por decisión del jugador) — sin ministerio
`FOREIGN_AFFAIRS` no hay panel natural donde exponerlo como programa;
candidato de F5.3 cuando se siembren los ministerios de Fase 2 restantes.
Relación bidireccional completa (que las acciones del jugador con un país
específico, no solo el régimen agregado, muevan `relationStatus`) —
`militaryPower`/`economicPower` por país quedan estáticos, sin lógica de
crecimiento propia.

---

## Resto de Fase 2 — 5 ministerios nuevos (F5.3, sept 2026) — cierra PHASE2.md

Última sesión de Fase 5. Siembra los 5 ministerios de PHASE2.md §4 que
faltaban (`FOREIGN_AFFAIRS`, `ENVIRONMENT`, `LABOR`, `CULTURE`,
`SCIENCE_TECH` — ya en el enum `MinistryKey` desde el inicio del proyecto,
igual que `INFRASTRUCTURE` en F5.1). **Sin migración de esquema**: a
diferencia de los 9 ministerios ya profundizados, ninguno de estos 5 tiene
catálogo propio — son filas `Ministry` nuevas con `subDecisions` (JSON, sin
migración) sobre un `MinistryKey` que ya existía.

**Decisión de alcance deliberada, distinta a Fase 3:** PHASE2.md pide para
estos 5 una integración **más ligera** que "núcleo común" — *"agregar
sub-decisiones, conectar a indicadores existentes, actualizar
generateMinistries"* — no un catálogo + programas + recurso + crisis
completo cada uno. Cada ministerio se conecta a **un** indicador existente
vía una función wrapper (mismo patrón de extensión que la cadena de PIB:
Sectores → Infraestructura → Geopolítica), sin tocar la fórmula legacy.
Full núcleo común queda como candidato de una eventual Fase 4 si alguno de
estos 5 es elegido para profundizar.

**Las 5 conexiones:**

1. **`FOREIGN_AFFAIRS`** — modula `GEOPOLITICS_RELATION_SHIFT_PROB` (F5.2)
   directamente en `geopolitics.ts:updateCountries`: un cuerpo diplomático
   eficiente acelera el avance hacia `ALLY` con los países vecinos. Cierra
   la limitación documentada explícitamente en F5.2 ("Country/Treaty sin
   ministerio dueño"). Sin ministerio, el bono es 0 — compatibilidad total.

2. **`ENVIRONMENT`** — `calculateFoodSecurityWithEnvironment`
   (`environment.ts`) extiende `calculateFoodSecurityWithTrade`
   (Agricultura, F3.6) con un bono/penalidad por calidad ambiental (PHASE2
   §8: *"contaminación, emisiones... conectar a salud, agricultura,
   eventos"*). Se conectó a Agricultura, no a Salud — el sistema de
   enfermedades es mucho más sensible y con tests extensos, no justificaba
   el riesgo para una integración de alcance ligero.

3. **`LABOR`** — `calculateUnemploymentWithLabor` (`labor.ts`) extiende
   `calculateUnemployment` (legacy, indicators.ts): capacitación baja
   desempleo real, regulación laboral muy protectora lo sube un poco
   (tensión real entre protección y rigidez del mercado).

4. **`CULTURE`** — `applyCulturalInvestmentRegimePressure` (`culture.ts`)
   toca `regimeMetrics.politicalPluralism` directamente (campo acumulativo
   vía deltas, mismo patrón seguro que `applyDrugPolicyRegimePressure` en
   `security.ts`, F3.3) — inversión cultural sostenida como pluralismo
   blando. **Deliberadamente NO se envolvió `calculateGeneralApproval`**:
   se usa en múltiples puntos sensibles de `turn.ts` (mociones de censura,
   resultado electoral) — demasiado riesgo para esta sesión de alcance
   ligero.

5. **`SCIENCE_TECH`** — produce `engineers` (ya declarado en
   `RESOURCE_TYPES` desde F3.1) como **segundo productor**, en una entrada
   propia de `MINISTRY_RESOURCE_PROFILES` — el motor ya suma producción
   del mismo tipo de recurso entre ministerios (`calculateResourceFlows`),
   así que se integra sin tocar el perfil de Educación.
   `vinculacionUniversidades` premia la sinergia con Educación.

**Complicaciones resueltas al sembrar 5 ministerios nuevos a la vez (lección
de F5.1, aplicada de raíz esta vez):**

- **`generateOfficials()`** ganó 5 `MINISTER` más, agregados **al final**
  del array (índices 19-23) — mismo criterio que F5.1 con `INFRASTRUCTURE`
  (índice 18), para no correr los índices hardcodeados de `JUDGE`/
  `PROSECUTOR`/`GENERAL`/`MINISTRY_DIRECTOR` en `seed-game.ts`.
- **`seed-game.ts`** reemplazó el ternario de F5.1 (`i < 8 ? ... :
  officials[lastIndex]`, que solo servía para UN ministerio adicional) por
  una fórmula `ministerOfficialIndexFor(i)` que generaliza a **cualquier
  cantidad** de ministerios añadidos al final — `i < 8 ? i : 18 + (i - 8)`.
- **`generateMinistries()` rebalanceó `budgetPercent`**: los 9 ministerios
  existentes bajaron 1pt cada uno (9pts liberados) para que los 5 nuevos
  (`PHASE2_MINISTRY_BUDGET` en `balance.ts`: 2/2/2/1/2) mantengan la suma
  en 100.
- **Registro en 6 mapas de UI** (mismos archivos que F5.1:
  `budget-slider.tsx`, `negotiation-panel.tsx`, `minister-selector.tsx`,
  `ministry-view.tsx`, `dashboard/page.tsx`, `ministerios/page.tsx`,
  `ministerios/[key]/page.tsx`) — sigue sin origen único de verdad, no se
  generalizó (mismo criterio de alcance mínimo).

**🐛 Bug real encontrado y corregido de una sesión anterior (F5.1):** al
agregar los alias de `MINISTRY_KEY_ALIASES` (`indicators.ts`) para los 5
ministerios nuevos, se detectó que **faltaba el alias de
`INFRASTRUCTURE`** desde F5.1 — `getMinistryImpact(state,
"infraestructura")` caía siempre al *fallback* (25), **sin importar la
eficiencia o presupuesto real del ministerio**. Confirmado empíricamente:
`efficiency=5` y `efficiency=95` daban el mismo resultado. El bug no lo
detectaron los tests de F5.1 porque ninguno variaba *solo* la eficiencia
para observar el efecto en `coveragePercent`/`condition` — las demás
variables de esas fórmulas (`inversionMantenimiento`,
`priorizacionUrbanoRural`) sí producían diferencias, ocultando que el
término de eficiencia estaba muerto. Corregido agregando el alias, y se
sumó un test de regresión dedicado en `infrastructure.test.ts`. **Lección
para sesiones futuras que siembren un ministerio nuevo: agregar SIEMPRE su
alias a `MINISTRY_KEY_ALIASES` como parte del checklist, y verificar con
un test que varíe *solo* `efficiency`, no solo las sub-decisiones.**

**Ajustar:** las constantes de las 5 conexiones y el rebalanceo de
presupuesto viven en el bloque "Resto de Fase 2" de `balance.ts`.

**Fuera de alcance de F5.3** (documentado, no implementado): demografía
detallada (`PopulationSegment`, PHASE2.md §6) — único ítem de PHASE2.md
que requiere un modelo nuevo (migración), no reutiliza nada existente
como los demás; se evaluó pero se descartó por tamaño para esta sesión ya
grande. Full núcleo común (catálogo + programas + recurso + crisis) para
cualquiera de los 5 ministerios nuevos, si alguno resulta elegido en una
eventual Fase 4.

---

## ✅ Fase 5 completa (sept 2026): PHASE2.md resuelto

F5.1 Infraestructura + división regional → F5.2 Geopolítica → F5.3 resto
de Fase 2. Los 9 ítems originales de `PHASE2.md` quedan: 4 resueltos por
completo (Enfermedades y Modelo monetario ya estaban resueltos por Fase 3
antes de esta sesión; Infraestructura y Geopolítica se resolvieron aquí),
3 con integración ligera deliberada (Ministerios nuevos, División
regional, Medio ambiente — folded en `ENVIRONMENT`), y 1 fuera de alcance
documentado (Demografía detallada, único que pedía un modelo nuevo). De
650 tests totales (577 al cerrar la Fase 3) a lo largo de 3 sesiones sin
pausa.

**Siguiente paso del plan:** Fase 4 (elegir 2-3 ministerios de los 7 de
Fase 3 para profundizar al nivel de Salud) sigue pendiente y sin fecha,
deferida por decisión explícita de Antonio al cerrar la Fase 3 — es la
única fase del plan original que no se tocó en esta racha de sesiones.

---

## Demografía detallada (sept 2026) — resuelve el último ítem de PHASE2.md

Único ítem de `PHASE2.md` que quedó fuera de alcance de F5.3 por requerir
un modelo Prisma nuevo (`PopulationSegment`) en vez de reutilizar algo ya
sembrado. Antonio eligió esta tarea explícitamente ("Demografía
detallada") tras cerrar la Fase 5.

**Catálogo:** 3 tramos etarios — `CHILDREN` (0-14), `WORKING_AGE`
(15-64), `ELDERLY` (65+) — cada uno con `populationPercent` (los 3 suman
100), `birthRate` (natalidad anual ‰, igual para los 3 por ahora — solo
depende de la población en edad de trabajar) y `deathRate` (mortalidad
anual ‰ propia de cada tramo). Vive en `src/lib/engine/demographics.ts`,
sin ministerio propio: es una mecánica automática, sin panel de
decisiones — mismo espíritu que `Country`/`geopolitics.ts` (F5.2).

**Conexión cross-ministerio:** cada tramo mapea con los grupos ya
existentes de `SocialProgramCoverage` (F3.7) — `CHILDREN`/`ELDERLY` — así
que la cobertura de Desarrollo Social empuja natalidad/mortalidad
infantil y mortalidad de adultos mayores, y la eficiencia de Salud
(`getMinistryImpact(state, "salud")`) empuja las tres tasas. Esto conecta
Salud y Desarrollo Social como pedía `PHASE2.md` §6, sin tocar ninguno de
los dos módulos.

**Por qué NO usa el patrón "drift hacia fórmula" de la Fase 3:** ese
patrón existe para catálogos que un PROGRAMA puede tocar en PASO 4c (ver
Bug #1, sept 2026, más arriba) — aquí ningún programa toca
`populationSegments` directamente. Es un flujo demográfico autocontenido
mes a mes: envejecimiento entre tramos (tasa = 1 / (años del tramo × 12))
más nacimientos menos muertes, con renormalización a 100% al final para
que el redondeo no acumule drift. La propia tasa de transición etaria ya
actúa como mecanismo de suavizado — no hace falta drift adicional.

**Deliberadamente NO toca `state.population` (el número absoluto de
habitantes):** ese campo sigue gobernado por su propio mecanismo
preexistente (fuera del alcance de esta tarea). `populationSegments` es
una capa de composición porcentual *encima* de esa población total, no
un reemplazo. Igual que `RegionState`/`Country`, es de solo lectura desde
el resto del motor salvo por su propio `update`.

**Esperanza de vida:** `calculateLifeExpectancyWithDemographics` extiende
`calculateLifeExpectancy` (indicators.ts) con el patrón de wrapper-chain
ya usado en GDP/pobreza/desempleo/seguridad alimentaria — sigue llamando
al legacy y le suma un ajuste basado en `calculateWeightedDeathRate`
(mortalidad ponderada por participación poblacional de cada tramo) contra
un baseline (`DEMOGRAPHICS_LE_BASELINE_WEIGHTED_DEATH_RATE = 12`): mejor
mortalidad ponderada que el baseline sube la esperanza de vida, peor la
baja. Único call site: `turn.ts`, reemplaza la llamada directa a
`calculateLifeExpectancy` (que ya no se usa en otro lugar del archivo).
`snapshot.ts` no necesitó cambios — solo lee `state.lifeExpectancy`, que
`turn.ts` ya deja actualizado antes de que corra el snapshot.

**Semilla inicial:** `generatePopulationSegments` en `game-factory.ts`
introduce un sesgo de juventud (`youthBias`) proporcional a
`povertyRate` del preset (más pobreza → pirámide más joven, un patrón
demográfico real) — los 3 coeficientes de reparto (+1 CHILDREN, -0.6
WORKING_AGE, -0.4 ELDERLY) están calibrados para sumar exactamente 0, así
que el total sigue siendo 100 sin importar el valor de `youthBias`.

**Fuera de alcance (documentado explícitamente):**
- No se modela migración neta ni pirámides sub-tramo (ej. 0-4 vs 5-14).
- `birthRate` es igual para los 3 tramos en la salida del catálogo (por
  diseño del tipo `PopulationSegmentState`, que reserva un campo por
  tramo) aunque conceptualmente solo aplica a la población en edad de
  trabajar — no se modela natalidad diferenciada por tramo porque no
  tiene sentido biológico (los tramos no tienen hijos entre sí).
- No hay UI/vista dedicada para ver la pirámide poblacional — decisión
  consistente con "Seguir agregando contenido" priorizando el motor
  sobre la superficie, igual que Geopolítica (F5.2) y las conexiones
  ligeras de F5.3.

**Constantes nuevas en `balance.ts`:** `DEMOGRAPHICS_CHILDHOOD_YEARS`
(15), `DEMOGRAPHICS_WORKING_AGE_YEARS` (50), `DEMOGRAPHICS_BIRTH_RATE_*`
(base + 2 factores), `DEMOGRAPHICS_*_DEATH_RATE_BASE` (por tramo),
`DEMOGRAPHICS_DEATH_RATE_*_FACTOR` (2 factores compartidos por los 3
tramos), `DEMOGRAPHICS_LE_BASELINE_WEIGHTED_DEATH_RATE` (12) y
`DEMOGRAPHICS_LE_FACTOR` (0.08).

**Verificación:** 19 tests nuevos en `tests/engine/demographics.test.ts`
(669 tests totales, antes 650) cubriendo natalidad/mortalidad por
factor, suma-a-100, no-mutación, determinismo, y la mejora de esperanza
de vida con mejor calidad demográfica. `npx tsc` se mantiene en 140
errores (mismo baseline post-F5.3). `npx eslint` sin advertencias nuevas
en ningún archivo tocado (verificado contra baseline vía `git stash`).
`npm run build` se detiene en el mismo error preexistente conocido de
`fin/page.tsx:120`.

Con esto, los 9 ítems originales de `PHASE2.md` quedan **todos**
resueltos o explícitamente fuera de alcance documentado — no queda
ningún ítem pendiente sin decisión tomada.

---

## Simulación multi-turno + Fase 4 (sept 2026)

Con `PHASE2.md` cerrado, Antonio no podía jugar una partida real (sin PC) para
decidir entre Fase 4 y más contenido — se acordó vía `AskUserQuestion` una
simulación automática en memoria (`scripts/simulate.ts`) como proxy de
integración. 0 anomalías en ~8 corridas de 36 meses sobre 3 presets;
confirmó que la caída de indicadores bajo un jugador 100% pasivo (corrupción
de funcionarios crece sin intervención → `calculateMinistryEfficiency`
decae → cascada) es diseño intencional, no un bug. De paso se eliminó un
`console.log` de debug en `economy.ts:calculateExpenses` que imprimía en
cada turno de cada partida real en producción (leftover ajeno a esta racha).

Hallazgo investigado a fondo: `post_conflicto` + dificultad `dificil`
disparaba `golpe_estado` en el turno 0-1 en 5 de 6 corridas *pasivas*. Se
verificó con un turno 1 **activo** (`DEFENSE` al 35% + nuevo organismo
`INTELLIGENCE`) que la supervivencia sube a 14/15 — confirma que es un modo
difícil que castiga la pasividad y premia actuar de inmediato, no un
desbalance que haga la combinación imposible de ganar. No se tocó el balance.

Con esto resuelto, Antonio delegó la siguiente decisión ("Decide tu") — se
arrancó la **Fase 4** (única fase del plan original sin tocar), empezando
por Economía, el ministerio de mayor impacto sistémico según el propio plan
(su eficiencia mueve desempleo → pobreza → crimen → aprobación).

### F4.1 — Economía Capa A: dispersión regional del PIB

A diferencia de `calculateRegionalPovertyBreakdown` (F5.1, puramente
informativa, sin ningún call site en `turn.ts`/`snapshot.ts`),
esta capa SÍ entra a un indicador real: `calculateGDPWithRegions`
(`geopolitics.ts`) extiende la cadena de PIB
(`calculateGDPWithSectors→WithInfrastructure→WithGeopolitics`) con una
penalización cuando la infraestructura está muy concentrada en pocas
regiones — capacidad productiva ociosa en las regiones rezagadas que el
agregado de sectores (`economic-sectors.ts`) no puede ver porque promedia
todo el país.

- `calculateRegionalGDPShare(region, weightedNationalInfra)` /
  `calculateRegionalGDPBreakdown(state)` (`infrastructure.ts`): participación
  económica relativa de cada región (cuota poblacional × infraestructura
  relativa al promedio nacional ponderado) — solo informativo por región,
  mismo espíritu que el desglose de pobreza de F5.1.
- `calculateRegionalDispersionPenalty(state)` (`infrastructure.ts`):
  desviación estándar de `infrastructureLevel` entre regiones (ponderada por
  población) convertida en una penalización acotada a
  `±REGIONAL_GDP_DISPERSION_CAP` (0.05, es decir máximo ±5% del PIB) — no
  domina el cálculo, mismo espíritu que el bono/penalidad de inversión
  extranjera de geopolítica.
- `calculateGDPWithRegions(state, ...)` (`geopolitics.ts`, **no**
  `infrastructure.ts`): nuevo final de la cadena de PIB. Vive en
  geopolitics.ts para evitar un import circular
  (`geopolitics.ts` ya importa de `infrastructure.ts` para
  `calculateGDPWithInfrastructure`, así que `infrastructure.ts` no puede
  importar de vuelta `calculateGDPWithGeopolitics`).
- Los 2 call sites de PIB (`turn.ts` PASO de indicadores, `snapshot.ts`)
  se reescribieron para usar `calculateGDPWithRegions` en vez de
  `calculateGDPWithGeopolitics` directamente — mismo patrón de "un solo call
  site por función" de toda la cadena.
- Por qué vive en `infrastructure.ts` y no en `economic-sectors.ts`: este
  archivo ya es el dueño de la sección "División regional" desde F5.1 —
  `Region` es una entidad genérica compartida entre ministerios (decisión
  F1.4 de no generalizarla por ministerio), así que toda lectura regional
  vive junta independientemente de qué indicador afecte.

**Verificación:** 13 tests nuevos (`infrastructure.test.ts` +
`geopolitics.test.ts`; 682 tests totales, antes 669). `npx tsc` se mantiene
en 140 errores (mismo baseline). `npx eslint` sin advertencias nuevas.
`scripts/simulate.ts` re-corrido tras el cambio: sigue en 0 anomalías.

**Pendiente de Fase 4 (Economía):** LRD propios, comercio exterior — quedan
para el siguiente incremento. Tras Economía, candidatos naturales por
impacto sistémico: Seguridad, Educación (según el propio plan original).

### F4.2 — Economía Capa B: directores nominales

Mismo patrón que los 3 `MINISTRY_DIRECTOR` de Salud (`health_hospitals`/
`health_public`/`health_epidemiology`): `calculateMinistryEfficiency`
(`ministries.ts`) **ya era genérico** desde antes de esta sesión — filtra
por `role === "MINISTRY_DIRECTOR" && ministryId === ministry.id`, no por
ministerio específico (confirmado por `tests/engine/ministry-directors.test.ts`,
que ya probaba `getMinistryDirectors` con una especialidad hipotética de
Educación). Por eso esta capa es **solo sembrado** — no se tocó el motor:

- `game-factory.ts:generateOfficials` — 3 `MINISTRY_DIRECTOR` nuevos
  (`economia_fiscal`/`economia_comercio`/`economia_monetaria`), agregados
  AL FINAL del array (índices 24-26) por el mismo motivo de siempre: no
  correr los índices hardcodeados de `seed-game.ts` (mismo patrón que
  INFRASTRUCTURE en F5.1 y los 5 ministerios de F5.3).
- `seed-game.ts` — bloque de vinculación `ministryId` para los 3 directores
  a `ECONOMY`, calcado del bloque ya existente para los directores de Salud.
- `seed-integrity.ts` — **no** se backfillean para partidas existentes,
  documentado con el mismo criterio ya usado para el `Ministry` row de
  INFRASTRUCTURE en F5.1 (crear `Official` nuevos excede el alcance de un
  backfill). Sin directores, `calculateMinistryEfficiency` sigue funcionando
  con su fallback normal (solo el ministro).
- 🐛 De paso, encontrado y arreglado un gap de tipos pre-existente: la
  interfaz `OfficialData` no declaraba el campo `specialty` (usado desde
  que existen los directores de Salud), lo que hacía que el `tsc` del
  archivo ya viniera con errores de tipo silenciados por una reformulación
  accidental del array (`Array.from` combinaba 3 errores en 1). Al agregar
  3 literales más con `specialty`, TypeScript los volvió a separar,
  subiendo el conteo de 140 a 150 — investigado, y en vez de ocultar el
  síntoma se corrigió la causa: `specialty?: string` agregado a
  `OfficialData`. Resultado neto: **139 errores** (mejora real de 1 sobre
  el baseline de 140, no una regresión).

**Verificación:** 4 tests nuevos en `tests/lib/game-factory.test.ts`
(primer archivo de tests para `game-factory.ts` — con alcance deliberadamente
acotado a lo que esta tarea agregó, no una cobertura retroactiva completa
del archivo). 686 tests totales (antes 682). `npx tsc`: 139 errores (mejora
sobre el baseline). `npx eslint` sin advertencias nuevas. `scripts/simulate.ts`
re-corrido: sigue en 0 anomalías (ese script no pasa por `seed-game.ts`, así
que no ejercita los directores nuevos — no se le agregó soporte, no forma
parte del alcance de esta tarea).

**Pendiente de Fase 4 (Economía) tras F4.1+F4.2:** LRD propios, comercio
exterior.

### F4.3 — Economía: comercio exterior (exportaciones)

Primer bien de `EXPORT` del juego. `trade.ts` declaraba `EXPORT` en el tipo
desde Salud-3B-i pero literalmente decía `// Solo procesamos imports por
ahora (exports son futuros)` — confirmado con `scripts/simulate.ts` que
`totalExports` nunca se incrementaba en ningún lado, así que `tradeBalance`
solo podía ser negativo por diseño. Antonio confirmó 4 decisiones antes de
implementar (vía pregunta directa, no delegadas):

1. **Volumen = excedente real, no una cifra aislada.** `industrial_output`
   (producido por Economía desde F3.2) se acumula en `state.resourceStocks`
   y solo lo consume Agricultura (F3.6) — con `RESOURCE_DECAY_RATE=0.015`
   (muy lento), el stock crecía sin límite si Agricultura no lo agotaba.
   `calculateExportableIndustrialSurplus` (`economic-sectors.ts`) exporta
   una fracción (`ECONOMY_EXPORT_SURPLUS_SHARE=0.4`) de ese stock — un
   segundo consumidor real, no solo un número inventado.
2. **El ingreso entra solo al tesoro, no al PIB.** Sumarlo también al PIB
   duplicaría lo que `EconomicSectorState.INDUSTRIAL` ya cuenta como
   producción — `industrial_output` ya es un derivado de esa producción.
3. **Las sanciones SÍ reducen el ingreso total — asimétrico respecto a
   IMPORT a propósito.** En `IMPORT`, `applySanctions` reduce el volumen
   recibido pero el COSTO TOTAL no cambia (`volume/mult × baseCost×mult =
   volume×baseCost` — ver comentario original del módulo). Para `EXPORT`
   eso no tendría sentido (nadie "paga de más" por vender menos): en vez de
   reusar `applySanctions`, el volumen vendido se divide directo por
   `sanctionsMultiplier` sin compensar el precio, así que el ingreso cae de
   verdad bajo un régimen sancionado — cierra el círculo que dejó abierto
   geopolítica (F5.2): antes las sanciones solo encarecían importar, nunca
   penalizaban exportar.
4. **Sin control de jugador — 100% automático,** igual de ligero que F4.1/F4.2.
   `TradeFlowState.targetVolume` no se usa para `EXPORT` (solo aplica a
   `IMPORT`, vía `tradeFlowDecisions`).

**Mecánica exacta** (`trade.ts:processTradeFlows`): se calcula
`remainingExportSurplus` una vez por turno; el flujo `EXPORT` activo
consume `volume = remainingExportSurplus / sanctionsMultiplier` (lo
realmente vendido — lo no vendido por falta de compradores bajo sanciones
se queda en el stock, no se pierde) y genera
`monthlyRevenue = volume × unitCost`. Tras el loop, `exportedVolume` (lo
REALMENTE vendido, ya sancionado) se descuenta del stock real de
`industrial_output` — **sin este descuento, el mismo stock generaría
ingreso Y el bono de eficiencia de `calculateResourceEfficiency`
indefinidamente sin consumirse nunca, un doble conteo**. `state.treasury`
pasa a sumar `totalExports` además de restar `totalImports` (antes solo
restaba).

**Nuevo bien:** `manufacturas_industriales` (categoría
`INDUSTRIAL_MANUFACTURED`, migración nueva —
`ALTER TYPE "TradeGoodCategory" ADD VALUE`), `baseCostPerUnit =
ECONOMY_EXPORT_UNIT_PRICE = 8000` — calibrado para que, con el stock típico
de unos pocos miles de unidades que se observa en `scripts/simulate.ts`
tras varios meses, el ingreso mensual sea significativo (~$20M/mes en la
simulación) sin dominar un tesoro de miles de millones. `demandPerCapita:
0` (no aplica a `EXPORT`, se deja en 0 para no confundir con los bienes de
`IMPORT`). Sembrado vía `generateTradeGoodsAndFlows` (fuente única
compartida por `seed-game.ts` y `seed-integrity.ts`, sin cambios
adicionales en ninguno de los dos — ya era genérico). Partidas existentes
con `tradeGoodCount > 0` NO reciben el bien nuevo — mismo criterio ya
documentado para `granos_basicos` (F3.6).

🐛 De paso: mi cambio corrigió un error real de eslint pre-existente en
`trade.ts` (`'totalExports' is never reassigned. Use 'const' instead`) —
existía precisamente PORQUE `totalExports` nunca se incrementaba en ningún
lado; ahora que sí se usa, el error desaparece sin ningún cambio dedicado.

**Verificación:** 11 tests nuevos (`trade.test.ts` +
`economic-sectors.test.ts`; 697 tests totales, antes 686) — incluyendo un
test que confirma que lo no vendido por sanciones permanece en el stock
(no se pierde) y otro que confirma que el mismo excedente no se exporta
dos veces. `npx tsc`: 139 (mismo baseline, sin regresión). `npx eslint`:
0 problemas en `trade.ts` (antes 1 error pre-existente, ver arriba).
Rastreado con un script exploratorio (24 meses, fuera de `scripts/simulate.ts`):
el stock de `industrial_output` deja de crecer sin límite y se estabiliza
alrededor de 3000-3600 unidades, con ingreso mensual de exportación
estabilizándose en ~$20-22M — confirma que el nuevo consumidor cumple su
propósito (evitar que el recurso solo decaiga).

**Con esto se cierra la Fase 4 de Economía** (F4.1 dispersión regional del
PIB, F4.2 directores nominales, F4.3 comercio exterior) — quedan LRD
propios como único ítem no abordado, sin fecha. Candidatos siguientes por
impacto sistémico: Seguridad, Educación.

**Antonio eligió Seguridad** como siguiente ministerio de Fase 4.

### F4.4 — Seguridad Capa B: directores nominales

Mismo patrón mecánico que F4.2 (Economía) — puro sembrado, sin tocar el
motor, porque `calculateMinistryEfficiency` ya es genérico. 3
`MINISTRY_DIRECTOR` para `SECURITY`, con especialidades calcadas de las 3
categorías de `SecurityCategoryState` (F3.3) para coherencia temática:
`seguridad_violencia`, `seguridad_patrimonial`, `seguridad_narcotrafico`
(este último con `corruption` base ligeramente más alta que los otros dos
— 6× en vez de 5× el multiplicador, reflejando el riesgo de captura por
narcotráfico documentado en la literatura comparada, mismo espíritu que
`DefenseBranchSeed.ARMY` teniendo menor lealtad base que NAVY/AIR_FORCE en
F3.4). Agregados en `officials[27..29]`, al final del array por el mismo
motivo de siempre.

**Verificación:** 3 tests nuevos en `tests/lib/game-factory.test.ts` (700
tests totales, antes 697). `npx tsc`: 139 (mismo baseline). `npx eslint`
sin advertencias nuevas.

### F4.5 — Seguridad Capa A: acceso estatal regional

A diferencia de `calculateRegionalPovertyBreakdown` (F5.1, informativa),
esta capa SÍ entra a un indicador real — mismo criterio que la Capa A de
Economía (F4.1). `calculateCrimeRateWithRegions` (`infrastructure.ts`)
extiende `calculateAggregateCrimeRate` (`security.ts`) con la dificultad de
acceso estatal promedio: regiones con `accessModifier` alto (mal acceso —
el mismo campo genérico que ya penaliza la cobertura de salud en
`indicators.ts`, sembrado desde Salud-3A) son más difíciles de patrullar,
elevando el crimen efectivo más allá de lo que el agregado de categorías
por sí solo captura. Punto neutro en 0.5 (los presets sembrados varían
~0.1 capital / ~0.9 región remota); acotado a
`±REGIONAL_CRIME_ACCESS_CAP` (0.05) para no dominar el cálculo.

Vive en `infrastructure.ts`, no en `security.ts`, por el mismo motivo que
la Capa A de Economía: `Region` es una entidad genérica compartida entre
ministerios (decisión F1.4), así que toda lectura regional vive junta
independientemente de qué indicador afecte. A diferencia de la cadena de
PIB (que necesitó separar helper/wrapper entre `infrastructure.ts` y
`geopolitics.ts` para evitar un import circular), aquí no hay ese
problema — `security.ts` no importa de `infrastructure.ts` ni viceversa —
así que tanto el helper (`calculateRegionalAccessCrimePenalty`) como el
wrapper (`calculateCrimeRateWithRegions`) viven juntos en
`infrastructure.ts`, que importa `calculateAggregateCrimeRate` de
`security.ts` sin problema.

Los 2 call sites de `crimeRate` (`turn.ts` PASO de indicadores,
`snapshot.ts`) se reescribieron para usar `calculateCrimeRateWithRegions`
en vez de `calculateAggregateCrimeRate` directamente — mismo patrón que
GDP. El import de `calculateAggregateCrimeRate` quedó sin uso en ambos
archivos tras el cambio y se eliminó.

**Verificación:** 10 tests nuevos en `infrastructure.test.ts` (710 tests
totales, antes 700). `npx tsc`: 139 (mismo baseline). `npx eslint` sin
advertencias nuevas. `scripts/simulate.ts` re-corrido: sigue en 0
anomalías en los 3 presets.

Con F4.4+F4.5, Seguridad tiene 2 capas nuevas (directores, regional) sobre
el núcleo común de F3.3. Candidatos de continuación: LRD propios de
Seguridad, o pasar a Educación (el otro candidato por impacto sistémico).

**Antonio eligió Educación** como siguiente ministerio de Fase 4.

### F4.6 — Educación Capa B: directores nominales

Mismo patrón mecánico que F4.2/F4.4 — puro sembrado, sin tocar el motor.
3 `MINISTRY_DIRECTOR` para `EDUCATION`, especialidades calcadas de las 3
categorías de `EducationLevelState` (F3.1): `educacion_primaria`,
`educacion_secundaria`, `educacion_terciaria`. `officials[30..32]`, al
final del array por el mismo motivo de siempre.

**Verificación:** 3 tests nuevos (713 tests totales, antes 710). `npx tsc`:
139 (mismo baseline). `npx eslint` sin advertencias nuevas.

### F4.7 — Educación Capa A: infraestructura regional

Mismo criterio que las Capas A de Economía (F4.1) y Seguridad (F4.5): SÍ
entra a un indicador real (`state.educationLevel`), no es solo
informativa. `calculateEducationLevelWithRegions` (`infrastructure.ts`)
extiende `calculateAggregateEducationLevel` (`education.ts`) con la
infraestructura regional promedio.

**Decisión deliberada de no repetir el mecanismo de Seguridad:** en vez de
`accessModifier` (dificultad de acceso físico, ya usado por Seguridad y
Salud), Educación usa `infrastructureLevel` (el mismo campo que ya usa la
Capa A de Economía para el PIB) — escuelas necesitan edificios,
electricidad e internet, que es justamente lo que ese campo genérico de
`Region` mide. Con 3 ministerios ya leyendo campos de `Region`, usar
campos distintos según lo que temáticamente corresponde evita que todo se
reduzca al mismo número maquillado de 3 formas.

Punto neutro en 50 (el punto medio observado en los presets sembrados —
`game-factory.ts:generateRegions` varía infraestructura entre ~15 y ~85);
acotado a `±REGIONAL_EDUCATION_INFRA_CAP` (0.05). Mismo patrón de
ubicación que las otras Capas A: vive en `infrastructure.ts` (dueño de
"División regional" desde F5.1), que importa `calculateAggregateEducationLevel`
de `education.ts` sin problema de import circular (ninguno de los dos
archivos importa del otro).

Los 2 call sites de `educationLevel` (`turn.ts`, `snapshot.ts`) migrados
al nuevo wrapper; el import de `calculateAggregateEducationLevel` quedó
sin uso en ambos y se eliminó.

**Verificación:** 10 tests nuevos en `infrastructure.test.ts` (723 tests
totales, antes 713). `npx tsc`: 139 (mismo baseline). `npx eslint` sin
advertencias nuevas. `scripts/simulate.ts` re-corrido: sigue en 0
anomalías en los 3 presets.

Con F4.6+F4.7, Educación tiene 2 capas nuevas (directores, regional) sobre
su núcleo común de F3.1 — mismo nivel que Economía y Seguridad. **Los 3
ministerios candidatos por impacto sistémico que el plan original
proponía (Economía, Seguridad, Educación) ya tienen su primera ronda de
profundización de Fase 4.** Pendiente sin fecha en los 3: LRD propios.

**Antonio eligió Defensa** como 4to ministerio de Fase 4.

### F4.8 — Defensa Capa B: directores nominales

Mismo patrón mecánico que F4.2/F4.4/F4.6 — puro sembrado. 3
`MINISTRY_DIRECTOR` para `DEFENSE`, especialidades calcadas de las 3 ramas
de `DefenseBranchState` (F3.4): `defensa_ejercito`, `defensa_naval`,
`defensa_aerea`. `officials[33..35]`.

**Verificación:** 3 tests nuevos (726 tests totales, antes 723). `npx
tsc`: 139 (mismo baseline). `npx eslint` sin advertencias nuevas.

### F4.9 — Defensa Capa A: acceso estatal regional

**Diferencia estructural con las 3 Capas A anteriores:** Defensa no tiene
un "aggregate scalar" propio que envolver como `crimeRate`/`educationLevel`
— su indicador real hacia el resto del motor es
`calculateLoyaltyCoupRiskModifier` (`defense.ts`), un **término aditivo**
que `game-over.ts` suma directo al cálculo de `coupRisk` (no un agregado
que se recalcula de cero cada turno). Esta Capa A extiende ESE término —
mismo patrón de wrapper-chain, pero aplicado a un aditivo en vez de un
promedio multiplicativo.

`calculateRegionalDefenseCoupRiskModifier` (`infrastructure.ts`) suma
riesgo de golpe por dificultad de acceso estatal regional promedio
(`accessModifier` ponderado por población — mismo campo que la Capa A de
Seguridad, pero aplicado a un indicador distinto): territorio mal
conectado tensiona la logística militar y el control territorial más allá
de lo que la lealtad de las ramas por sí sola captura.

**Asimétrico a propósito — solo penaliza, nunca bonifica:** buen acceso
(`accessModifier` bajo) no resta riesgo de golpe. Mismo espíritu que el
término base, que solo se activa cuando la lealtad mínima cae bajo el
umbral (nunca resta riesgo por lealtad alta). Calibrado
(`REGIONAL_DEFENSE_ACCESS_FACTOR=10`, `_CAP=5`) para ser del mismo orden
de magnitud que `COUP_BASE_RISK` (5) — nunca domina `coupRisk`, que ya
suma hasta 18 por el término base de lealtad
(`DEFENSE_LOYALTY_COUP_RISK_THRESHOLD × FACTOR`).

`calculateLoyaltyCoupRiskModifierWithRegions` vive en `infrastructure.ts`
(dueño de "División regional"), importando `calculateLoyaltyCoupRiskModifier`
de `defense.ts` sin problema de import circular. El único call site
(`game-over.ts`) se reescribió para usar el wrapper.

**Verificación:** 9 tests nuevos en `infrastructure.test.ts` (735 tests
totales, antes 726). `npx tsc`: 139 (mismo baseline). `npx eslint` sin
advertencias nuevas (los 5 warnings reportados en `game-over.ts`/
`infrastructure.ts` son preexistentes, confirmados con `git stash`).
`scripts/simulate.ts` re-corrido: sigue en 0 anomalías —
`post_conflicto+dificil` sigue disparando `golpe_estado` en el primer
turno (esperado: sus regiones ya tienen `accessModifier` alto por diseño
del preset, el nuevo término solo refuerza esa fragilidad, no la crea).

Con F4.8+F4.9, los 4 ministerios de Fase 4 (Economía, Seguridad,
Educación, Defensa) tienen su primera ronda de profundización. Pendiente
sin fecha en los 4: LRD propios.

**Antonio pidió "contenido nuevo"** tras cerrar esa primera ronda en los 4
ministerios — se eligió Treaty, el gap más repetidamente señalado desde
F5.2 ("Country/Treaty se modelan como mecánica automática... sin panel de
decisiones propio todavía. Treaty sigue sin usar").

## Tratados — ALLIANCE (contenido nuevo, sept 2026)

Primer tipo de tratado implementado, de un `type` genérico (mismo patrón
que `ProgramType`/`TradeGoodCategory` — agregar un tipo nuevo no requiere
tocar `TreatyState`). Otros tipos (pacto de no agresión, tratado
comercial) quedan para una sesión futura.

**Reglas:**
1. Solo se puede proponer `ALLIANCE` con un país en `relationStatus=ALLY`
   — no tiene sentido narrativo formalizar una alianza con un país hostil
   o neutral. `isEligibleForAlliance` valida esto + que no haya ya un
   tratado `ALLIANCE` activo con ese país.
2. Se propone vía `TurnInput.proposeTreaties: string[]` (countryIds) — sin
   UI dedicada, mismo criterio que otras sub-decisiones que operan solo
   vía input (consistente con el resto de esta sesión, que no tocó UI).
3. Mientras esté activo, da un bono al PIB proporcional al `economicPower`
   del país (`calculateTreatyGDPBonus`) — países económicamente más
   fuertes valen más como aliados. Acotado a
   `TREATY_ALLIANCE_GDP_BONUS_CAP` (0.10) para que aliarse con todos los
   vecinos no infle el PIB sin límite.
4. **Se rompe SOLO automáticamente** si el país deja de estar en `ALLY` —
   no hay disolución manual del jugador (`updateTreaties`, llamado
   DESPUÉS de `updateCountries` en `turn.ts`, mismo orden que
   `applyDrugPolicyRegimePressure`/`applyCulturalInvestmentRegimePressure`:
   lee el régimen YA actualizado de este turno). Un tratado roto nunca se
   reactiva solo, aunque la relación mejore de nuevo — habría que proponer
   uno nuevo.

**Cadena de PIB extendida un eslabón más:**
`calculateGDPWithSectors → WithInfrastructure → WithGeopolitics →
WithRegions → WithTreaties` (nuevo final, geopolitics.ts). Los 2 call
sites (`turn.ts`, `snapshot.ts`) migrados.

**Persistencia:** `Treaty.isActive` nuevo (migración
`ALTER TABLE... ADD COLUMN`). Tratados nuevos (`id` sintético
`treaty-...` de `generateId` en `turn.ts`) se crean con id real de Prisma;
los existentes solo pueden cambiar `isActive` (`countryId`/`type`/
`signedAt` son inmutables tras la firma). `signedAt` usa
`new Date().toISOString()` — mismo patrón que
`ActiveLawState.activatedAt`/`MinistryProgramState.deactivatedAt`
(`programs.ts`), no year/month del juego (el motor no es 100% puro en
este único campo cosmético, precedente ya existente antes de esta sesión).

**Verificación:** 20 tests nuevos en `geopolitics.test.ts` (755 tests
totales, antes 735). `npx tsc`: 139 (mismo baseline — el requerir
`treaties` en `GameState` reabrió el mismo mecanismo de F5.2/Demografía:
14 fixtures de test que tenían `populationSegments: []` necesitaron
`treaties: []` también, agregado con el mismo criterio; 8 fixtures YA
rotas por deuda preexistente no cambiaron de conteo, solo de redacción del
mensaje de error). `npx eslint`: `geopolitics.ts` sin ninguna advertencia.
Ciclo completo verificado con un script exploratorio fuera de
`scripts/simulate.ts`: proponer → activar → notificación → persistir
entre turnos → auto-romper al degradar `relationStatus` — los 5 pasos se
comportan como se diseñaron.

🐛 Corregido antes de comitear: usé `type: "success"` en la notificación
de alianza firmada, pero `TurnNotification.type` no incluye ese valor
(`"event" | "warning" | "info" | "law" | "case" | "crisis"`) — cambiado a
`"info"`.

**Antonio eligió continuar Fase 4 con LRD propios** (frente a la
alternativa de sumar un 5to ministerio) tras preguntarle explícitamente
cuál de los dos caminos pendientes prefería.

## LRD propios de Fase 4 — Economía, Seguridad, Educación, Defensa (sept 2026)

Mismo patrón que `HOSPITAL_CONSTRUCTION`/`MEDICAL_RESEARCH` (Salud-3A Capa
D): una entrada nueva en `LRD_EFFECT_HANDLERS` (registro genérico,
generalizado desde F1.2 — "añadir una LRD nueva es añadir una entrada
aquí, no reescribir `applyDecisionEffects` ni tocar `turn.ts`"). Los 4
nuevos tipos **no tocaron `turn.ts` en absoluto** — la ventaja real de que
F1.2 ya existiera.

**Decisión de diseño central, aplicada desde el arranque (no descubierta a
mitad de camino):** los 4 tocan campos DIRECTAMENTE mutables
(`resourceStocks`, `Region.accessModifier`/`infrastructureLevel`) —
**ninguno toca un campo de catálogo que ya usa el patrón drift**
(`EconomicSector.productivity`, `SecurityCategory.clearanceRate`,
`EducationLevel.qualityIndex`, `DefenseBranch.readiness`). Un efecto de
completación que sumara directo a esos campos se borraría el mismo turno
siguiente cuando `updateEconomicSectors`/`updateSecurityCategories`/etc.
recomputa el catálogo desde la fórmula — **exactamente el bug de
F3.1/F3.2** (programas persistentes que eran no-ops reales). Al usar
campos de `Region`/`resourceStocks` (directamente mutables, nunca
recomputados desde cero) el efecto es genuinamente permanente.

1. **`ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION`** — sin parámetro de región
   (nacional): al completarse, inyecta
   `ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST` (3000) directo al stock de
   `industrial_output` (crea el registro de stock si la partida no tenía
   uno todavía). Alimenta tanto el bono de eficiencia por excedente
   (`calculateResourceEfficiency`) como el excedente exportable de F4.3.
2. **`SECURITY_POLICE_ACADEMY_CONSTRUCTION`** — parámetro `regionId`:
   reduce `accessModifier` de esa región en
   `SECURITY_POLICE_ACADEMY_ACCESS_REDUCTION` (0.15), clamp a `[0, 1]`.
   Alimenta directamente la Capa A de Seguridad (F4.5).
3. **`EDUCATION_UNIVERSITY_CONSTRUCTION`** — parámetro `regionId`: sube
   `infrastructureLevel` de esa región en
   `EDUCATION_UNIVERSITY_INFRA_BOOST` (15), clamp a `[0, 100]`. Alimenta
   directamente la Capa A de Educación (F4.7) — y de paso la de Economía
   (F4.1), que lee el mismo campo.
4. **`DEFENSE_MILITARY_BASE_CONSTRUCTION`** — parámetro `regionId`: reduce
   `accessModifier` de esa región en
   `DEFENSE_MILITARY_BASE_ACCESS_REDUCTION` (0.15), clamp a `[0, 1]`.
   Mismo campo que la academia de policía (deliberado: ambos representan
   "proyección de presencia estatal hacia territorio remoto", con
   magnitudes calibradas independientemente) — alimenta directamente la
   Capa A de Defensa (F4.9) y, de paso, la de Seguridad (F4.5).

Cada tipo tiene su `buildXInput(regionId?, regionName?, population?)` —
mismo patrón que `buildHospitalConstructionInput`/
`buildMedicalResearchInput`, para uso futuro desde una UI (ninguna de esta
sesión) o desde `scripts/simulate.ts`/tests.

**Verificación:** ciclo completo (crear → NO avanza en el turno de
creación, mismo comportamiento documentado en `turn.ts` desde antes de
esta sesión → avanza → completa → aplica efecto → clamp) verificado con
un script exploratorio vía `processTurn` real, no solo la función aislada
— confirmó que `Región Capital (accessModifier=0.1) - 0.15` clampa
correctamente a `0`, no a negativo. 14 tests nuevos en
`long-running-decisions.test.ts` (769 tests totales, antes 755). `npx
tsc`: 139 (mismo baseline). `npx eslint`: **sin ninguna advertencia** en
`long-running-decisions.ts`/`balance.ts`. `scripts/simulate.ts` re-corrido:
0 anomalías (el script no propone LRDs, igual que no propone tratados —
mismo criterio, no se le agregó soporte).

Con esto, los 4 ministerios de Fase 4 (Economía, Seguridad, Educación,
Defensa) tienen sus 3 capas: directores (B), regional (A) y LRD propia.
Economía además tiene comercio exterior (C). Sin fecha: elegir un 5to
ministerio de Fase 3 (Justicia/Agricultura/Desarrollo Social) para el
mismo tratamiento.

**Antonio confirmó "Seguimos"** — eligió Desarrollo Social como 5to
ministerio, porque su Capa A podía resolver a la vez el gap documentado
desde F5.1: *"división regional... Pendiente: afectar aprobación/
estabilidad por región de forma real (hoy solo se lee, no se aplica
ningún efecto de vuelta al juego)"*.

## Fase 4 — Desarrollo Social (5to ministerio): F4.10 + F4.11 + LRD (sept 2026)

### F4.10 — directores nominales

Mismo patrón mecánico que los 4 anteriores. 3 `MINISTRY_DIRECTOR` para
`SOCIAL_DEVELOPMENT`, especialidades calcadas de las 3 categorías de
`SocialProgramCoverageState` (F3.7): `desarrollo_ninez`,
`desarrollo_adultosmayores`, `desarrollo_mujeres`. `officials[36..38]`.

### F4.11 — dispersión regional de pobreza

**Le da por fin un consumidor real a `calculateRegionalPovertyBreakdown`
(F5.1)**, que desde que existe era puramente informativa — literalmente
el gap documentado. `calculatePovertyWithRegionalDispersion`
(`infrastructure.ts`) extiende `calculatePovertyWithSocialPrograms`
(`social-development.ts`) con una penalización por dispersión regional de
pobreza: regiones muy desiguales generan más pobreza efectiva/descontento
de lo que el promedio nacional simple sugiere.

**Diferencia de unidades respecto a las otras 4 Capas A:** las de
Economía/Seguridad/Educación son factores **multiplicativos**
(`base × (1 + factor)`, factor en el rango ±0.05); esta es **aditiva en
puntos porcentuales** (`base + penalty`, penalty en el rango 0-5) —
`povertyRate` ya es una escala de puntos 0-100, igual que `coupRisk`
(Defensa, F4.9), no un factor relativo. Mismo criterio de unidades que
`calculateRegionalDefenseCoupRiskModifier`. **Siempre `>= 0`**, igual que
las demás Capas A de dispersión (Economía) — no existe tal cosa como
"buena desigualdad", así que la dispersión de pobreza nunca resta pobreza.

Mismo patrón matemático (desviación estándar ponderada por población,
normalizada ÷50) que `calculateRegionalDispersionPenalty` (Economía). Los
2 call sites de `povertyRate` (`turn.ts`, `snapshot.ts`) migrados; el
import de `calculatePovertyWithSocialPrograms` quedó sin uso en ambos y
se eliminó.

### LRD propia — `SOCIAL_COMMUNITY_CENTER_CONSTRUCTION`

Mismo criterio de diseño que las 4 LRD anteriores: toca un campo
DIRECTAMENTE mutable de `Region` (`povertyModifier`), nunca un catálogo
con drift (`SocialProgramCoverage.coverageRate` sí lo usa, por eso no se
tocó). Reduce `povertyModifier` de una región elegida — alimenta
directamente la Capa A recién construida (F4.11): menos amplificación
local de pobreza en esa región, y por extensión, menos dispersión
nacional si la región elegida era una de las más desiguales.

**Verificación combinada (F4.10+F4.11+LRD):** 17 tests nuevos
(3 en `game-factory.test.ts`, 10 en `infrastructure.test.ts`, 4 en
`long-running-decisions.test.ts`; 786 tests totales, antes 769). `npx
tsc`: 139 (mismo baseline). `npx eslint`: sin ninguna advertencia nueva en
ningún archivo tocado (confirmado). Ciclo completo verificado con 2
scripts exploratorios vía `processTurn` real: (1) penalización de
dispersión no-cero desde el arranque en un preset con regiones desiguales
(`pobre_con_potencial`: 1.12 puntos), (2) LRD completado redujo
`povertyModifier` de una región exactamente `1.3 → 1.1` (−0.2, el valor
calibrado) y el `povertyRate` nacional reflejó el cambio. `scripts/
simulate.ts` re-corrido: 0 anomalías en los 3 presets.

Con esto, **los 5 ministerios de Fase 4** (Economía, Seguridad, Educación,
Defensa, Desarrollo Social) tienen su primera ronda de profundización.
Quedan 2 ministerios de Fase 3 sin tocar por Fase 4: Justicia y
Agricultura.

**Antonio pidió seguir con Justicia y luego Agricultura** — los 2
ministerios de Fase 3 que Fase 4 no había tocado.

## Fase 4 — Justicia (6to ministerio): F4.12 + F4.13 + LRD (sept 2026)

### F4.12 — directores nominales

Mismo patrón mecánico que los 5 anteriores. 3 `MINISTRY_DIRECTOR` para
`JUSTICE`, especialidades calcadas de las 3 categorías de
`JusticeCaseloadState` (F3.5): `justicia_corrupcion`, `justicia_penal`,
`justicia_civil`. `officials[39..41]`.

### F4.13 — presión regional sobre independencia judicial

**Diferencia estructural, mismo caso que Defensa (F4.9):** Justicia no
tiene un "aggregate scalar" propio como `crimeRate`/`educationLevel`/
`povertyRate` — confirmado por grep: `JusticeCaseload` solo lo lee su
propio módulo, ningún otro sistema del motor lo consume. Su indicador
real hacia el resto del motor es `regimeMetrics.judicialIndependence`
— un campo **delta-acumulante** (`calculateRegimeMetrics` SUMA deltas, no
recalcula desde cero), así que es seguro tocarlo directo, igual que
`applyDrugPolicyRegimePressure`/`applyCulturalInvestmentRegimePressure`.

`applyRegionalJusticeAccessPressure` resta independencia judicial según
la dificultad de acceso estatal regional promedio —
**`accessModifier`, el mismo campo genérico que ya leen Seguridad (F4.5)
y Defensa (F4.9)** — territorio mal conectado tiene peor acceso a la
justicia (juzgados lejanos, procesos que no avanzan). Asimétrico a
propósito: solo penaliza, nunca bonifica, mismo espíritu que
`calculateRegionalDefenseCoupRiskModifier`. Vive en `justice-caseload.ts`
(no en `infrastructure.ts`) — mismo criterio que
`applyDrugPolicyRegimePressure` en `security.ts`: los "appliers" de
presión sobre `regimeMetrics` viven en el módulo dueño del ministerio, no
centralizados. Se llama en `turn.ts` DESPUÉS de `regenerateRegimeMetrics`,
mismo orden que las 2 presiones anteriores.

🐛 Corregido antes de comitear: la primera versión producía `-0` en vez de
`0` cuando el acceso promedio era neutro o mejor que neutro
(`-Math.max(0, x) * factor` con `x=0` da `-0` en JS) — cosmético
(`-0 === 0` es `true`), pero rompía `toBe(0)` en los tests (`Object.is`
distingue `-0` de `0`). Corregido devolviendo `0` explícito cuando
`excess === 0`, antes de multiplicar.

### LRD propia — `COURTHOUSE_CONSTRUCTION`

Mismo campo que `SECURITY_POLICE_ACADEMY_CONSTRUCTION`/
`DEFENSE_MILITARY_BASE_CONSTRUCTION` (`accessModifier`) — refuerza
simultáneamente las Capas A de Seguridad, Defensa **y** la nueva de
Justicia. Un juzgado nuevo en una región remota es, en términos de este
modelo, la misma clase de inversión en presencia estatal que una comisaría
o una base militar — solo con una magnitud propia calibrada
(`JUSTICE_COURTHOUSE_ACCESS_REDUCTION`).

**Verificación combinada (F4.12+F4.13+LRD):** 15 tests nuevos (3 en
`game-factory.test.ts`, 8 en `justice-caseload.test.ts`, 4 en
`long-running-decisions.test.ts`; 801 tests totales, antes 786). `npx
tsc`: 139 (mismo baseline). `npx eslint`: sin ninguna advertencia nueva.
`scripts/simulate.ts` re-corrido: 0 anomalías en los 3 presets.

Con esto, **6 de los 7 ministerios de Fase 3** tienen su primera ronda de
profundización de Fase 4. Queda Agricultura.

## Fase 4 — Agricultura (7mo y último ministerio): F4.14 + F4.15 + LRD (sept 2026)

### F4.14 — directores nominales (EXCEPCIÓN: solo 2, no 3)

**Único caso de esta sesión con menos de 3 directores.** Deliberado, no un
descuido: `AgricultureSectorState` (F3.6) es el único catálogo de Fase 3
con 2 categorías (`SMALLHOLDER`/`AGROINDUSTRY`), no 3 — mismo motivo por
el que F3.6 documentó "único con 2 sectores no 3, ya que Agricultura solo
tiene 2 sub-decisiones en el SPEC". El principio rector de toda esta sesión
(especialidades calcadas del catálogo real, nunca inventadas para llenar
un número redondo) exige 2 directores aquí, no 3:
`agricultura_pequenoproductor`, `agricultura_agroindustria`.
`officials[42..43]` — el array de `generateOfficials` termina en 44
posiciones (0-43) en vez de 45, primer caso donde el conteo total no sube
de a 3.

### F4.15 — infraestructura rural regional

Extiende la cadena de seguridad alimentaria ya existente
(`calculateFoodSecurityWithTrade` [Agricultura, F3.6] →
`calculateFoodSecurityWithEnvironment` [Ambiente, F5.3] →
`calculateFoodSecurityWithRegions` [aquí, nuevo final]).

**Primera Capa A que filtra regiones por `type` en vez de promediar
todas:** `calculateRegionalFoodSecurityBonus` solo considera regiones
`type === "RURAL"` — la seguridad alimentaria depende específicamente de
la infraestructura de las zonas productoras (caminos para sacar la
cosecha, electrificación), no del promedio nacional; una capital con
excelente infraestructura no compensa que las zonas rurales estén
aisladas. Las 6 Capas A anteriores (Economía, Seguridad, Educación,
Defensa, Desarrollo Social) promedian TODAS las regiones sin distinción de
tipo — esta es la primera excepción, justificada porque "seguridad
alimentaria nacional" y "estado de las zonas urbanas" son conceptualmente
independientes de un modo que crimen/educación/pobreza no lo son. Si la
partida no sembró ninguna región `RURAL`, el bono es `0` (sin romper nada).

Multiplicativo (mismo criterio que Economía/Seguridad/Educación —
`povertyRate`/`coupRisk` son las únicas 2 excepciones aditivas, por ser
escalas de puntos 0-100 en vez de factores relativos). Los 2 call sites de
`foodSecurity` (`turn.ts`, `snapshot.ts`) migrados; el import de
`calculateFoodSecurityWithEnvironment` quedó sin uso en ambos y se eliminó.

### LRD propia — `AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION`

Mismo campo que `EDUCATION_UNIVERSITY_CONSTRUCTION` (`infrastructureLevel`)
— sube la infraestructura de una región elegida, alimentando directamente
`calculateRegionalFoodSecurityBonus` (que solo lee `RURAL`, así que el
efecto es más fuerte si se elige una región rural, aunque la función no lo
exige).

**Verificación combinada (F4.14+F4.15+LRD):** 18 tests nuevos (4 en
`game-factory.test.ts`, 10 en `infrastructure.test.ts`, 4 en
`long-running-decisions.test.ts`; 819 tests totales, antes 801). `npx
tsc`: 139 (mismo baseline). `npx eslint`: sin ninguna advertencia nueva.
Ciclo completo verificado con script exploratorio vía `processTurn` real
(preset `pobre_con_potencial`): bono inicial `-0.05` (capado, región rural
con `infrastructureLevel=30`), LRD completado subió la infraestructura a
`45` (+15 calibrado) y el bono mejoró a `-0.03` en consecuencia.
`scripts/simulate.ts` re-corrido: 0 anomalías en los 3 presets.

## ✅✅✅ Fase 4 — los 7 ministerios de Fase 3 tienen su primera ronda de
## profundización (3 capas cada uno) — sept 2026 ✅✅✅

Economía (F4.1-3+LRD), Seguridad (F4.4-5+LRD), Educación (F4.6-7+LRD),
Defensa (F4.8-9+LRD), Desarrollo Social (F4.10-11+LRD), Justicia
(F4.12-13+LRD), Agricultura (F4.14-15+LRD). 819 tests totales (577 cierre
Fase 3 → 650 cierre Fase 5 → 723 primera ronda de 4 ministerios → 755
Treaty → 769 LRD de esos 4 → 786 Desarrollo Social → 801 Justicia → 819
Agricultura).

**Patrón consolidado, con sus 3 excepciones documentadas:**
- **Capa B (directores):** 3 `MINISTRY_DIRECTOR` calcados de las
  categorías del catálogo de F3.x — excepto Agricultura, con 2 (su
  catálogo tiene 2 categorías, no 3).
- **Capa A (regional):** extiende la cadena de wrappers existente con un
  factor multiplicativo basado en un campo genérico de `Region`
  (`infrastructureLevel`/`accessModifier`) — excepto Defensa y Justicia
  (sin "aggregate scalar" propio, usan un término **aditivo** sobre un
  campo delta-acumulante de `regimeMetrics`/`coupRisk`) y Agricultura
  (primera en filtrar por `type` de región en vez de promediar todas).
- **LRD propia:** toca SIEMPRE un campo directamente mutable de `Region` o
  `resourceStocks` — NUNCA un campo de catálogo con drift, lección
  aplicada desde el diseño en los 7 casos (evitando repetir el bug de
  F3.1/F3.2).

**Pendiente sin fecha:** otros tipos de tratado (no agresión, comercial);
jugar una partida real (nunca se ha hecho en toda esta racha desde F3.1 —
la simulación automática es solo un proxy de integración sin decisiones de
jugador). La vista `/relaciones-exteriores` dedicada se resolvió justo
después de este hito — ver sección al final del documento.

---

## Como profundizar un ministerio (Fase 1, sept 2026)

Antes de F1, los sistemas de Salud-3A/3B (programas, LRD, crisis) estaban
acoplados a Salud por `switch` sobre el tipo. Replicarlos en los 7 ministerios
restantes hubiera significado editar `turn.ts` y 3 archivos del motor en cada
sesion. F1 los llevo al mismo modelo de **registro** que ya usaba
`resource-balance.ts` (`MINISTRY_RESOURCE_PROFILES`): el motor central itera
sobre un registro sin conocer el ministerio o los detalles de cada entrada;
añadir algo nuevo es añadir una entrada al registro, no tocar el motor.

**Los 4 registros a rellenar al profundizar un ministerio** (ninguno requiere
tocar `turn.ts`; las 3 primeras orquestaciones en `turn.ts` ya son agnosticas):

1. **Recursos cross-ministry** — `resource-balance.ts:MINISTRY_RESOURCE_PROFILES[ministryKey]`.
   Declara que produce/consume el ministerio. Ver `medical-professionals.ts`
   como plantilla de `computeProduction`/`computeConsumption`.
2. **Programas persistentes** — `programs.ts:MINISTRY_PROGRAM_PROFILES[type]`.
   Cada entrada declara `ministryKey`, `label`, `baseCost` (se escala por
   poblacion automaticamente) y un `applyEffect?` opcional. Requiere sumar el
   nuevo valor al enum `ProgramType` en `schema.prisma` (+ migracion) — el
   codigo del motor no necesita cambios, solo la entrada del registro.
   `MinistryProgram.ministryKey` (columna, default `HEALTH`) permite que cada
   panel de ministerio filtre solo sus propios programas — ver el filtro en
   `programs-panel.tsx` como ejemplo a replicar en el panel del ministerio nuevo.
3. **Decisiones de varios meses (LRD)** — `long-running-decisions.ts:LRD_EFFECT_HANDLERS[type]`.
   Un handler `(lrd, state) => void` por tipo. Requiere sumar el valor al enum
   `LRDecisionType` (+ migracion). Sin columna de ministerio: cada tipo ya es
   ministerio-especifico por nombre, y cada ministerio expone sus propios
   builders de UI (ver `buildHospitalConstructionInput` como plantilla).
4. **Crisis** — `health-crises.ts:CRISIS_DETECTORS[ministryKey]` (a pesar del
   nombre del archivo, el registro es generico — mover a un archivo propio
   si el ministerio nuevo no es Salud). Cada `CrisisDetector` declara
   `eventType`, `notificationType`, `notificationTitle`, `detect(state, rng, ctx)`
   y un `applyEffects?` opcional que puede generar notificaciones propias
   (ver `applyMalpracticeEffects` como plantilla para efectos que abren casos
   judiciales o similares). `ctx: CrisisContext` es el unico dato que `turn.ts`
   precalcula una vez por turno (hoy solo `completedLRDTypes`) — todo lo demas
   que un detector necesite, debe leerlo de `state` directamente.

**Lo que NO se generalizo — decision deliberada:** `Region.healthCoverage`
(facilities/beds/operationalCost por nivel hospitalario) se evaluo para
generalizar a `Region.coverage: Record<ministryKey, CoveragePerLevel>`, pero
se descarto: los niveles de cobertura de Salud (camas, facilities) no tienen
un shape que sirva a Educacion (escuelas/docentes) o Seguridad
(comisarias/patrullas) sin degradar a un `Record<string, unknown>` sin
tipado — que no es mejor que la alternativa. **El patron correcto es que
cada ministerio que necesite desglose territorial anada su PROPIA columna
JSON a `Region`** (`educationCoverage`, `securityCoverage`, etc.), siguiendo
el precedente de `healthCoverage`, en vez de forzar un shape unico. Los
campos ya genericos de `Region` (`populationPercent`, `povertyRate`,
`infrastructureLevel`, `accessModifier`, `povertyModifier`, `type`) sirven a
cualquier ministerio sin cambios.

---

## Elecciones legislativas (F2.2, SPEC §4.2)

Antes de F2.2 las bancas del Congreso se generaban una vez en `game-factory.ts`
al crear la partida y nunca se recomponían — el Congreso era un obstáculo
estático durante toda la partida. `SENATE_ELECTION_CYCLE_YEARS` (4 años) ya
estaba declarada en `balance.ts` desde antes, pero nunca conectada.

**Formula** (`legislative-elections.ts:runLegislativeElection`):
```
approvalSwing = (aprobacionGeneral - 50) × ELECTION_APPROVAL_SWING_FACTOR
oficialista:  popularidad += approvalSwing + swing_aleatorio
oposicion:    popularidad += -approvalSwing / n_partidos_opositores + swing_aleatorio
```
Las popularidades se renormalizan a que sumen 100, y las bancas se reparten
por **método de resto mayor** (cada partido recibe el piso de su cuota
exacta; las unidades sobrantes van a los mayores restos decimales) —
preserva el total EXACTO de bancas de cada cámara, no cambia el tamaño del
Congreso, solo quién lo ocupa.

**Ajustar:**
- `SENATE_ELECTION_CYCLE_YEARS`: cada cuántos años se recompone (default 4)
- `ELECTION_APPROVAL_SWING_FACTOR` (0.3): cuánto pesa la aprobación del
  gobierno en el resultado — subir para que gobernar bien/mal importe más
- `ELECTION_RANDOM_SWING_MAGNITUDE` (±4): cuánta imprevisibilidad tienen las
  elecciones independiente de la gestión

**Nota sobre la muestra de senadores:** `Party.seatsLower/seatsUpper` son
las bancas "reales" (pueden ser cientos), pero `simulateSenateVote`
(congress.ts) ya vota sobre una muestra representativa más chica (los
`Senator[]` individuales con `personalIdeology` propia). La elección
preserva el TAMAÑO de esa muestra, no el total real de bancas — ver el
comentario en `runLegislativeElection`.

**Pendiente de diseño, no resuelto en F2.2:** qué pasa con las legislativas
si el jugador aprobó `autogolpe-constitucional` o `reeleccion-indefinida`
(el catálogo de leyes ya las tiene). Hoy la elección se celebra igual,
sin verificar el régimen vigente.

---

## Decisiones bloqueantes ante crisis (F2.1, SPEC §7.10)

"Hay un brote de epidemia, ¿declarás cuarentena nacional?" — a diferencia de
un `Event` pasivo (se resuelve solo, el jugador solo lee el resultado en
notificaciones), una entrada en `CRISIS_DECISIONS` bloquea `advanceMonth`
hasta que el jugador elige una opcion.

**Para añadir una decision nueva:**
1. Añadir una entrada a `CRISIS_DECISIONS` en `balance.ts`, con `key` = el
   `EventType` que la dispara (no importa si el evento lo genera
   `CRISIS_DETECTORS` de health-crises.ts o el sistema general de
   `events.ts` — `turn.ts` PASO 11e los revisa genericamente por `type`).
2. Cada `DecisionOption` declara sus `effects` (`regimeMetrics` y/o
   `treasuryDelta`, ambos opcionales). Sin logica de codigo adicional.
3. Nada mas que tocar: la deteccion (PASO 11e), el bloqueo (`advanceMonth`),
   la persistencia (`PendingDecision`) y la UI (`pending-decision-modal.tsx`)
   ya son genericos.

**Piezas del sistema:**
- `src/lib/engine/crisis-decisions.ts` — funciones puras:
  `detectNewPendingDecisions`, `findDecisionOption`,
  `applyDecisionOptionEffects` (clampa metricas de regimen a [0,100]).
- `PendingDecision` (schema) — autocontenida, sin FK a `Event`: los ids de
  `Event` que genera el motor no coinciden con el id autogenerado al
  persistir (ver ISSUES.md), asi que el contexto para renderizar
  (`context.eventDescription`) se copia directo del evento al detectarse.
- `resolvePendingDecision` (`app/actions/decisions.ts`) — Server Action
  independiente: aplica los efectos de inmediato (NO avanza el mes, no pasa
  por `processTurn`) y marca la decision resuelta.
- El modal (`pending-decision-modal.tsx`) no tiene boton de cerrar — es
  deliberado, refleja que la decision es obligatoria.

---

## Costos fijos escalados por poblacion (F0.1)

Todo costo fijo en USD (organismos, leyes, programas, LRD, contratacion de
candidatos, compra de afinidad mediatica) esta calibrado contra
`REFERENCE_POPULATION` (50M — poblacion de `estable_democratico`, el preset
por defecto) y se escala proporcionalmente via:

```
scaleByPopulation(baseline, population) = baseline × (population / REFERENCE_POPULATION)
```

`population` es un parametro **opcional** en las funciones que escalan
(`defaultCostFor`, `buildHospitalConstructionInput`,
`buildMedicalResearchInput`, `computeHireCost`): omitirlo devuelve el
`baseline` sin cambios, exactamente como antes de F0.1. Todo codigo nuevo que
declare un costo fijo en `balance.ts` debe pasar por `scaleByPopulation` en
su punto de uso — nunca hardcodear el monto para un pais de tamaño fijo.

**Caso especial — `LawCatalog`:** es una tabla global sin `gameId`, compartida
entre partidas de distinto tamaño. Su `cost` y `effectsJson.monthlyCost` NO
se escalan ni se persisten escalados: se escalan al hidratar `GameState` en
`app/actions/{turn,game}.ts` y al listar el catalogo en
`app/actions/congress.ts`, usando la poblacion de cada partida en ese momento.

Para ajustar la poblacion de referencia: `BALANCE.md` → sección "Donde
ajustar" arriba, mas `REFERENCE_POPULATION` en `balance.ts`. Cambiarla
reescala TODOS los costos fijos del juego de una vez.

---

## Programas operativos de Salud (Sesion Salud-3A Capa D)

Los programas persistentes los activa el Ministro de Salud sin aprobacion del
Senado. El descuento mensual del tesoro es automatico (igual que las leyes
activas y las LRD). Ver `programs.ts` para el ciclo completo.

Para ajustar:
- **Costos**: `PROGRAM_VACCINATION_COST`, `PROGRAM_PREVENTION_COST`, `PROGRAM_MENTAL_HEALTH_COST`
- **Efectividad por mes** (puntos-porcentaje de prevalencia que baja):
  `VACCINATION_PREVALENCE_DECAY` (0.8), `PREVENTION_PREVALENCE_DECAY` (0.15),
  `MENTAL_HEALTH_PREVALENCE_DECAY` (0.5)
- **Minimo alcanzable** como fraccion de la prevalencia de equilibrio (`diseaseTargetPrevalence`, Issue 11):
  `VACCINATION_MIN_RATIO` (0.10), `PREVENTION_MIN_RATIO` (0.90),
  `MENTAL_HEALTH_MIN_RATIO` (0.20)
- **Recuperacion al desactivar** (pp/mes hacia el equilibrio):
  `VACCINATION_RECOVERY_RATE` (0.4), `PREVENTION_RECOVERY_RATE` (0.2),
  `MENTAL_HEALTH_RECOVERY_RATE` (0.3)
- **Bonus de aprobacion salud mental**: `MENTAL_HEALTH_APPROVAL_BONUS` — POVERTY +3/mes, MIDDLE +2/mes

### Sub-decisiones legacy

Las sub-decisiones booleanas `vacunacion` y `saludMental` del seed se mantienen
(el SPEC las pide). Mientras un programa equivalente esté activo, **dejan de aplicar su efecto**
para no contarlo dos veces (ver "Solapes" en Sub-decisiones de ministerio, Issue 12).

### Tipos 4 y 5 (construccion e investigacion) — LRD

Estos programas usan el sistema generico de Long-Running Decisions definido en
`long-running-decisions.ts`. No requieren el modelo `MinistryProgram`; son
LRD con `type=HOSPITAL_CONSTRUCTION` o `MEDICAL_RESEARCH`. La UI los lanza
desde el mismo modal (pestaña "Largo plazo").

- `HOSPITAL_COSTS` / `HOSPITAL_DURATIONS`: costo y duracion por nivel (primario/secundario/terciario)
- `HOSPITAL_BEDS_ADDED` / `HOSPITAL_FACILITIES_ADDED`: cuanto aumenta la region al completarse
- `MEDICAL_RESEARCH_COST` / `MEDICAL_RESEARCH_DURATION`: costo y duracion (48 meses)
- `MEDICAL_RESEARCH_MORTALITY_REDUCTION` (0.5): si la enf. ya tenia vacuna, reduce su mortalityRate a la mitad. Si no, desbloquea vacuna (hasVaccine=true).

---

## Produccion de profesionales medicos (Sesion Salud-3A Capa E)

Primera activacion real del sistema de Cross-Ministry Dependencies de Salud-1.

```
output_mensual = (edu.budget/100) × (edu.efficiency/100) × population × MEDICAL_PROFESSIONALS_FACTOR
demanda_mensual = Σ region.beds(level) × MEDICS_PER_BED
```

Calibrado: pais ilustrativo de 10M pop (edu 16%/60%, red 3.800 beds → demanda
760) produce 912 medicos → superavit +20% (margen comodo). Educacion
abandonada (2%/20%) produce 38 → factor operativo floor (5%). Ver
`medical-professionals.ts`.

> NOTA: 10M es una cifra ilustrativa del ejemplo, no corresponde a ningun
> preset real (van de 25M a 80M — ver `game-factory.ts:getPresetConfig`).
> Este factor SÍ escala con `population` naturalmente (es per-cápita), a
> diferencia de los costos fijos de F0.1 — ver KNOWN_ISSUES.md #4.

Para ajustar:
- `MEDICAL_PROFESSIONALS_FACTOR` (0.00095): subir si quieres mas mdcs en promedio
- `MEDICS_PER_BED` (0.2): subir si la red demanda mas medicos por cama
- `MEDICS_SURPLUS_BONUS_CAP` (0.2): bonus maximo de coverage operativa por superavit
- `MEDICS_OPERATIONAL_FLOOR` (0.05): floor del factor operativo (nunca 0)

### Factor operativo vs eficiencia de gestion

El `calculateHospitalOperationalFactor` retorna un factor en
`[MEDICS_OPERATIONAL_FLOOR, 1.2]` que se aplica en `calculateRegionalCoverage`
para escalar la cobertura efectiva de los hospitales. **No** modifica
`ministry.efficiency` del ministerio HEALTH — esa sigue calculandose normalmente
en `calculateMinistryEfficiency` (gestion pura).

La curva de bonus por superavit es `1 - exp(-surplus/20)` (cap `MEDICS_SURPLUS_BONUS_CAP`),
reutilizando el patron del sistema generico `RESOURCE_TYPES` con `bonusX=20`.

### MINISTRY_RESOURCE_PROFILES (registro de perfiles)

El motor generico de Cross-Ministry (`calculateResourceFlows`) itera un
registro tipado en codigo (`MINISTRY_RESOURCE_PROFILES` en `resource-balance.ts`).
Cada ministerio declara que produce/consume y como (fixed o computed). Añadir
nuevas dependencias (Defensa-3, Economica-3, etc.) es añadir entradas a ese
registro, no reescribir el motor.

## Costos de leyes y organismos (Issue 3)

Los costos fijos en USD se escalan por población para pesar lo mismo respecto del ingreso
mensual (`ingreso = 45 × población`). Código: `engine/cost-scale.ts`.

```
costo = costoBase × población / referencia
```

| Familia | Referencia | Constante |
|---|---|---|
| Programas, hospitales, investigación (Salud-3A), contratación, compra de afinidad | 10M | `COST_REFERENCE_POPULATION` |
| Leyes y organismos (Contraloría sembrada, rango del slider) | 50M | `LAW_COST_REFERENCE_POPULATION` |

Leyes: `effectsJson.monthlyCost` se cobra cada mes; `cost` es un costo único al promulgar
(negativo = ingreso) y solo aplica a leyes sin `monthlyCost` (`lawCostProfile`).

Para ajustar: subir `LAW_COST_REFERENCE_POPULATION` abarata todas las leyes y organismos a la
vez (a 50M la ley mediana de 400M/mes pesa ≈18% del ingreso mensual y la más cara ≈40%).

Presupuesto de organismos creables: `ORGANISM_BUDGET_MIN/MAX` (50M–500M a la población de
referencia de leyes, escalado por población). El motor acota el valor pedido por el cliente
(`clampOrganismBudget`); un presupuesto negativo sumaría dinero cada mes.

## Capacidad hospitalaria y colapso (Issue 5)

Demanda de camas de una región (`engine/hospital-capacity.ts`):

```
demanda = población × %región × sickRate% × HOSPITALIZATION_SHARE
saturación = demanda / camas        (colapso si > COLLAPSE_SATURATION_THRESHOLD 3 meses seguidos)
```

- `HOSPITALIZATION_SHARE` (0,00042): las camas del juego son una unidad abstracta (~160× menos que las
  reales), así que esta fracción también lo es. Calibrada con `sickRate ≈ 49 %` (el de una partida nueva,
  Issue 11; era 0,0005 con un 41 % que no era el valor real): red inicial estable
  0,3–1,2; pobre/crisis 1,4–3,2 en regiones rurales; post-conflicto hasta 10. Subirla vuelve más
  frágil el sistema; bajarla lo relaja.
- La red sembrada (camas, establecimientos, costo operativo) se escala con la población, referencia
  `HEALTH_NETWORK_REFERENCE_POPULATION` (10M). Un hospital construido añade camas con el mismo escalado.
- El detector de colapso y la mortalidad por saturación (`min(2, (ratio−1)/3)`) usan las mismas funciones.

## Epidemiología (Issue 11)

Un único objetivo de prevalencia por enfermedad (`diseases.ts:diseaseTargetPrevalence`):

```
equilibrio = base × (1 − (eficiencia/100) × preventionSensitivity) + contagio
contagio   = contagionRate × (1 − eficiencia/100) × CONTAGION_MULTIPLIER   (solo transmisibles)
```

- **Siembra:** cada enfermedad nace en su equilibrio con `DISEASE_SEED_HEALTH_EFFICIENCY` (55, la eficiencia con
  que nacen los ministerios). Antes nacía en 0 y el sickRate subía ~3 pts/mes durante años (de ~4 % a ~61 %).
- **Recuperación mensual** (`programs.ts`): sin programa, la prevalencia tiende a ese equilibrio (0,2–0,4 pp/mes),
  de modo que la eficiencia de Salud mueve el sickRate (SPEC: "función de Salud.eficiencia"). Antes el objetivo era
  `base + contagio` y la eficiencia casi no importaba (≈61 % con cualquier política).
- **Programas:** su mínimo ahora se mide sobre el equilibrio (`MIN_RATIO × equilibrio`), no sobre `prevalenceBase`; con
  la base, la prevención (0,9 × base) no habría tenido efecto con eficiencia ≥ 20.
- sickRate de equilibrio del catálogo: eficiencia 20 → 57 %, 55 → ≈49 %, 80 → 41 %, 100 → 35 %.
- `LE_SICK_FACTOR` 0,28 → 0,12: el factor se calibró con sickRate ≈ 20 % (penalización ≈ 5,6 años); con 45–50 % restaba
  13–14 años. Con 0,12 la penalización de una partida normal es ≈ 5,8 años, y entre política mala y excelente varía ≈ 2,7 años.
- Para ajustar la dificultad sanitaria: `prevalenceBase` / `preventionSensitivity` (seed-catalogs.ts), `LE_SICK_FACTOR`,
  y `HOSPITALIZATION_SHARE` si cambia el sickRate típico.

## Sub-decisiones de ministerio (Issue 10)

SPEC 4.1: *"cada cambio en una sub-decisión modifica los indicadores correspondientes"*. Antes
eran decorativas (solo la UI las leía). Ahora cada una desplaza indicadores, aprobación por clase
y costo. **Es una propuesta de balance**: la fuente de verdad son `SUB_DECISION_EFFECTS` y
`BALANCE.SUBDECISION_EFFECT_SCALE` en `balance.ts` (esta tabla se generó de ahí); el cálculo está en
`engine/sub-decision-effects.ts`.

```
numérica:  efecto = coeficiente × (clamp(valor, rango) − neutral)
booleana:  efecto = coeficiente (completo) si el valor ≠ neutral, 0 si no
grupo:     valor_i = valor_i / Σ valores del grupo × 100        (suma 100, como pide el SPEC)
indicador = fórmula existente (ministerios, leyes...) + Σ efectos de sub-decisiones
costo     = Σ (coeficiente × unidades), escalado por población (COST_REFERENCE_POPULATION)
```

- **Neutral = valor sembrado** (`generateMinistries`; `hospitalesPublicos`, que no se siembra, usa 50):
  con los valores iniciales el efecto es exactamente 0, así que una partida nueva no cambia.
- Efectos **lineales y acotados** al rango: un valor extremo (o manipulado) no dispara un indicador.
  Un test fija que ningún extremo supera 6 puntos de indicador, 3 de aprobación ni el 10% del ingreso.
- Dónde se aplican: `indicators.ts` (pobreza, desempleo, enfermos, alimentación, crimen, educación,
  Gini, inflación), `economy.ts` (PIB en % y gasto), `approval.ts` (por clase) y `corruption.ts`
  (reducción mensual de corrupción). Hay efectos de segundo orden esperables: p. ej. más desempleo
  sube la pobreza (0,5) y el costo de una decisión amplía el déficit, que sube la inflación.
- Para que ninguna decisión domine, las de "más es mejor" llevan **costo** y las "X vs Y" un efecto
  contrario en otro indicador o clase.
- `BALANCE.SUBDECISION_EFFECT_SCALE` (1) multiplica indicadores y aprobación (no costos): 0 las
  desactiva, 0.5 las reduce a la mitad.

| Ministerio | Decisión | Neutral | Rango | Indicadores (por unidad) | Aprobación (por unidad) | Costo/mes a 10M (por unidad) |
|---|---|---|---|---|---|---|
| Salud | `hospitalesPublicos` | 50 | 0–100 | enfermos -0.03 | pob. extrema +0.03, pobreza +0.03, élite -0.02 | +40.000 |
| Salud | `vacunacion` | sí | al cambiar | enfermos +1.5 | pobreza -1, media -1 | -1.000.000 |
| Salud | `saludMental` | no | al cambiar | enfermos -1 | media +1, pobreza +0.5 | +1.000.000 |
| Educación | `primaria` | 40 | grupo etapas (suma 100) | educación +0.05, pobreza -0.02 | — | — |
| Educación | `secundaria` | 35 | grupo etapas (suma 100) | educación +0.03, desempleo -0.03 | — | — |
| Educación | `superior` | 25 | grupo etapas (suma 100) | educación +0.02, PIB % +0.08, Gini +0.02 | — | — |
| Educación | `enfoqueSTEM` | 60 | 0–100 | PIB % +0.04, desempleo -0.012, educación -0.015 | — | — |
| Educación | `becas` | sí | al cambiar | educación -1 | pob. extrema -1, pobreza -1.5, media -1 | -1.500.000 |
| Economía | `tasaInteres` | 4.5 | 1–20 | desempleo +0.1, PIB % -0.35 (inflación: ver política monetaria) | — | — |
| Economía | `salarioMinimo` | 350 | 100–1000 | pobreza -0.005, desempleo +0.004, inflación +0.0036 | pobreza +0.004, pob. extrema +0.003, élite -0.003 | — |
| Economía | `politicaIndustrial` | 50 | 0–100 | PIB % +0.03, desempleo +0.02, Gini +0.03 | pobreza -0.02, élite +0.02 | — |
| Economía | `iva` | 16 | 0–30 | pobreza +0.08, inflación +0.06 | pob. extrema -0.18, pobreza -0.18, media -0.09 | — (cambia la recaudación) |
| Economía | `impuestoRenta` | 25 | 0–50 | Gini -0.08, PIB % -0.03 | élite -0.12, media -0.04, pobreza +0.02 | — (cambia la recaudación) |
| Economía | `impuestoSociedades` | 25 | 0–45 | PIB % -0.08, desempleo +0.04 | élite -0.12 | — (cambia la recaudación) |
| Economía | `emisionMonetaria` | 0 | 0–30 | — (inflación: ver política monetaria) | media -0.02, élite -0.02 | — (entra al tesoro) |
| Economía | `aranceles` | 10 | 0–40 | inflación +0.05, desempleo -0.03 | pobreza -0.03, media -0.02, élite +0.02 | — (ingreso arancelario: ver comercio exterior) |
| Economía | `intervencionCambiaria` | 0 | 0–100 | — | media +0.005, élite +0.01 | — (costo: ver tipo de cambio) |
| Defensa | `tropasActivas` | 50000 | 10000–200000 | desempleo -0.000008, crimen -0.000005 | élite +0.000008 | +150 |
| Defensa | `gastoEquipamiento` | 40 | 0–100 | crimen -0.01 | élite +0.02 | +50.000 |
| Defensa | `servicioMilitar` | no | al cambiar | desempleo -0.8, crimen -0.3 | pob. extrema -1.5, pobreza -2, media -2, élite +1 | +1.000.000 |
| Seguridad | `patrullajeUrbano` | 60 | 0–100 | crimen -0.02 | pob. extrema -0.02, élite +0.02 | — |
| Seguridad | `politicaDrogas` | 50 | 0–100 | crimen +0.012, enfermos -0.012 | pobreza +0.02, pob. extrema +0.02, élite -0.01, media -0.01 | — |
| Seguridad | `inversionCarceles` | 30 | 0–100 | crimen -0.015 | media +0.01 | +60.000 |
| Justicia | `juecesContratados` | 200 | 0–1000 | crimen -0.002, reducción corrupción +0.0005 | — | +10.000 |
| Justicia | `prioridadCorrupcion` | 60 | 0–100 | crimen +0.015, reducción corrupción +0.01 | media +0.02 | — |
| Justicia | `durezaPenal` | 50 | 0–100 | crimen -0.012 | élite +0.01, media +0.01, pobreza -0.02, pob. extrema -0.02 | +30.000 |
| Agricultura | `subsidioPequenoProductor` | 70 | 0–100 | seg. alimentaria +0.02, Gini -0.02, PIB % -0.01 | pob. extrema +0.02, pobreza +0.02, élite -0.02 | — |
| Agricultura | `infraestructuraRural` | 40 | 0–100 | seg. alimentaria +0.03, pobreza -0.01 | — | +40.000 |
| Desarrollo social | `focalizacion` | 60 | 0–100 | pobreza +0.015 | media +0.03, élite +0.01 | +50.000 |
| Desarrollo social | `prioridadNinos` | 40 | grupo prioridades (suma 100) | educación +0.015, pobreza -0.01 | media +0.01 | — |
| Desarrollo social | `prioridadAdultosMayores` | 35 | grupo prioridades (suma 100) | enfermos -0.01 | pobreza +0.02, pob. extrema +0.02 | — |
| Desarrollo social | `prioridadMujeres` | 25 | grupo prioridades (suma 100) | desempleo -0.01, Gini -0.015 | media +0.015 | — |

Unidades: "por unidad" es por punto del slider (o por USD / soldado / juez en las que no son 0–100);
las booleanas aplican el coeficiente completo al cambiar de valor. `inflación` y `reducción corrupción`
son pequeñas porque esas escalas del motor lo son (inflación ≈ 0,2–0,5; corrupción ±1–3 pts/mes).

### Solapes con programas y leyes (Issue 12)

Cuatro sub-decisiones modelan lo mismo que un programa de Salud-3A o una ley. Mientras el reemplazo esté
activo, la sub-decisión no aplica los canales indicados (`SUB_DECISION_OVERLAPS` en `balance.ts`):

| Sub-decisión | Reemplazo activo | Canales anulados |
|---|---|---|
| `saludMental` | programa `MENTAL_HEALTH_PROGRAM` | indicadores, aprobación, costo |
| `vacunacion` | cualquier programa `VACCINATION_CAMPAIGN` | indicadores, aprobación, costo |
| `becas` | ley `becas-merito` | indicadores, aprobación, costo |
| `servicioMilitar` | ley `servicio-militar-obligatorio` | solo aprobación (la ley no modela empleo/crimen ni el costo mensual) |

Un programa cancelado o una ley no vigente no anulan nada. La UI muestra un aviso bajo los sliders. Es una propuesta
de balance: para cambiar un caso se edita su fila de la tabla.

## Presupuesto inicial y equilibrio fiscal (Issue 8)

Los 8 ministerios reciben `% del ingreso` (`ingreso = 45 × población`). Fuera de ellos hay gasto
comprometido: Contraloría (`INITIAL_COMPTROLLER_BUDGET`, 6,7% del ingreso en cualquier país),
sueldos (`BASE_SALARY_PER_MINISTER` × funcionarios activos), leyes, sub-decisiones, obras, programas
e importaciones. Una partida nueva reparte `100% − gastos fijos de arranque` (93,3%) entre los
ministerios con los pesos 14/16/18/10/12/8/10/12, así que el primer mes cierra en equilibrio
(`initialMinistryBudgetTotal`, `generateMinistries(total)`). La UI mide "Restante"/"Déficit" contra
`100% − calculateCommittedSpendingPercent`.

Para ajustar: cambiar `INITIAL_COMPTROLLER_BUDGET` o `BASE_SALARY_PER_MINISTER` mueve la suma inicial
(el reparto se recalcula solo); los pesos relativos están en `generateMinistries`.

## Choques de eventos sobre los indicadores (Issue 25)

Los indicadores sociales se recalculan cada mes desde su fórmula (ministerios, leyes, sub-decisiones). Para que un evento deje huella,
suma un **choque** que se añade a la fórmula y se disipa solo (`engine/shocks.ts`):

```
indicador   = fórmula + choque                       desempleo, enfermos, crimen y seguridad alimentaria
choque(t+1) = choque(t) × EVENT_SHOCK_RETENTION + choques de los eventos del mes     (acotado a ±EVENT_SHOCK_MAX)
```

- `EVENT_SHOCK_RETENTION` (0.7): vida media ≈ 2 meses. `EVENT_SHOCK_MAX` (25): tope del choque acumulado, en puntos.
- Puntos de choque por punto de severidad: ola de criminalidad → crimen `EVENT_CRIME_SURGE_CRIME` (0.1); protesta → crimen `EVENT_PROTEST_CRIME` (0.03);
  desastre → alimentación `EVENT_DISASTER_FOOD` (−0.15); epidemia → enfermos `EVENT_EPIDEMIC_SICK` (0.1); crisis económica → desempleo
  `EVENT_ECONOMIC_CRISIS_UNEMPLOYMENT` (0.05). Ejemplos: ola de severidad 70 → +7 puntos de crimen (≈ +4,9 al mes siguiente); desastre de 60 → −9 de alimentación.
- Los efectos de segundo orden salen solos: el desempleo sube el crimen y la pobreza, la pobreza sube el crimen y la aprobación.
- Se guarda en `Game.indicatorShocks`; las partidas existentes empiezan sin choques. Los choques se disipan **al inicio** del turno (antes de
  calcular ingresos, eficiencias e indicadores), así que todos los pasos ven el mismo valor.

**Resto de los efectos de los eventos (Issue 26).** Cada evento declara sus efectos en `effectsApplied` y ahora todos tienen destino
(`events.ts:applyEventEffects` → `shocks.ts` / `event-effects.ts`); las magnitudes originales se reescalaron:

| Efecto declarado (evento) | Destino | Magnitud |
|---|---|---|
| `gdpPenalty` (crisis económica) | choque `gdpPct`: `calculateGDP` × (1 + choque/100); también baja la recaudación | −severidad × `GDP_CRISIS_PENALTY` (5) / 100 (−5 % a severidad 100) |
| `economicDisruption` (protesta) | choque `gdpPct` | −severidad × `EVENT_PROTEST_GDP` (0.01) |
| `infrastructureDamage` (desastre) | choque `gdpPct` (la producción se recupera mientras se reconstruye) | −severidad × `EVENT_DISASTER_GDP` (0.03) |
| `healthMinistryPenalty` (epidemia, hoy no se genera) | choque `healthEfficiency`: se resta a la eficiencia de Salud (paso 5) | severidad × `EVENT_EPIDEMIC_HEALTH_EFFICIENCY` (0.1) |
| `securityPressure` (ola de criminalidad) | choque `securityEfficiency`: se resta a la eficiencia de Seguridad (paso 5) | severidad × `EVENT_CRIME_SURGE_SECURITY_EFFICIENCY` (0.1) |
| `corruptionIncrease` (escándalo) | suma a la corrupción de cada funcionario activo (persiste; la reducen Contraloría y Fiscalía) | severidad × `EVENT_SCANDAL_CORRUPTION` (0.02) |
| `reputationDamage` (escándalo) | resta reputación a los `EVENT_SCANDAL_EXPOSED_OFFICIALS` (3) activos más corruptos | severidad × `EVENT_SCANDAL_REPUTATION` (0.1) |
| `militarySubordinationPenalty` (golpe) | `regimeMetrics.militarySubordination` (se mueve hacia su base con `REGIME_REGENERATION_RATE`) | −severidad × `EVENT_COUP_MILITARY_SUBORDINATION` (0.15) |
| `stabilityDamage` (golpe) | `regimeMetrics.civilLiberties` | −severidad × `EVENT_COUP_CIVIL_LIBERTIES` (0.1) |
| `approvalPenalty` (escándalo, protesta, golpe, colapso hospitalario, mala praxis) | aprobación (ver "Aprobacion") | −severidad × `APPROVAL_EVENT_WEIGHT`; el golpe × `EVENT_COUP_APPROVAL_MULT` (2) |

- Los eventos sin `approvalPenalty` (ola de criminalidad, desastre, crisis económica, eventos de mercado…) usan severidad × `APPROVAL_EVENT_WEIGHT`, igual que
  antes. Con esta escala común el golpe es el único cuyo impacto en la aprobación cambia (×2); colapso hospitalario y mala praxis conservan el suyo.
- La referencia fiscal del primer mes (`fiscalBaseReference`) se calcula sin el choque de PIB de un evento de ese mes.
- Prueba e2e (Postgres, crisis + golpe + escándalo forzados en un turno): PIB −5,3 % que se recupera (choque −5 → −0,84 en 5 meses); subordinación militar y libertades civiles
  bajan 6 y 4 puntos y siguen su regeneración; los choques se guardan en `Game.indicatorShocks`.

## Panel de Economía y proyección del próximo mes
No añade constantes: es una vista (`components/game/economy/economy-panel.tsx`, en la ficha del ministerio de Economía) sobre
`engine/economy-projection.ts:projectEconomyMonth(state, input)`. La función copia el estado, aplica las decisiones pendientes con las mismas
reglas del turno (presupuestos acotados a `MIN/MAX_BUDGET_PERCENT`, `applySubDecisionChanges`, Banco Central autónomo, respuesta a la crisis de deuda) y recorre con
las mismas funciones puras el orden de `processTurn`: recaudación y emisión (paso 2), gastos (3), comercio y tipo de cambio (5d), caja y deuda (4 y 13b),
inflación (8) y calificación (13b). El panel compara "sin cambios" (la misma proyección sin decisiones) con "con tus decisiones".
- Es una estimación: no incluye eventos (azar), leyes u organismos nuevos, ni los cambios de eficiencia y corrupción del mes (el motor recalcula las
  eficiencias en el paso 5, lo que mueve el PIB y el comercio unos puntos). Un test compara la caja proyectada con la de `processTurn` (tolerancia 3 % de la recaudación).
- Reemplaza al resumen fiscal que vivía dentro de las decisiones de Economía; muestra además la crisis de deuda con sus botones, indicadores clave y el detalle fiscal, monetario y comercial.

## Producción industrial (Economía, Fase 4: entrega A)
Economía produce `industrial_output`; Salud, Defensa y Agricultura lo consumen (equipamiento, maquinaria, insumos). Es un recurso de **flujo** (como los
profesionales médicos de Salud): no hay stock, cada mes se compara la oferta con la demanda (`engine/industry.ts`, paso 5b del turno).
```
oferta  = INDUSTRY_SUPPLY_FACTOR × (eficiencia de Economía / EXPORT_REFERENCE_EFFICIENCY) × protección
protección = 1 + INDUSTRY_PROTECTION_EFFECT × (50 − politicaIndustrial) / 50
demanda = Σ (presupuesto% del consumidor / 100 × INDUSTRY_DEMAND_SHARE)      Salud, Defensa y Agricultura
razón   = oferta / demanda
```
- `INDUSTRY_SUPPLY_FACTOR` (0.1275), `INDUSTRY_PROTECTION_EFFECT` (0.2) y `INDUSTRY_DEMAND_SHARE` (Salud 0,25, Defensa 0,6, Agricultura 0,5, Ciencia y Tecnología 0,3). El PIB y la
  recaudación se cancelan entre oferta y demanda, así que la razón no depende del PIB (no hay círculo con `calculateGDP`).
- **Equilibrio inicial**: con los presupuestos iniciales, Economía al 55 % y política industrial 50, la razón vale ≈ 1,05 (probado para 2, 10 y 60 millones de habitantes). Cae
  dentro de la banda neutral [`INDUSTRY_BAND_LOW` (1), `INDUSTRY_BAND_HIGH` (1.1)], donde ni los consumidores ni las exportaciones cambian: la partida nueva no se mueve.
- **Déficit** (razón < 1): la eficiencia del consumidor se multiplica por razón^`INDUSTRY_DEFICIT_EXPONENT` (0.6), con piso `RESOURCE_EFFICIENCY_FLOOR`. El turno avisa
  ("Escasez de producción industrial") cuando la razón baja de 0,9.
- **Excedente** (razón > 1,1): bono = `INDUSTRY_SURPLUS_BONUS_CAP` (0.1) × (1 − exp(−(razón − 1,1)/`INDUSTRY_SURPLUS_X` (0.3))).
- **Exportaciones**: la competitividad exportadora se multiplica por 1 + `INDUSTRY_EXPORT_EFFECT` (0.3) × desviación de la razón fuera de la banda neutral (acotada a [0,5; 1,5]).
- Tensión de la política industrial: el proteccionismo (0) sube la oferta (+20 %) y da bono a los consumidores, pero resta 25 % de apertura a las exportaciones; la apertura total
  (100) hace lo contrario. Un presupuesto militar enorme (p. ej. Defensa 30–35 %) crea escasez y resta eficiencia a los tres consumidores.
- Ajustes: sube `INDUSTRY_SUPPLY_FACTOR` si quieres una industria más holgada; sube `INDUSTRY_DEFICIT_EXPONENT` para castigar más la escasez.

## Ciclo económico (Economía, Fase 4: entrega A)
Un índice cíclico en [−1, 1] recorre las fases EXPANSIÓN → AUGE → RECESIÓN → DEPRESIÓN (`engine/business-cycle.ts`, `Game.businessCycle`). Cada fase dura un número de
meses sorteado y el índice se acerca al objetivo de la fase: índice(t+1) = índice + `CYCLE_SPEED` (0.25) × (objetivo − índice).
- Objetivos `CYCLE_TARGETS`: expansión +0,5, auge +0,9, recesión −0,5, depresión −0,9. Duraciones `CYCLE_PHASE_MONTHS` (meses): expansión 12–28, auge 3–8, recesión 8–18,
  depresión 4–10. Equilibrados para que el índice medio sea ≈ 0 (un test lo comprueba con 40 partidas de 20 años): el ciclo oscila, no desplaza el equilibrio.
- **Azar sembrado**: el sorteo de cada duración usa un RNG propio derivado de la semilla, el año y el mes (`createRNG`), independiente del RNG del turno: es reproducible y no
  desplaza los sorteos de eventos. La primera expansión dura `CYCLE_FIRST_EXPANSION_MONTHS` (4–28) para que la primera recesión no llegue en el mismo mes a todas las partidas.
  Una partida nueva arranca neutra (expansión, índice 0). Las partidas anteriores al ciclo (`{}`) se tratan igual.
- **Sobrecalentamiento**: con inflación anual sobre la meta + `CYCLE_OVERHEAT_MARGIN` (5) el auge se agota al doble de velocidad.
- **Efectos** (índice efectivo = índice; en recesión, índice × (1 − amortiguación)): PIB = `CYCLE_GDP_AMPLITUDE` (3) % × índice efectivo y desempleo = −`CYCLE_UNEMPLOYMENT_AMPLITUDE` (2.5)
  puntos × índice efectivo. La recaudación y la calificación lo reciben a través del PIB. La referencia fiscal del primer mes se calcula sin el ciclo (como sin el choque de un evento).
- **Amortiguación** (solo recesión, nunca el auge): min(`CYCLE_MAX_DAMPING` (0.5), `CYCLE_RATE_DAMPING` (0.35) × (tasa neutral − tasa)/tasa neutral + `CYCLE_CREDIBILITY_DAMPING` (0.25) ×
  credibilidad normalizada del Banco Central). Una tasa baja y un Banco Central autónomo suavizan la caída; tienen costo en inflación (Fase 2).
- Avisos al jugador al entrar en recesión, en depresión y al recuperarse. El panel de Economía muestra la fase, el índice y la amortiguación.
- Medición (Postgres, 24 partidas × 36 meses sin intervención): todas sobreviven, aprobación 31–56; PIB t36/t1 entre 0,97 y 1,13 con promedio ≈ 1,03 (oscila alrededor, sin deriva negativa), y las partidas están en fases distintas al mes 36. Industria (mismo estado, solo cambia la decisión, test de turno): Defensa al 35 % o apertura total restan eficiencia a Defensa, Salud y Agricultura y el proteccionismo no la baja.

## Proyectos de larga duración de Economía (Fase 4: entrega B)
Cinco obras que el jugador inicia desde la ficha de Economía (panel "Proyectos de largo plazo") y que usan las decisiones de varios meses (LRD) ya existentes (`engine/long-running-decisions.ts`, `engine/economy-projects.ts`). Cuestan un monto por mes durante la obra (se descuenta del tesoro y cuenta como gasto comprometido) y, **al completarse**, dejan un efecto permanente.
- **Sin estado nuevo en la partida**: los efectos se derivan de las LRD con estado COMPLETADA que ya viajan en la partida. Una partida que no construye nada no cambia (el equilibrio inicial queda intacto; un test lo comprueba con y sin la lista). La única migración (`20261105000000_economy_projects`) solo añade los cinco tipos al enum `LRDecisionType` de la base. Las obras en curso o canceladas no dan efecto.
- **Costo y duración los fija el motor** (el cliente solo manda el tipo); el costo mensual se escala por población como los hospitales. Valores a 10 millones de habitantes (≈ 450 M$ de recaudación mensual):

| Obra | Duración | Costo mensual | Máx. | Efecto al completarse | Retorno fiscal |
|---|---|---|---|---|---|
| Parque industrial | 18 meses | 14 M$ | 3 | PIB +0,8 %, desempleo −0,4 pts, oferta industrial +8 % | ≈ 5 años |
| Puerto y corredor logístico | 24 meses | 12 M$ | 3 | competitividad exportadora +6 % y PIB +0,2 % | ≈ 7 años |
| Fondo de estabilización fiscal | 12 meses | 10 M$ | 1 | amortigua la recesión del ciclo +20 % | sin retorno fiscal directo (es un seguro) |
| Reforma tributaria y modernización de la agencia | 12 meses | 16 M$ | 1 | evasión fiscal −0,6 pts | ≈ 5 años |
| Pesca industrial | 12 meses | 10 M$ | 1 | competitividad exportadora +5 % y seguridad alimentaria +3 | ≈ 4,5 años |

- **Rendimientos decrecientes** en las repetibles: con n obras completadas el factor es Σ `PROJECT_DECAY` (0.6)^i (i < n), es decir 1, 1,6 y 1,96. El tope por tipo (columna "Máx.") cuenta las obras completadas y las en curso, y en un mismo mes no se acepta más de lo permitido.
- **Dónde actúa cada efecto**: PIB (`calculateGDP`, % aditivo) y desempleo (`calculateUnemployment`); oferta industrial (razón oferta/demanda de "Producción industrial"); competitividad exportadora (`exportCompetitiveness`, multiplicador) y, por ella, el PIB; evasión fiscal (`evasionRate`, resta); seguridad alimentaria (`calculateFoodSecurity`); amortiguación del ciclo (`cycleDamping`): suma el fondo a la política (tasa baja y Banco Central) y el total se acota a `CYCLE_FUND_MAX_TOTAL` (0.7), por encima del tope de política `CYCLE_MAX_DAMPING`.
- **Calibración**: el retorno se midió con las funciones del motor (PIB e ingreso con y sin obra, estado inicial de 10 millones de habitantes): ninguna obra se paga en menos de ~4 años de juego, para que no dominen. Para ajustar: la tabla está en `BALANCE.ECONOMY_PROJECTS`.
- Se descartan por simplicidad: bono de calificación del fondo y ahorro real acumulado (el fondo es una obra, no una cuenta).

## Aranceles separados, libre comercio e inversión extranjera (Economía, Fase 4: entrega C)
Completa el comercio exterior (`engine/foreign-trade.ts`, `free-trade.ts`, `foreign-investment.ts`). Con todo en su valor inicial (arancel de exportación 0, sin acuerdos, incentivos 0, inversión en 100) nada cambia.

**Aranceles de importación y de exportación separados.** `aranceles` (inicial 10 %) es el arancel de importación (misma clave que antes: no hay migración de datos). Nueva sub-decisión `arancelesExportacion` (0–30 %, inicial 0, retenciones):
```
ingreso por aranceles de exportación = exportaciones × tasa/100                (al tesoro)
competitividad × (1 − EXPORT_TAX_ELASTICITY × tasa/100)
```
- `EXPORT_TAX_ELASTICITY` (2): con 10 % las exportaciones caen 20 % (PIB ≈ −2 %) y la recaudación neta sube ≈ 5,7 %; con 30 % el PIB cae ≈ 6 % y la recaudación neta sube ≈ 8,3 % (rendimientos decrecientes: casi todo el costo recae en el PIB y en la élite). La represalia de los socios sigue atada solo al arancel de importación.

**Libre comercio con 6 socios ficticios** (catálogo `BALANCE.FREE_TRADE_PARTNERS`; reparten el 100 % del comercio). Firmar un acuerdo es una negociación de varios meses (LRD `FREE_TRADE_AGREEMENT`, costo mensual escalado por población) y cada socio exige una condición al empezar (se evalúa solo al iniciar):

| Socio | Peso | Negociación | Costo mensual | Condición |
|---|---|---|---|---|
| Unión Austral | 28 % | 24 meses | 12 M$ | apertura comercial ≥ 60 |
| Liga Boreal | 22 % | 20 meses | 10 M$ | arancel de importación ≤ 8 % |
| Pacto del Pacífico | 18 % | 18 meses | 8 M$ | calificación crediticia ≥ 55 |
| Confederación Meridional | 14 % | 15 meses | 7 M$ | corrupción global ≤ 40 |
| Mancomunidad Andina | 11 % | 12 meses | 5 M$ | arancel de exportación ≤ 5 % |
| Alianza del Mar Interior | 7 % | 10 meses | 4 M$ | intervención cambiaria ≤ 30 % |

Un acuerdo firmado es una LRD completada (sin estado nuevo). Con cobertura c = Σ peso de los firmados (0–1):
```
exportaciones × (1 + FTA_EXPORT_BOOST × c)        otras importaciones × (1 + FTA_IMPORT_BOOST × c)
represalia × (1 − c)                              arancel de importación efectivo = arancel × (1 − FTA_TARIFF_CUT × c)
```
- `FTA_EXPORT_BOOST` (0.5), `FTA_IMPORT_BOOST` (0.15), `FTA_TARIFF_CUT` (0.3). Con los 6 socios el PIB sube ≈ 5 % (por `EXPORT_GDP_LINK`) y la recaudación neta ≈ +10 M$/mes (a 10 millones de habitantes), descontada la rebaja de aranceles. Retorno de cada negociación (midiendo con el motor): ≈ 4 años (los socios pequeños) a ≈ 7 años (Unión Austral).

**Inversión extranjera** (`GameState.foreignInvestment`, `Game.foreignInvestment`; índice, 100 = inicial). Se acerca con inercia a un objetivo que fija el clima de negocios:
```
clima    = 1 + FDI_W_RATING × (calificación − FDI_RATING_REF)/100 + FDI_W_CORRUPTION × (FDI_CORRUPTION_REF − corrupción)/100
             + FDI_W_OPENNESS × (politicaIndustrial − 50)/50 + FDI_W_TAX × (25 − impuestoSociedades)/100 + FDI_W_INCENTIVE × incentivos/100
objetivo = clamp(100 × clima, FDI_MIN, FDI_MAX);   índice += FDI_ADJUST × (objetivo − índice)
con d = índice/100 − 1:  PIB × (1 + FDI_GDP_EFFECT × d)   desempleo −FDI_UNEMPLOYMENT_EFFECT × d
remesas de utilidades = FDI_YIELD × d × PIB/12 (suman a las importaciones: empeoran la balanza y presionan el tipo de cambio)
costo de los incentivos = FDI_INCENTIVE_COST × incentivos/100 × PIB/12   (al tesoro)
```
- `FDI_BASE` (100), `FDI_MIN` (40), `FDI_MAX` (220), `FDI_ADJUST` (0.1), `FDI_RATING_REF` (70), `FDI_CORRUPTION_REF` (15), `FDI_W_RATING` (0.4), `FDI_W_CORRUPTION` (0.4), `FDI_W_OPENNESS` (0.3), `FDI_W_TAX` (0.3), `FDI_W_INCENTIVE` (0.5), `FDI_GDP_EFFECT` (0.06), `FDI_UNEMPLOYMENT_EFFECT` (3), `FDI_YIELD` (0.03), `FDI_INCENTIVE_COST` (0.006).
- Avisos al cruzar `FDI_WARN_LOW` (70, "Fuga de inversión extranjera") y `FDI_WARN_HIGH` (140, "Boom de inversión extranjera").
- Calibración (e2e, 24 partidas pasivas de 36 meses): el índice termina en ≈ 108 (`estable_democratico`), ≈ 98 (`pobre_con_potencial`), ≈ 96 (`crisis_economica`) y ≈ 91 (`post_conflicto`) — un clima mejor atrae más capital —, con PIB t36/t1 entre 0,98 y 1,10 (promedio ≈ 1,02) y sin causas nuevas de fin de partida. Con incentivos al 100 % el objetivo ronda 155: PIB ≈ +3 %, desempleo ≈ −1,5 puntos, remesas ≈ 45 M$/mes y un costo neto para el tesoro (no es gratis).
- La referencia fiscal del primer mes se calcula con la inversión en 100 (como sin ciclo y sin choque de eventos).

## Comercio exterior y tipo de cambio (Economía, Fase 4)

Antes el único comercio eran los medicamentos importados (`trade.ts`), `totalExports` valía siempre 0 y la política industrial no tenía efecto comercial.
Ahora hay un agregado comercial (`engine/foreign-trade.ts`, paso 5d del turno) que vale 1 (o 100) en el estado inicial, así que el equilibrio inicial no cambia:

```
competitividad = productividad × apertura × (tipoCambio/100)^EXPORT_FX_ELASTICITY × represalia / sanciones
  productividad = ((effEconomía + effAgricultura)/2) / EXPORT_REFERENCE_EFFICIENCY
  apertura      = 1 + EXPORT_OPENNESS_EFFECT × (politicaIndustrial − 50)/50
  represalia    = 1 − EXPORT_RETALIATION × max(0, arancel − arancelInicial)/100
exportaciones/mes   = PIB/12 × EXPORT_GDP_SHARE × competitividad
otras importaciones = PIB/12 × IMPORT_GDP_SHARE × (1 + IMPORT_OPENNESS_EFFECT × (politicaIndustrial − 50)/50)
                      × (tipoCambio/100)^−IMPORT_FX_ELASTICITY × ((1+arancel)/(1+arancelInicial))^−IMPORT_TARIFF_ELASTICITY
ingreso arancelario neto = otras importaciones × (arancel − arancelInicial)/100     (al tesoro; negativo si se bajan los aranceles)
balanza = exportaciones − (medicamentos + otras importaciones)       → snapshot: tradeBalance, totalExports, totalImports
PIB = fórmula × (1 + EXPORT_GDP_LINK × (competitividad − 1))
```

- `EXPORT_GDP_SHARE` (0.12) e `IMPORT_GDP_SHARE` (0.12): con todo en su valor inicial se compensan. `EXPORT_REFERENCE_EFFICIENCY` (55) es la eficiencia con la
  que nacen los ministerios. `EXPORT_OPENNESS_EFFECT` (0.25) y `IMPORT_OPENNESS_EFFECT` (0.4): la apertura total (100) sube las exportaciones 25 % y las importaciones 40 %.
- `EXPORT_FX_ELASTICITY` (0.8), `IMPORT_FX_ELASTICITY` (0.8): depreciar exporta más e importa menos. `EXPORT_RETALIATION` (0.5): aranceles de 40 % (30 puntos sobre el inicial) quitan 15 %
  de las exportaciones. `IMPORT_TARIFF_ELASTICITY` (1.2). `EXPORT_GDP_LINK` (0.1): +10 % de competitividad = +1 % de PIB (y de recaudación).
- El arancel inicial (10 %) ya está en la recaudación base (Issue 8), por eso solo cuenta la diferencia: subirlo da ingreso neto, bajarlo a 0 lo quita (un hueco de ~10 % de la
  recaudación en `estable_democratico`).
- Las sanciones del default (`sanctionsMultiplier` 1,5, Fase 3) dividen las exportaciones; los medicamentos importados cuestan `tipoCambio/100` veces más.
- Sub-decisiones nuevas de Economía (tabla de arriba): `aranceles` 0-40 % (inicial 10) e `intervencionCambiaria` 0-100 % (inicial 0). Las partidas existentes usan el valor inicial.

**Tipo de cambio real** (`GameState.exchangeRate`, `Game.exchangeRate`, `MonthSnapshot.exchangeRate`; índice 100 = inicial, más alto = moneda más débil):

```
objetivo = clamp(FX_BASE × (1 + FX_TRADE_WEIGHT × déficit comercial/(PIB/12) + FX_INFLATION_WEIGHT × (inflación − meta)
                              + FX_RATING_WEIGHT × max(0, FX_RATING_OK − puntaje de calificación)), FX_MIN, FX_MAX)
movimiento = FX_ADJUST × (objetivo − actual) × (1 − FX_DEFENSE_MAX × intervención/100)
costo de defenderlo = FX_DEFENSE_COST × movimiento evitado/100 × PIB/12      (sale del tesoro; no hay reservas explícitas)
inflación importada: + INFLATION_FX_PASSTHROUGH × max(0, tipoCambio − 100) puntos de presión de equilibrio (monetary.ts)
```

- `FX_BASE` (100), `FX_MIN` (50), `FX_MAX` (300), `FX_ADJUST` (0.2), `FX_TRADE_WEIGHT` (2), `FX_INFLATION_WEIGHT` (0.01), `FX_RATING_WEIGHT` (0.004), `FX_RATING_OK` (60),
  `FX_DEFENSE_MAX` (0.9), `FX_DEFENSE_COST` (0.5), `FX_WARN_MOVE` (10 %: aviso al jugador), `INFLATION_FX_PASSTHROUGH` (0.1).
- Calibración (e2e, 36 turnos sin intervención): `estable_democratico` queda en ≈ 100 con balanza ≈ 0; `crisis_economica` se deprecia a ~111 (inflación 17 %, calificación B) y
  tiene superávit comercial (~+300 M/mes); `post_conflicto` se deprecia a ~113 con déficit (~−100 M/mes). La intervención al 100 % deja la moneda en ~103 frente a ~112 y cuesta
  ~7 % de la recaudación al mes.
- La productividad exportadora sigue la eficiencia de Economía y Agricultura: con el equilibrio de corrupción del Issue 27 el PIB sin intervención se mantiene estable.

## Política monetaria (Economía, Fase 2)

Antes la inflación no tenía memoria: se recalculaba desde cero en cada llamada (≈0,2 "mensual"),
así que el 18 % de `crisis_economica` desaparecía en el primer mes, el shock de inflación de los
eventos se perdía y la crisis económica nunca se disparaba (comparaba la constante 0,2 con 15).
Ahora (`engine/monetary.ts`, paso 8 del turno) la inflación es **anual** y tiene inercia:

```
credibilidad = MONETARY_CRED_MIN sin Banco Central (o disuelto)
             = MIN + (MAX − MIN) × autonomía/100 × (0,5 + efectividad/200)   con Banco Central
presiones    = INFLATION_DEFICIT_FACTOR × déficit%           (gasto − recaudación, sobre la recaudación)
             + INFLATION_EMISSION_FACTOR × emisión%          (dinero emitido, sobre la recaudación)
             − INFLATION_RATE_FACTOR × (tasaInteres − 4,5)
             + sub-decisiones (columna "inflación" de la tabla: IVA, salario mínimo)
equilibrio   = max(0, INFLATION_TARGET + presiones × (1 + INFLATION_CRED_AMPLIFIER × (1 − credibilidad)))
inflación    = clamp(anterior + INFLATION_ADJUST × credibilidad × (equilibrio − anterior), 0, 100)
               + shocks de eventos (persisten: el mes siguiente parten de ahí)
```

- `INFLATION_TARGET` (3), `INFLATION_ADJUST` (0.15), `INFLATION_CRED_AMPLIFIER` (1).
- `INFLATION_DEFICIT_FACTOR` (0.3), `INFLATION_EMISSION_FACTOR` (1.5), `INFLATION_RATE_FACTOR` (0.5): puntos
  anuales de equilibrio por cada 1 % de déficit, por cada 1 % emitido y por cada punto de tasa.
- `MONETARY_CRED_MIN` (0.3), `MONETARY_CRED_MAX` (0.85). Sin Banco Central la inflación del 18 % baja a ~8 %
  en 24 meses; con uno autónomo (80) a ~4 % (prueba e2e), a costa de más desempleo y menos PIB por la tasa alta.
- **Banco Central** (organismo `CENTRAL_BANK`, creable desde Justicia con titular Presidente del Banco
  Central). Con autonomía ≥ `CB_AUTONOMY_THRESHOLD` (50) decide él, por encima del jugador:
  - tasa: hacia la regla de Taylor `CB_NEUTRAL_REAL_RATE` (1.5) + inflación + `TAYLOR_INFLATION_WEIGHT` (0.5)
    × (inflación − meta), acotada a [1, 20], moviéndose como mucho `CB_MAX_RATE_STEP` (1) por mes;
  - emisión: siempre 0 (no financia al gobierno). El jugador recibe un aviso si intentó cambiarlas.
- **Emisión monetaria** (sub-decisión `emisionMonetaria`, % de la recaudación por mes): ese monto entra al
  tesoro cada mes como ingreso no tributario. En la e2e, emitir 20 % seis meses lleva la inflación de
  2,5 % a ~15 %, y tarda más de un año en bajar.
- Las columnas "inflación" de la tabla de sub-decisiones son ahora presiones en puntos anuales (antes,
  en la escala mensual: se multiplicaron ×12). La tasa de interés dejó la tabla y actúa por
  `INFLATION_RATE_FACTOR`, para no contarla dos veces.
- **Crisis económica** (evento): se dispara con inflación > `EVENT_ECONOMIC_CRISIS_INFLATION` (15).
  Severidad = `EVENT_ECONOMIC_CRISIS_BASE_SEVERITY` (30) + (inflación − 15) ×
  `EVENT_ECONOMIC_CRISIS_SEVERITY_PER_POINT` (4), máx. 100. Efectos por punto de severidad: inflación
  `EVENT_ECONOMIC_CRISIS_INFLATION_SHOCK` (0.05), costo `EVENT_ECONOMIC_CRISIS_COST_PER_CAPITA` (0.5) por
  habitante, desempleo `EVENT_ECONOMIC_CRISIS_UNEMPLOYMENT` (0.05). Con los valores anteriores (shock
  +severidad, costo ×5) cada crisis empujaba más inflación y otra crisis.
- La pobreza (`POVERTY_INFLATION_FACTOR`, 0.3) y la aprobación leen la inflación anual: en una partida
  estable (≈3 %) la pobreza queda ~0,8 puntos más alta que con la escala mensual anterior.
- Partidas existentes: su inflación guardada (≈0,2) se lee como anual y converge a la meta.

## Riesgo país y crisis de deuda (Economía, Fase 3)

**Calificación crediticia** (`engine/rating.ts`, paso 13b del turno; `Game.creditScore`, `MonthSnapshot.creditScore`): un puntaje 0-100
que resume qué tan fiable es el país para los mercados, con la letra AAA … D.

```
objetivo = 100 − RATING_BASE_PENALTY − Σ penalizaciones − memoria de default + bono del Banco Central      (acotado a [0, 100])
penalización_i = peso_i × clamp((indicador − ok) / (máx − ok), 0, 1)
puntaje(t) = puntaje(t−1) + k × (objetivo − puntaje(t−1))     k = RATING_INERTIA_DOWN si baja, RATING_INERTIA_UP si sube
```

| Penalización | Peso máx. | Indicador (sin penalización → máximo) |
|---|---|---|
| deuda | `RATING_W_DEBT` (35) | deuda/PIB `RATING_DEBT_OK` (0.3) → `RATING_DEBT_MAX` (1.2) |
| déficit | `RATING_W_DEFICIT` (15) | déficit del mes en % de la recaudación 0 → `RATING_DEFICIT_MAX` (20) |
| inflación | `RATING_W_INFLATION` (25) | inflación anual `RATING_INFLATION_OK` (5) → `RATING_INFLATION_MAX` (25) |
| intereses | `RATING_W_BURDEN` (15) | intereses / recaudación 0 → `RATING_BURDEN_MAX` (0.3) |
| inestabilidad | `RATING_W_APPROVAL` (12) | aprobación `RATING_APPROVAL_OK` (40) → 0 |
| corrupción | `RATING_W_CORRUPTION` (20) | corrupción global `RATING_CORRUPTION_OK` (10) → `RATING_CORRUPTION_MAX` (60) |
| pobreza | `RATING_W_POVERTY` (30) | pobreza `RATING_POVERTY_OK` (15) → `RATING_POVERTY_MAX` (55) |

- `RATING_BASE_PENALTY` (8): riesgo estructural fijo de un mercado emergente.
- Default reciente: `RATING_W_DEFAULT` (30) que se olvida linealmente en `RATING_DEFAULT_MEMORY_MONTHS` (48). Banco Central: hasta
  `RATING_CENTRAL_BANK_BONUS` (6) según su credibilidad.
- `RATING_INERTIA_DOWN` (0.3) y `RATING_INERTIA_UP` (0.12): las agencias bajan rápido y suben despacio. Sin puntaje previo (primer turno, o
  una partida anterior a la Fase 3) arranca en el objetivo, sin transitorio.
- Letras por puntaje mínimo (`RATING_THRESHOLDS`): AAA 88, AA 80, A 70, BBB 60, BB 48, B 36, CCC 22, D debajo.
- Diferencial anual de la deuda por letra (`RATING_SPREADS`): AAA 0, AA 0,2 %, A 0,5 %, BBB 1 %, BB 2 %, B 3,5 %, CCC 6 %, D 9 %. Con los
  mercados cerrados tras un default la deuda que queda es la reestructurada y no paga diferencial.
- Calibración (e2e, 36 turnos sin intervención): `estable_democratico` A (≈76-80), `pobre_con_potencial` BBB (69 → 54 con la deuda que
  acumula), `crisis_economica` B → BB (46 → 54), `post_conflicto` BB → BBB (59 → 65).

**Eventos de mercado** (`events.ts`): con puntaje bajo `RATING_EVENT_CAPITAL_FLIGHT_SCORE` (48, BB o peor) puede ocurrir una *fuga de capitales*
(probabilidad `RATING_EVENT_CAPITAL_FLIGHT_PROB` 0.08/mes; severidad 30 + 2 por punto bajo el umbral): inflación `RATING_CAPITAL_FLIGHT_INFLATION`
(0.04) y costo `RATING_CAPITAL_FLIGHT_COST_PER_CAPITA` (0.08) por habitante por punto de severidad. Bajo `RATING_EVENT_ATTACK_SCORE` (36, B o peor), un
*ataque especulativo* (`RATING_EVENT_ATTACK_PROB` 0.06; severidad 30 + 2,5 por punto): inflación `RATING_ATTACK_INFLATION` (0.05), costo
`RATING_ATTACK_COST_PER_CAPITA` (0.05) y hasta `RATING_ATTACK_SCORE_HIT` (12) puntos de calificación. Son eventos negativos para la aprobación
(`EVENT_CLASS_IMPACT`: la clase media los siente más). Requieren los valores `CAPITAL_FLIGHT` y `SPECULATIVE_ATTACK` del enum `EventType`
(migración `20261101000000_credit_rating`).

**Crisis de deuda** (`engine/debt-crisis.ts`):

```
abre la crisis   si intereses/recaudación ≥ DEBT_CRISIS_INTEREST_BURDEN (0.2) o deuda/PIB ≥ DEBT_CRISIS_DEBT_GDP (1.5)
                 (y no hay enfriamiento ni mercados cerrados); aviso al jugador
AUSTERIDAD       presupuestos × (1 − AUSTERITY_BUDGET_CUT 0.2), aprobación −AUSTERITY_APPROVAL_HIT (8) × peso de clase,
                 calificación +AUSTERITY_SCORE_BONUS (10); crisis cerrada; enfriamiento DEBT_CRISIS_COOLDOWN_MONTHS (6)
DEFAULT          deuda × (1 − DEFAULT_HAIRCUT 0.4), calificación = DEFAULT_SCORE (8), mercados cerrados DEFAULT_MARKET_CLOSURE_MONTHS (18),
                 sanciones DEFAULT_SANCTIONS_MULTIPLIER (1.5), inflación +DEFAULT_INFLATION_SHOCK (6), aprobación −DEFAULT_APPROVAL_HIT (15)
                 × peso de clase (CRISIS_APPROVAL_CLASS_WEIGHT: 1.4 / 1.3 / 1.0 / 0.4 de pobreza extrema a élite)
sin respuesta    tras DEBT_CRISIS_GRACE_MONTHS (2) turnos sin elegir, default automático
mercados cerrados  no se emite deuda: el faltante de caja se imprime (inflación = INFLATION_EMISSION_FACTOR × déficit% × INFLATION_ADJUST × credibilidad)
```

- La respuesta es `TurnInput.debtCrisisResponse` ("AUSTERITY" | "DEFAULT"): se aplica en el paso 1, después de los ajustes de presupuesto del jugador;
  sin crisis abierta se ignora con un aviso.
- La austeridad estabiliza una carga de intereses cercana al umbral (con el umbral en 0.2, un recorte del 20 % deja el déficit en ~1 % de la
  recaudación); con una deuda mucho mayor solo da tiempo y la crisis vuelve a abrirse tras el enfriamiento (e2e: deuda 68 % del PIB, la
  austeridad frena la deuda y la calificación se estabiliza en BB-B). El default deja la carga de intereses en ~12 %: sin recortes posteriores el
  déficit monetizado empuja la inflación (≈ 20 → 45 % en dos años) y la crisis puede repetirse al reabrirse los mercados.
- Los efectos del default sobre aprobación e inflación persisten por la inercia de ambas; el desempleo no se modifica (podría usar un choque
  de evento, ver "Choques de eventos sobre los indicadores", pero no se usa).

## Política fiscal y deuda pública (Economía, Fase 1)

Antes la recaudación solo dependía de la población y de las leyes: el PIB, la corrupción y la
gestión de Economía no la movían, y un déficit que vaciaba el tesoro se borraba sin costo (los pisos
en 0 de importaciones y desastres). Ahora (`engine/fiscal.ts`, `economy.ts:calculateTaxRevenue`):

```
mezcla     = Σ peso_i × rendimiento(tasa_i / tasaInicial_i)          i = IVA, renta, sociedades
rendim.(x) = max(0, x × (1 − TAX_LAFFER × (x − 1)))                   curva de Laffer: 1 → 1, 0 → 0
tasa       = TAX_RATE_BASE × mezcla + modificadores de leyes
potencial  = poblaciónActiva × ingresoPerCápita × tasa
evasión    = clamp(base + factor × corrupciónGlobal/100 − agencia, mín, máx)
agencia    = máx × efectividad/100 × (0,5 + autonomía/200)            Agencia Tributaria no disuelta
base       = PIB × (1 − evasión)
recaudación = potencial × (base / base del primer mes)^TAX_BASE_ELASTICITY
```

- Pesos de la mezcla (`TAX_MIX_SHARES`): IVA 0,4, renta 0,35, sociedades 0,25. Con las tasas
  sembradas (16/25/25) la mezcla vale exactamente 1.
- `TAX_LAFFER` (0.35): cada punto de tasa rinde menos que el anterior (la base se erosiona). El
  máximo de un impuesto está en (1 + L)/(2L) ≈ 1,93 veces su tasa inicial; más allá recauda menos.
- `TAX_BASE_ELASTICITY` (1): la recaudación es proporcional a la base imponible. Un PIB 20% menor
  (p. ej. peor eficiencia de Economía) recauda 20% menos; más corrupción → más evasión → menos.
- Evasión: `TAX_EVASION_BASE` (0.1) + `TAX_EVASION_CORRUPTION_FACTOR` (0.4) × corrupción global,
  acotada a [`TAX_EVASION_MIN` (0.02), `TAX_EVASION_MAX` (0.6)]. Una Agencia Tributaria (organismo
  `TAX_AGENCY`, creable desde Justicia con un titular de rol Contralor) la reduce hasta
  `TAX_AGENCY_MAX_EVASION_REDUCTION` (0.15).
- **Referencia**: la "base del primer mes" (`Game.fiscalBaseReference`) se fija al cerrar el primer
  turno que se juega con esta versión. Hasta entonces el factor vale 1, así que el equilibrio inicial
  (Issue 8) no cambia y las partidas existentes arrancan neutras.
- Las tres tasas son sub-decisiones de Economía (tabla de arriba): además de la recaudación tienen
  efectos sociales (el IVA es regresivo, la renta reduce el Gini, sociedades frena el PIB).
- La ley `impuesto-progresivo` suma +0,15 a la tasa (`taxRateModifier`): se acumula con
  `impuestoRenta`; no se anulan entre sí.

**Deuda pública** (`settlePublicDebt`, PASO 13b del turno; `Game.publicDebt`):

```
tesoro < 0                    → se emite deuda por el faltante, tesoro = 0 (aviso al jugador)
tesoro > reserva (con deuda)  → el excedente amortiza deuda; reserva = gasto del mes × meses de reserva
tasa anual = DEBT_BASE_ANNUAL_RATE + traspaso × (tasaInteres − 4,5)/100
           + diferencial de la calificación crediticia (RATING_SPREADS, Fase 3)  (mín. DEBT_MIN_ANNUAL_RATE)
intereses/mes = deuda × tasa anual / 12                                       (gasto fijo del mes)
```

- `DEBT_BASE_ANNUAL_RATE` (0.04), `DEBT_POLICY_RATE_PASSTHROUGH` (0.5): subir la tasa de referencia
  encarece la deuda. `DEBT_MIN_ANNUAL_RATE` (0.01). `DEBT_CASH_RESERVE_MONTHS` (1). Antes el recargo era una
  prima por deuda/PIB sobre 60 %; ahora lo da la calificación (que ya incluye la deuda/PIB).
- Los intereses entran en el gasto comprometido (`calculateCommittedSpending`), así que la UI de
  presupuesto los descuenta del margen de los ministerios.
- Importaciones (`trade.ts`) y desastres (eventos) ya no tienen piso en 0: lo que supera la caja se
  financia con deuda. El costo único de promulgar leyes, que se cobra después del motor, también.
- La UI muestra la recaudación estimada, la evasión y la deuda en las decisiones de Economía, y el
  indicador "Deuda / PIB" en el panel.

---

## Contenido nuevo — Vista `/relaciones-exteriores` (sept 2026)

Primera pieza de UI dedicada de toda esta racha (F3.1 en adelante fue
motor puro). Cierra el pendiente anotado en el hito de Fase 4: "Country/
Treaty sin panel de decisiones propio".

- `src/app/(game)/relaciones-exteriores/page.tsx` — sigue la convención
  "brutalista" inline-style de las páginas de contenido (`poblacion`,
  `regimen`, `dashboard`: fuentes `FF`/`FFM` via variables CSS, paleta hex
  fija, bordes `2.5px solid #0A0A0A` + `boxShadow`), **no** la convención
  Tailwind de `sidebar.tsx` (esa es chrome de navegación, no contenido).
- Secciones: resumen diplomático (multiplicador de sanciones, factor de
  inversión extranjera, bono de PIB por tratados, conteo de activos) +
  una tarjeta por país (relación, poder militar/económico, tratados
  activos, botón "Proponer Alianza").
- `regimeType` no se persiste en `GameState` (es derivado) — se lee de
  `snapshots[snapshots.length-1].regimeType`, más confiable en una carga
  fresca de página que `lastTurnResult?.monthSnapshot` (null hasta que se
  avance un mes en la sesión). Mismo patrón que `reportes/page.tsx`.
- `geopolitics.ts` no tiene `"use server"` — sus funciones puras
  (`calculateSanctionsMultiplier`, `calculateForeignInvestmentFactor`,
  `calculateTreatyGDPBonus`, `isEligibleForAlliance`) se importan directo
  al client component para los valores derivados y el gateo del botón.
- Nueva acción en el store, `proposeTreaty(countryId)`
  (`game-store.ts`): acumula en `pendingInput.proposeTreaties` con dedup
  contra propuestas repetidas en el mismo turno; se procesa recién al
  avanzar el mes vía `processTreatyProposals` (ya existente desde el
  Treaty/ALLIANCE feature). No hizo falta ninguna server action nueva.
- Nuevo item de navegación en `sidebar.tsx` ("Relaciones Exteriores",
  icono `Globe`), entre Población y Medios.

Verificación: `npx vitest run` (819/819, sin tests nuevos — la página no
añade lógica pura, solo consume funciones ya testeadas), `tsc --noEmit`
(139, sin cambio de baseline), `eslint` limpio en los 3 archivos tocados,
`npm run build` compila y se detiene en el mismo error preexistente de
`fin/page.tsx:120` (`KNOWN_ISSUES.md` #5, no relacionado).

---

## Contenido nuevo — Justicia, 2da LRD nacional (sept 2026)

Primera "2da ronda" de profundización sobre uno de los 7 ministerios de
Fase 4 (elegida por Antonio entre 4 opciones: jugar una partida real,
`/infraestructura`, otros tipos de tratado, o profundizar un ministerio).

Se eligió Justicia porque, de los 7, era el único **sin una LRD nacional**
— Economía ya tenía `ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION` (F4.3) y Salud
`MEDICAL_RESEARCH`; los otros 5 solo tienen LRD regionales (toman
`regionId`). Nueva LRD `JUSTICE_JUDICIAL_REFORM`:

- Sin `regionId` (nacional, mismo patrón que
  `ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION`/`MEDICAL_RESEARCH`).
- Al completarse (`JUSTICE_JUDICIAL_REFORM_DURATION`=20 meses, costo
  `JUSTICE_JUDICIAL_REFORM_COST`=6M escalado por población), suma un bono
  ÚNICO y permanente de `JUSTICE_JUDICIAL_REFORM_INDEPENDENCE_BOOST`=8
  puntos a `regimeMetrics.judicialIndependence`.
- **Por qué es seguro mutar `judicialIndependence` directo:**
  `calculateRegimeMetrics` (`regime.ts`) parte de `{...metrics}` (el valor
  YA existente) y le suma deltas — no lo recalcula desde cero como sí hace
  con los catálogos de drift (`backlogRate`/`convictionRate` de
  `JusticeCaseloadState`). Mismo argumento que ya justificaba
  `applyRegionalJusticeAccessPressure` (F4.13).
- `buildJudicialReformInput(population?)` — helper sin parámetros de
  región, análogo a `buildIndustrialParkInput`.
- **Sin UI propia:** ninguna de las 7 LRD de Fase 4 tiene panel dedicado
  todavía (son engine-only) — consistente con el resto de esta sesión, que
  solo agregó UI para `/relaciones-exteriores`.

Verificación: `npx vitest run` (819→823, 4 tests nuevos, todos verdes),
`tsc --noEmit` (139, sin cambio), `eslint` limpio, `npm run build` se
detiene en el mismo error preexistente de siempre. Script exploratorio vía
`processTurn` real confirmó el flujo completo: `judicialIndependence` pasó
de 45 a 62.5 tras los 20 meses (incluye el bono +8 más drift ambiental
normal del resto del período, sin ser sobrescrito).

---

## Contenido nuevo — Otros tipos de tratado: COMMERCIAL y NON_AGGRESSION (sept 2026)

Cierra el pendiente documentado desde la sesión de `/relaciones-exteriores`:
"otros tipos de tratado (no agresión, comercial) quedan para una sesión
futura".

**Refactor primero (mismo espíritu que F1 con los ministerios):**
`TREATY_TYPE_PROFILES` en `geopolitics.ts` — registro tipado, mismo patrón
que `MINISTRY_RESOURCE_PROFILES`/`LRD_EFFECT_HANDLERS`. `isEligibleForTreaty`/
`updateTreaties`/`calculateTreatyGDPBonus` son agnósticos al tipo concreto;
`isEligibleForAlliance` queda como wrapper deprecado (`isEligibleForTreaty(
ALLIANCE_TYPE, ...)`) por compatibilidad con el código y tests ya existentes.

**COMMERCIAL** — elegible con `ALLY` o `NEUTRAL` (un tratado comercial no
exige alianza militar). Mismo mecanismo de bono al PIB que `ALLIANCE`
(proporcional a `economicPower`), pero con constantes propias
(`TREATY_COMMERCIAL_GDP_BONUS_PER_TREATY`=0.02, cap 0.08 — menores que
ALLIANCE porque es más fácil de conseguir). Se rompe automáticamente si la
relación cae a `HOSTILE`.

**NON_AGGRESSION** — elegible con `NEUTRAL` o `HOSTILE` (pensado para
des-escalar tensión, no para reforzar una relación ya buena — no tiene
sentido narrativo proponerlo con un `ALLY`). Sin bono al PIB. Su efecto es
mitigar `DIPLOMATIC_ISOLATION`: nueva función `calculateEffectiveHostileShare`
(wrapper de `calculateHostileShare`) excluye del cómputo a los países
`HOSTILE` que tienen un pacto activo — la relación real sigue derivando
normal en `updateCountries`, solo se suaviza el efecto sobre la crisis.
`breaksIfIneligible: false` — permanente una vez firmado, no se rompe
aunque la relación después mejore o empeore.

**Cambio de forma:** `TurnInput.proposeTreaties` pasó de `string[]`
(countryId, tipo implícito ALLIANCE) a `{countryId, type}[]` — actualizado
en `types.ts`, `turn.ts` (PASO 1i, con notificación/label por tipo),
`game-store.ts` (`proposeTreaty(countryId, type)`, dedup por par) y la
vista `/relaciones-exteriores` (hasta 3 botones de propuesta por país,
solo se muestran los tipos para los que el país es elegible).

**Cap independiente por tipo:** `calculateTreatyGDPBonus` suma el bono por
tipo y acota CADA tipo a su propio cap antes de sumar los totales —
aliarse con todos los vecinos no debe consumir el margen disponible para
tratados comerciales, y viceversa (verificado con un test que confirma que
sumar ambos supera el cap de cualquiera de los dos por separado).

Verificación: `npx vitest run` (823→838, 15 tests nuevos, todos verdes),
`tsc --noEmit` (139, sin cambio), `eslint` sin warnings nuevos (los 5 de
`turn.ts` son preexistentes, confirmado con `git stash`), `npm run build`
se detiene en el mismo error preexistente de siempre. Script exploratorio
vía `processTurn` real: firmó COMMERCIAL + NON_AGGRESSION en el mismo
turno, confirmó las notificaciones correctas, un bono de PIB no-cero, y
`hostileShare` efectivo cayendo de 0.20 a 0.00 tras el pacto (el crudo se
mantuvo en 0.20 — la relación real no cambió, solo el efecto sobre la
crisis).

---

## Contenido nuevo — Economía, 2da LRD regional (sept 2026)

Segunda "2da ronda" de profundización, esta vez sobre Economía. Era la
única de los 7 ministerios de Fase 4 con la asimetría **inversa** a la que
tenía Justicia antes de su 2da LRD: solo tenía una LRD **nacional** (el
parque industrial, F4.3) y ninguna **regional** — los otros 5 (Seguridad,
Educación, Defensa, Desarrollo Social, Agricultura) solo tienen regional;
Justicia y Salud ya tienen ambas. Nueva LRD
`ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION` (Zona Franca):

- Regional (toma `regionId`, mismo patrón que
  `COURTHOUSE_CONSTRUCTION`/`EDUCATION_UNIVERSITY_CONSTRUCTION`).
- Al completarse (`ECONOMY_FREE_TRADE_ZONE_DURATION`=16 meses, costo
  `ECONOMY_FREE_TRADE_ZONE_COST`=5.5M escalado por población), sube
  `infrastructureLevel` de la región elegida en
  `ECONOMY_FREE_TRADE_ZONE_INFRA_BOOST`=15 puntos — mismo campo
  directamente mutable que ya usan Educación/Agricultura (reutilización
  deliberada, no una LRD "menos original": el campo es genérico de
  `Region` desde F1.4).
- **Por qué este campo:** alimenta directamente
  `calculateRegionalDispersionPenalty` (Economía Capa A, F4.1) — subir la
  infraestructura de la región más rezagada reduce la desviación estándar
  ponderada por población entre regiones, y por tanto la penalización al
  PIB (o el bono, si la dispersión ya era baja).
- `buildFreeTradeZoneInput(regionId, regionName, population?)` — helper
  análogo a `buildCourthouseInput`/`buildUniversityInput`.

Con esto, **Economía y Justicia quedan como los únicos 2 ministerios de
Fase 4 con LRD regional Y nacional a la vez** (paridad con el patrón de
Salud, que fue el primero en tener ambas — hospital regional +
investigación médica nacional).

Sin UI propia — consistente con las otras 8 LRD de Fase 4 (todas
engine-only por ahora).

Verificación: `npx vitest run` (838→842, 4 tests nuevos, todos verdes),
`tsc --noEmit` (139, sin cambio), `eslint` limpio, `npm run build` se
detiene en el mismo error preexistente de siempre. Script exploratorio vía
`processTurn` real: eligió automáticamente la región con menor
`infrastructureLevel` del preset y confirmó la subida de 30 a 45 tras
completarse el LRD.

---

## Contenido nuevo — Seguridad, 2da LRD nacional (sept 2026)

Tercera "2da LRD" de esta racha (tras Justicia y Economía). Seguridad solo
tenía la academia de policía (regional) — nueva `SECURITY_PRISON_REFORM`,
nacional:

- Sin `regionId`, mismo patrón que las otras 3 LRD nacionales del juego
  (`ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION`, `MEDICAL_RESEARCH`,
  `JUSTICE_JUDICIAL_REFORM`).
- Al completarse (`SECURITY_PRISON_REFORM_DURATION`=18 meses, costo
  `SECURITY_PRISON_REFORM_COST`=5M escalado por población), inyecta
  `SECURITY_PRISON_REFORM_CAPACITY_BOOST`=30 directo al stock de
  `prison_capacity` — mismo mecanismo de inyección directa (crea el stock
  si no existe, suma si ya existe) que `ECONOMY_INDUSTRIAL_PARK_
  CONSTRUCTION` con `industrial_output`.
- `prison_capacity` ya se produce mes a mes
  (`calculatePrisonCapacityProduction`, F3.3) y lo consume Justicia desde
  F3.5 — el boost es adicional al flujo normal de producción/consumo, no
  lo reemplaza ni lo congela.
- **Por qué 30 puntos:** significativo frente a
  `PRISON_RIOT_CAPACITY_STOCK_THRESHOLD` (20) — puede sacar al país del
  umbral que dispara la crisis `PRISON_RIOT` de un solo golpe.
- `buildPrisonReformInput(population?)` — helper sin parámetros de región,
  análogo a `buildIndustrialParkInput`/`buildJudicialReformInput`.

Sin UI propia — consistente con las otras 9 LRD de Fase 4.

Verificación: `npx vitest run` (842→846, 4 tests nuevos, todos verdes),
`tsc --noEmit` (139, sin cambio), `eslint` limpio, `npm run build` se
detiene en el mismo error preexistente de siempre. Script exploratorio vía
`processTurn` real confirmó el stock subiendo tras el LRD, sujeto a la
dinámica normal de producción/consumo del recurso (no sobrescrito por
PASO 8).

**Balance restante de la racha de 2das LRD:** Justicia, Economía y
Seguridad ya tienen LRD regional + nacional. Educación, Defensa,
Desarrollo Social y Agricultura siguen con solo 1 (regional) cada uno.

---

## Contenido nuevo — Defensa, 2da LRD nacional (sept 2026)

Cuarta "2da LRD" de esta racha (tras Justicia, Economía y Seguridad).
Defensa solo tenía la base militar (regional) — nueva
`DEFENSE_CIVILIAN_CONTROL_REFORM`, nacional:

- Sin `regionId`, mismo patrón que las otras LRD nacionales del juego.
- Al completarse (`DEFENSE_CIVILIAN_CONTROL_REFORM_DURATION`=20 meses,
  costo `DEFENSE_CIVILIAN_CONTROL_REFORM_COST`=6M escalado por
  población), suma `DEFENSE_CIVILIAN_CONTROL_REFORM_SUBORDINATION_BOOST`=8
  puntos únicos y permanentes a `regimeMetrics.militarySubordination` —
  **el equivalente exacto de Defensa a `judicialIndependence` de
  Justicia**: ambos son campos de `regimeMetrics` (delta-acumulantes,
  seguros de mutar directo por el mismo argumento que
  `JUSTICE_JUDICIAL_REFORM`).
- **Por qué es un efecto real, no cosmético:** `militarySubordination` ya
  pesa en `COUP_MILITARY_SUBORDINATION_WEIGHT` (riesgo de golpe,
  `game-over.ts`) y en el umbral de la crisis `GENERAL_DEFECTION_
  SUBORDINATION_THRESHOLD` (`defense.ts`).
- Boost calibrado simétrico a `GENERAL_DEFECTION_SUBORDINATION_PENALTY`
  (-4) — mismo criterio de calibración que `JUSTICE_JUDICIAL_REFORM_
  INDEPENDENCE_BOOST` (+8) vs `IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_
  PENALTY` (-4).
- `buildCivilianControlReformInput(population?)` — helper análogo a
  `buildJudicialReformInput`.

**Decisión de diseño descartada, documentada:** se evaluó dar a Defensa
una LRD de inyección al stock `soldiers` (mismo mecanismo que
`industrial_output`/`prison_capacity`), pero su escala de producción/
demanda real (10.000-50.000+ por mes, verificado con un script
exploratorio) hace que un boost del mismo orden de magnitud que las otras
LRD de stock (decenas/miles) sea completamente negligible frente al flujo
mensual — se optó por el mecanismo de `regimeMetrics` en su lugar, igual
que Justicia.

Sin UI propia — consistente con las otras 10 LRD de Fase 4.

Verificación: `npx vitest run` (846→850, 4 tests nuevos, todos verdes),
`tsc --noEmit` (139, sin cambio), `eslint` limpio, `npm run build` se
detiene en el mismo error preexistente de siempre. Script exploratorio vía
`processTurn` real: `militarySubordination` pasó de 55 a 67.5 tras los 20
meses (incluye el bono +8 más drift ambiental normal del resto del
período).

**Balance final de la racha de 2das LRD:** Justicia, Economía, Seguridad
y Defensa ya tienen LRD regional + nacional. Educación, Desarrollo Social
y Agricultura siguen con solo 1 (regional) cada uno.

---

## Contenido nuevo — Vista `/infraestructura` (sept 2026)

Segunda pieza de UI dedicada de la sesión (tras `/relaciones-exteriores`),
misma convención brutalista inline-style. Cierra el pendiente de "vista
`/infraestructura` dedicada" mencionado desde F5.1/F5.3.

3 secciones:
1. **Catálogo nacional** — los 6 tipos de `Infrastructure` (Energía, Agua,
   Carreteras, Ferrocarril, Internet, Vivienda) con `coveragePercent`/
   `condition`, más `calculateWeightedInfrastructureQuality` y el bono al
   PIB que aporta (`INFRASTRUCTURE_GDP_BONUS_FACTOR`).
2. **"División regional · efecto por ministerio"** — la razón de ser de
   la vista: los 7 efectos Capa A de Fase 4 (uno por ministerio) que hoy
   solo se reflejan de forma agregada e invisible dentro de PIB/crimen/
   educación/riesgo de golpe/pobreza/seguridad alimentaria/independencia
   judicial. Se muestran con signo y magnitud real, consumiendo
   directamente las funciones puras ya existentes y testeadas
   (`calculateRegionalDispersionPenalty`, `calculateRegionalAccessCrime
   Penalty`, `calculateRegionalEducationInfrastructureBonus`,
   `calculateRegionalDefenseCoupRiskModifier`,
   `calculateRegionalPovertyDispersionPenalty`,
   `calculateRegionalFoodSecurityBonus`,
   `calculateRegionalJusticeAccessPressure`) — sin agregar lógica nueva.
3. **Tarjeta por región** — los 3 campos genéricos de `Region`
   (`infrastructureLevel`/`accessModifier`/`povertyModifier`) más 2
   lecturas derivadas de solo lectura (`calculateRegionalPovertyBreakdown`,
   `calculateRegionalGDPBreakdown`).

**Hallazgo durante la construcción, corregido antes de cerrar:** un script
exploratorio contra los 4 presets reales reveló que `Region.type` tiene
**4** valores (`CAPITAL`, `URBAN`, `COASTAL`, `RURAL`), no solo
`URBAN`/`RURAL` como asumía el primer borrador de `REGION_TYPE_CFG` (el
único consumidor previo del campo, `calculateRegionalFoodSecurityBonus`
de Agricultura, solo necesitaba distinguir `RURAL` del resto, así que
nunca hizo falta enumerar los 4). Corregido antes del commit.

Sin lógica pura nueva — la vista es puramente de lectura/composición de
funciones ya existentes, así que no hicieron falta tests nuevos.

Verificación: `npx vitest run` (850/850 sin cambios), `tsc --noEmit`
(139, sin cambio), `eslint` limpio, `npm run build` se detiene en el
mismo error preexistente de siempre. Script exploratorio corriendo las
mismas funciones que consume la página contra los 4 presets reales
confirmó los datos (incluyendo el hallazgo de los 4 tipos de región).

---

## Auditoría de documentación del proyecto (sept 2026)

A pedido de Antonio: "haz un análisis de todo el proyecto y verifica si
está documentado, tanto en el repo como en Monnote". Primer paso, antes de
tocar nada más: `AGENTS.md` actualizado (versión real del stack, pointers
a `BALANCE.md`/`PHASE2.md`/`KNOWN_ISSUES.md`/Monnote, nota sobre
`@ts-nocheck` en la capa de persistencia) — ver el propio `AGENTS.md`.

**Hallazgo principal — el baseline de `tsc --noEmit` nunca se había
desglosado por causa raíz.** Cada fase de esta racha (desde F0.1) verificó
que el conteo de errores no subiera (139 desde hace muchas sesiones), pero
nadie investigó QUÉ eran hasta ahora. Desglose por archivo reveló ~5 causas
raíz distintas, documentadas en detalle en `KNOWN_ISSUES.md` #6-#10:

- **Resuelto (#6):** `GameOverResult` le faltaban 8 campos (`description`,
  `regimeType`, `approval`, `corruption`, `treasury`, `gdp`, `votePercent`,
  `perClassVotes`) que `game-over.ts` siempre produce — la interfaz solo
  declaraba los 2 campos del camino de fallback (`turn.ts`, partida ya
  `FINISHED`). Esto además destapó un bug latente real en `fin/page.tsx`
  (`gameOver.approval.toFixed(1)` habría explotado con `undefined` en ese
  camino de fallback) — corregido con fallbacks defensivos.
- **Resuelto (#6):** `TurnInput` no declaraba `investigations`/
  `voteBuyingPartyIds`, usados por `turn.ts`/`justicia/page.tsx`/
  `lib/ai/prompts/advisor.ts`.
- **Resuelto (#6):** `types.ts` no compilaba consigo mismo —
  `DiseaseStateInput`/`DiseasePrevalenceStateInput` se usaban en la propia
  declaración de `GameState` y en 2 archivos más, sin existir nunca.
  Reconstruidas contra el mapeo real de Prisma. También `GameOverConfig`
  (solo usado en `game-over.ts`).
- **Resuelto (#6):** `MinistryState`/`OfficialState` ganaron campos en
  sesiones previas (`producedResources`/`consumedResources`/
  `healthBudgetSplit`; `specialty` de F4.2) que `advisor.ts`/`ai.ts`/
  `candidates.ts` nunca propagaron a sus propios mappers.
- **Catalogado, no resuelto (#7):** `advisor.ts`/`ai.ts` construyen un
  `GameState` incompleto (faltan ~22 campos agregados en Fase 3-5) —
  requiere una decisión de diseño (completar el literal vs. un tipo
  `AdvisorContext` dedicado), se deja para sesión aparte.
- **Catalogado, no resuelto (#8):** ~95 errores en fixtures de ~24
  archivos de test, misma causa raíz que #6 pero en helpers de test nunca
  actualizados. No afecta la ejecución real de los tests (`vitest`
  transpila sin type-check completo).
- **Documentado, no era un bug (#9):** 5 archivos de la capa de
  persistencia usan `@ts-nocheck` a propósito (Prisma 7 JSON/enums vs.
  tipos planos del motor) — decisión de diseño ya auto-documentada inline,
  pero invisible a nivel de documentación del proyecto hasta ahora.
- **Catalogado, no resuelto (#10):** `npx eslint .` (repo completo, nunca
  antes corrido — la rutina de cada fase solo compara archivos tocados
  contra un baseline de `git stash`) reveló 19 errores reales de
  `react-hooks/static-components` (componentes definidos dentro del
  render, en `reportes/page.tsx`/`media-card.tsx`) más 71 `no-explicit-any`
  preexistentes, ninguno de esta sesión.

**Resultado:** `tsc --noEmit` bajó de **139 a 101** — este es el nuevo
baseline a rastrear en fases futuras, no 139. `npm run build` ya no falla
en `fin/page.tsx` (resuelto), ahora se detiene en `advisor.ts:173`
(catalogado en #7, con causa raíz identificada, no arreglo mecánico).

**Hallazgo en Monnote:** 8 fases (F3.3, F3.4, F3.5, F3.5-bis, F3.6, F3.7,
F5.1, F5.2, F5.3 — 9 tarjetas) tenían un duplicado: una tarjeta "stub"
corta (150-290 caracteres, creada al planificar la fase) y una tarjeta
detallada (2300-3650 caracteres, creada al cerrarla), ambas en
"Completado". Las 9 tarjetas stub se archivaron (reversible, no
eliminación permanente) — se conservan las 8 detalladas + `KNOWN_ISSUES.md`
#1 (que ya cubre el contenido de F3.5-bis con más detalle que su propia
tarjeta). El resto del board (61→52 tarjetas activas en Completado, 2 en
Por hacer, 0 en En progreso) refleja con precisión el trabajo real.

Verificación: `npx vitest run` (850/850 sin cambios en todo el proceso),
`eslint` en cada archivo tocado sin advertencias nuevas (confirmado con
`git stash`), `npm run build` avanza más lejos que antes (nuevo punto de
falla real, no el mismo de siempre).

---

## Continuación de la auditoría — `npm run build` compila limpio (sept 2026)

A pedido de Antonio ("sigue con known_issues"): se resolvió KNOWN_ISSUES.md
#7 (`advisor.ts`/`ai.ts` con `GameState` incompleto), eligiendo la opción
"correcta" que la auditoría había dejado planteada en vez de la mecánica.

**`AiGameContext` (`src/lib/ai/types.ts`):** se auditó exactamente qué
campos leen `buildAdvisorPrompt`/`buildEventPrompt` (los únicos 2
consumidores reales) — 23 campos, ninguno de los ~22 que le faltaban al
literal. `Pick<GameState, esos 23>` reemplaza la declaración incorrecta de
`Promise<GameState | null>` en `loadGameStateWithSnapshot`/
`loadGameStateForPrompt`. Efecto colateral: destapó que `advisor.ts`
consultaba y mapeaba `senators` de Prisma sin usarlos nunca — eliminado
(una query menos por llamada al asesor). También reemplazó 2 tipos muertos
(`EventContext`/`CoverageContext`, declarados desde antes pero ninguna
función real los usaba).

**De paso, mismo viaje de "Prisma JSON vs interfaz tipada":** se
resolvieron los 2 casts de `seed-integrity.ts` que la auditoría había
dejado sin investigar por bajo impacto (`classAffinity` necesitaba
`Prisma.InputJsonValue`; `category` de `TradeGood` necesitaba el enum
`TradeGoodCategory` de Prisma, no el `string` de `TradeGoodSeed` —
mismo cast que ya usan `game.ts`/`turn.ts` en la dirección inversa) y el
cast de `RegimeMetricsState` en `advisor.ts` (`as unknown as
AiGameContext["regimeMetrics"]`).

**Resultado — hito de la sesión:** con estos 3 archivos resueltos, la
cadena de fallos de `npm run build` (que venía de `fin/page.tsx` →
`advisor.ts` → `ai.ts` → `seed-integrity.ts`) se agotó — **`npm run build`
compila limpio, exit code 0, confirmado dos veces**. Es la primera vez
documentada que esto pasa en todo el proyecto (KNOWN_ISSUES.md #5 llevaba
"varias sesiones" roto). `tsc --noEmit` bajó de 101 a **95**, y los 95
restantes están el 100% en archivos de test (`KNOWN_ISSUES.md` #8) — cero
en `src/`. Nuevo baseline a rastrear: **95**.

Verificación: `npx vitest run` (850/850 sin cambios), `eslint` limpio en
los 6 archivos tocados (ni una sola advertencia, ni siquiera preexistente),
`npm run build` exit code 0 verificado dos veces seguidas.

---

## Cierre de la auditoría — `tsc --noEmit` en 0 errores (sept 2026)

A pedido de Antonio ("continua con lo que queda de la auditoria"): se
resolvieron los 2 ítems que quedaban abiertos, `react-hooks/static-
components` (#10) y las fixtures de test desactualizadas (#8).

**#10 — 19 componentes definidos dentro del render:**
`reportes/page.tsx`'s `ChartCard` (no cerraba sobre nada del componente)
se movió tal cual a nivel de módulo. `media-card.tsx`'s `Btn` sí cerraba
sobre `medium`/`currentAction`/`setMediaAction` del padre — se movió
recibiendo `active`/`onClick` ya resueltos como props, con un helper
`actionButton(...)` (función normal, no componente) en los 5 call-sites.
`eslint .` bajó de 95 a 76 problemas.

**#8 — fixtures de test, la limpieza más grande de la sesión:** resultó
tener 2 causas raíz, no 1: el patrón ya conocido de `MinistryState`/
`OfficialState` (F4.2), y algo más grande no anticipado al catalogar el
ítem — `GameState` mismo había crecido mucho más de lo que el catálogo
original asumía (`programs`, `resourceStocks`, `regions`, `diseases`,
`countries`, `treaties`, `populationSegments` y ~15 más, todo agregado en
Fase 3-5), y varios fixtures antiguos nunca los incorporaron. Se procesó
archivo por archivo (~24), verificando `tsc --noEmit` después de cada uno.

**Error real cometido y corregido en el camino, documentado por
transparencia (ver KNOWN_ISSUES.md #8 para el detalle técnico):** un
primer intento de automatizar la detección de "qué campos ya están
presentes" tenía un bug de escaping (`\b` dentro de un string de JS es
backspace, no límite de palabra) que hacía que la detección nunca
funcionara — el script insertó los 20 campos de crecimiento en TODOS los
archivos sin chequear duplicados. En 5 archivos con datos reales
(`health-3a-integration.test.ts` y 4 más) esto creó claves duplicadas
dentro del mismo literal, tapando silenciosamente los datos reales con
arrays vacíos — detectado de inmediato al correr `npx vitest run` (8 tests
rotos, nunca comiteado), revertido con `git checkout` en esos 5 archivos y
rehecho con una versión corregida (`indexOf` en vez de regex).

**Resultado: `tsc --noEmit` da 0 errores en todo el proyecto.** Bajó de
139 (baseline original de toda la racha desde F0.1) a 0. Junto con
`npm run build` (limpio) y `npx eslint .` (76 problemas, todos catalogados
como intencionales en #9 o pendientes de decisión de diseño en #7-related),
es el mejor estado de salud de tipos que ha tenido el proyecto.

Verificación: `npx vitest run` 850/850 en verde en cada paso intermedio
(nunca se avanzó con tests rotos), `npm run build` exit code 0, `eslint`
sin cambios nuevos (76, mismos de siempre).

---

## Educación/Desarrollo Social/Agricultura — 2da LRD nacional (sept 2026)

Cierra la racha de "2das LRD" en los 7 ministerios de Fase 4. Justicia,
Economía, Seguridad y Defensa ya tenían regional+nacional (usando
`regimeMetrics` o inyección a `resourceStocks`). Los 3 restantes no
califican para ninguno de esos 2 patrones:

- **Sin resourceStock propio a escala manejable:** Educación produce
  `teachers`/`engineers`, pero su demanda real (verificado con script
  exploratorio al descartar el mismo patrón para Defensa/`soldiers`) es de
  cientos de miles por mes — un boost del orden de las otras LRD de stock
  (miles) sería negligible. Desarrollo Social/Agricultura no producen
  ningún recurso propio.
- **Sin campo de `regimeMetrics` propio:** a diferencia de
  `judicialIndependence` (Justicia) y `militarySubordination` (Defensa),
  ninguno de los 7 campos de régimen mapea temáticamente a Educación,
  Desarrollo Social o Agricultura.

**Tercer patrón de LRD nacional:** el mismo campo que ya usa la LRD
regional del ministerio, aplicado a TODAS las regiones (o todas las
RURAL, para Agricultura) a la vez, con un boost/reducción MENOR por
región que la versión regional — "programa amplio y caro" (afecta a todo
el país, cuesta 2-3× más, dura más meses) vs. "proyecto puntual y barato"
(una sola región, más barato, más rápido). Misma lógica de seguridad que
las LRD regionales: `infrastructureLevel`/`povertyModifier` son campos
directamente mutables de `Region`, no catálogos con drift.

- `EDUCATION_NATIONAL_LITERACY_PROGRAM`: +8 `infrastructureLevel` en
  TODAS las regiones (vs +15 de `EDUCATION_UNIVERSITY_CONSTRUCTION` en
  una sola). 30 meses, 12M escalado (vs 24 meses/6M regional).
- `SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM`: -0.1 `povertyModifier` en
  TODAS las regiones (vs -0.2 de `SOCIAL_COMMUNITY_CENTER_CONSTRUCTION`
  en una sola). 20 meses, 8M escalado (vs 12 meses/3.5M regional).
- `AGRICULTURE_NATIONAL_MODERNIZATION_PLAN`: +8 `infrastructureLevel` en
  TODAS las regiones **RURAL únicamente** (mismo filtro por `type` que
  `calculateRegionalFoodSecurityBonus`, Agricultura Capa A) — vs +15 de
  `AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION` en una sola. 26 meses, 9M
  escalado (vs 18 meses/4M regional).

**Con esto, los 7 ministerios de Fase 3 tienen 2 LRD cada uno (regional +
nacional)** — la racha completa de 2das LRD queda cerrada.

Verificación: `npx vitest run` (850→863, 13 tests nuevos, todos verdes),
`tsc --noEmit` en 0 (se mantiene el nuevo baseline post-auditoría),
`eslint` limpio, `npm run build` compila limpio (se mantiene el nuevo
estándar). Script exploratorio vía `processTurn` real confirmó los 3:
Educación subió infraestructura en las 4 regiones del preset (+8 c/u),
Desarrollo Social redujo `povertyModifier` en las 4 (-0.1 c/u), Agricultura
solo afectó la única región RURAL del preset (+8), dejando
CAPITAL/URBAN/COASTAL intactas.

---

## Medio Ambiente — crisis NATURAL_DISASTER (cierra un tercio de PHASE2.md #8, sept 2026)

Environment era el único de los 9 ministerios sembrados sin ningún
`CrisisDetector` propio (los otros 8 ya tienen al menos uno desde F3.x/F5.x).
Cierra el pendiente "desastres naturales intensificados" de `PHASE2.md` #8
(quedan 2 de 3 pendientes de ese ítem: conexión a salud, deliberadamente
fuera de alcance, y emisiones como concepto propio).

`detectNaturalDisaster` — calidad ambiental
(`calculateEnvironmentalQuality`) por debajo de
`NATURAL_DISASTER_QUALITY_THRESHOLD` intensifica el riesgo de un desastre
que golpea `infrastructureLevel` de una región RURAL elegida al azar
(permanente, mismo criterio que `BLACKOUT_CRISIS`/`BANK_RUN` — no decae
solo, se repara con una LRD).

**Hallazgo de calibración durante la implementación:** el primer umbral de calidad
ambiental (35) era **inalcanzable** —
`calculateEnvironmentalQuality` tiene la forma `BASE(40) + factor×impacto
+ factor×regulación`, y como `ministryImpact`/`regulación` nunca son
negativos, la calidad **nunca baja de 40** bajo ningún parámetro válido.
Un umbral de 35 nunca se habría disparado en una partida real — se detectó
al escribir los tests (la prueba probabilística fallaba consistentemente
con distintas semillas) y se corrigió a 50 antes de comitear, con el
razonamiento documentado inline en `balance.ts` para que no se repita el
mismo error al calibrar un umbral similar en el futuro.

Se recupera con `AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION` (LRD regional)
o `AGRICULTURE_NATIONAL_MODERNIZATION_PLAN` (LRD nacional) — cierra un loop
temático con el trabajo de LRD de Fase 4: mala gestión ambiental daña
infraestructura rural, que el jugador repara invirtiendo en agricultura.

Verificación: `npx vitest run` (863→868, 5 tests nuevos, todos verdes tras
la recalibración), `tsc --noEmit` en 0 (se mantiene), `eslint` limpio,
`npm run build` compila limpio (se mantiene). Script exploratorio vía
`processTurn` real: calidad forzada a 41.5 (bajo el umbral de 50), disparo
en el primer intento, región rural correcta perdió exactamente 15 puntos
de infraestructura.

---

## Medio Ambiente — emisiones como concepto propio (cierra otro tercio de PHASE2.md #8, sept 2026)

Antes, "calidad ambiental" era un solo indicador agregado (regulación +
eficiencia ministerial), sin relación con cuánto contamina realmente el
país. `calculateEmissionsLevel` desglosa un concepto propio: la actividad
del sector INDUSTRIAL (Economía, `EconomicSectorState`) y AGROINDUSTRY
(Agricultura, `AgricultureSectorState`) generan emisiones — leyendo
campos que esos ministerios ya calculan, mismo criterio de "no duplicar
cálculo" del resto del proyecto. La regulación ambiental **mitiga** las
emisiones por unidad de actividad (producción más limpia), no las elimina
ni reduce la producción en sí — una economía muy industrializada con
regulación estricta sigue emitiendo, solo que menos por unidad.

**Nuevo final de la cadena de calidad ambiental** (mismo patrón de
wrapper-chain que el resto del proyecto — GDP, crimen, educación, etc.):
`calculateEnvironmentalQuality` (legacy, sin cambios) →
`calculateEnvironmentalQualityWithEmissions` (resta una penalidad
proporcional a `calculateEmissionsLevel`). Los 2 call sites internos
(`calculateFoodSecurityWithEnvironment`, `detectNaturalDisaster`) se
reescribieron para usar el nuevo final — la contaminación real ahora
también intensifica el riesgo de desastre natural, no solo la gestión
ministerial.

Fórmula: `emisiones = (industrial.productivity × industrial.outputShare/100
× EMISSIONS_INDUSTRIAL_FACTOR + agroindustry.yield ×
agroindustry.landShare/100 × EMISSIONS_AGROINDUSTRY_FACTOR) × (1 -
regulación/100 × EMISSIONS_REGULATION_MITIGATION)`, acotado a [0,100].
`calidad_con_emisiones = calidad_legacy - (emisiones/100 ×
EMISSIONS_QUALITY_PENALTY_FACTOR)`.

Verificado con los 4 presets reales: calidad legacy ~53, calidad con
emisiones ~50.6-50.9 (penalidad de 2-2.4 puntos con la actividad
industrial/agroindustrial de siembra por defecto) — un desglose con
efecto real pero no dominante, consistente con el resto del ministerio
("integración ligera", no núcleo común completo).

Con esto, quedan 2 de 3 pendientes de `PHASE2.md` #8 resueltos — solo
falta la conexión a salud, deliberadamente fuera de alcance por lo
sensible del sistema de enfermedades.

Verificación: `npx vitest run` (868→876, 8 tests nuevos, todos verdes),
`tsc --noEmit` en 0 (se mantiene), `eslint` limpio, `npm run build`
compila limpio (se mantiene). Script exploratorio contra los 4 presets
reales confirmó los números.

---

## Fase 6 — F6.1: guía del primer año (sept 2026)

Alcance mínimo, el mismo que el plan de Fase 6 sugería como "alternativa
barata" en vez de un sistema de tooltips/overlay nuevo (caro, requiere
instrumentar cada pantalla): una guía autocontenida en el Dashboard —la
primera pantalla que ve cualquier jugador— visible mientras
`currentYear === 1` (todas las partidas arrancan en año 1, `seed-game.ts`),
con punteros a 4 pantallas clave (Ministerios, Congreso, Relaciones
Exteriores, Infraestructura) y mención al Asesor de IA si está disponible.

Nuevo componente `FirstYearGuide`
(`src/components/game/first-year-guide.tsx`). El descarte se persiste en
`localStorage` por `gameId` — conveniencia por navegador, no estado de
juego (si el jugador entra desde otro dispositivo la vuelve a ver, sin
consecuencia real).

**Corrección durante la implementación:** el primer intento leía
`localStorage` con `useEffect` + `setState`, un antipatrón real que
`eslint` marcó como error (`react-hooks/set-state-in-effect` — llamar
`setState` sincrónicamente dentro de un efecto). Reescrito con
`useSyncExternalStore`, la API que React recomienda específicamente para
sincronizar con una fuente externa (como `localStorage`) sin caer en ese
antipatrón ni en un mismatch de hidratación (`getServerSnapshot` devuelve
"oculto" siempre, para que el primer render en servidor nunca muestre la
guía — se revela recién en cliente si corresponde).

**Hallazgo real y corregido de paso, no parte de F6.1 pero descubierto al
implementarlo:** al leer `game-shell.tsx` para enganchar la guía, se
notó que su navegación real (`NAV_ITEMS`, array inline) no coincidía con
`src/components/game/sidebar.tsx` (donde se habían agregado los links de
`/relaciones-exteriores` e `/infraestructura` en sesiones anteriores).
`sidebar.tsx` resultó ser código muerto — el layout real usa `GameShell`
exclusivamente, sin importar `sidebar.tsx` en ningún lado, desde la sesión
de "Rediseño GOV.OS Arkon" (mucho antes de este trabajo). Los 2 links
nunca aparecieron en la navegación real de la app. Corregido en un commit
separado (`fix`, no parte de F6.1): agregados ambos a `NAV_ITEMS`, borrado
`sidebar.tsx`. Documentado en `KNOWN_ISSUES.md` #11.

Verificación: `npx vitest run` 876/876 sin cambios (feature de UI pura, no
agrega lógica de motor), `tsc --noEmit` en 0 (se mantiene), `eslint`
limpio (tras corregir el antipatrón), `npm run build` compila limpio (se
mantiene). Sin base de datos ni navegador en este entorno, la
verificación se limitó a tipos/lint/build — no se pudo confirmar
visualmente el render en un navegador real.

## Fase 6 — F6.2: avance automático de mes configurable (SPEC §2)

`SPEC.md` §2 pide poder avanzar meses sin click manual, a una velocidad
elegible. Implementado en `GameShell` (`src/components/game/game-shell.tsx`)
más un campo nuevo en el store (`src/lib/store/game-store.ts`).

**Riesgo explícito antes de tocar esto:** `ISSUES.md` documenta 2
postmortems sobre condiciones de carrera al avanzar turno (doble avance
concurrente rompiendo idempotencia). Cualquier mecanismo de avance
*automático* multiplica la superficie de esa carrera — un usuario real
jugaría a velocidad alta durante minutos, no un solo click aislado. El
diseño de abajo está pensado específicamente para no reabrir esa carrera.

**Diseño elegido — un único `setTimeout` "vivo" por vez, nunca un
`setInterval`:**
- `autoAdvanceSpeed: "off" | "slow" | "normal" | "fast"` vive en el store
  (`game-store.ts`) como preferencia pura — sobrevive a cambios de
  pantalla, no vive el temporizador en sí.
- El temporizador vive en un solo `useEffect` en `GameShell`, con
  dependencias `[autoAdvanceSpeed, gameState, gameOver, isLoading,
  hasPendingDecisions, advanceMonth]`. Se agenda un `setTimeout` que llama
  a `advanceMonth()` solo si `autoAdvanceSpeed !== "off"` y no hay ninguna
  condición bloqueante (`gameOver`, `hasPendingDecisions`, `isLoading`).
- La pieza que evita el doble avance: `isLoading` es parte de las
  dependencias Y de la condición de guarda. Mientras `advanceMonth()` está
  en vuelo, `isLoading` es `true` (lo pone el propio store,
  `game-store.ts:82`), así que el efecto no agenda un nuevo timer. Cuando
  la llamada resuelve (`finally { set({ isLoading: false }) }`), el efecto
  se re-ejecuta —por el cambio de dependencia— y recién ahí agenda el
  siguiente tick. Esto hace imposible que 2 llamados a `advanceMonth()`
  estén en vuelo al mismo tiempo por la vía automática, sin necesitar un
  `useRef` adicional: el guard ya existente (`isLoading`, que también
  deshabilita el botón manual "AVANZAR") es la única fuente de verdad.
- El cleanup del efecto (`clearTimeout`) cubre el caso de que cualquier
  dependencia cambie antes del disparo (usuario cambia de velocidad,
  aparece una decisión pendiente, termina la partida) — nunca queda un
  timer huérfano corriendo contra un estado viejo.
- Duración por velocidad, en `AUTO_ADVANCE_DELAY_MS`
  (`game-shell.tsx`, constante de módulo, no en `balance.ts` — es un
  detalle de UI/UX, no de balance de juego): `slow` 8000ms, `normal`
  4000ms, `fast` 2000ms.

**UI:** 4 botones segmentados (`OFF`/`▶`/`▶▶`/`▶▶▶`) junto al botón
"AVANZAR" existente, estilo brutalista consistente con el resto de
`game-shell.tsx`. Se deshabilitan sin partida activa o con partida
terminada, igual que el resto de los controles de turno.

Verificación: `npx vitest run` 876/876 sin cambios (la lógica es un efecto
de React, no una función pura nueva — no hay nada que testear
unitariamente sin extraer un helper, y no se justificó extraer uno solo
para envolver un `Record` de 3 entradas), `tsc --noEmit` en 0, `eslint`
sin regresión (mismo warning preexistente de `corruption` no usado,
confirmado idéntico contra el baseline con `git stash`), `npm run build`
compila limpio. Sin base de datos ni navegador en este entorno, no se
pudo jugar una partida real a velocidad alta para confirmar
empíricamente la ausencia de doble avance — queda pendiente para cuando
el usuario lo pruebe en una partida real (ver `KNOWN_ISSUES.md`).

## Ministerio de Trabajo — núcleo común (profundización de F5.3, sept 2026)

Primer ministerio de los 5 con integración ligera desde F5.3
(FOREIGN_AFFAIRS/ENVIRONMENT/LABOR/CULTURE/SCIENCE_TECH) en recibir el
núcleo común completo (contrato de "Cómo profundizar un ministerio",
sentado en Fase 1) — elegido por Antonio entre esos 5, vía
AskUserQuestion, por su mayor impacto sistémico: el desempleo alimenta la
cadena pobreza→crimen→aprobación directamente, mismo tipo de razón que
priorizó a Economía en Fase 3.

**La integración ligera original se mantiene sin cambios** —
`calculateUnemploymentWithLabor` (el wrapper sobre `calculateUnemployment`
legacy) sigue calculando la base; el catálogo nuevo es una capa ADICIONAL,
mismo patrón de cadena que el resto del proyecto.

**Las 4 piezas** (`src/lib/engine/labor.ts`):

1. **Catálogo — `LaborSegmentState`** (FORMAL/INFORMAL — excepción de 2
   categorías, mismo criterio que `AgricultureSectorState` F3.6: el
   ministerio solo tiene 2 sub-decisiones reales, `regulacionLaboral`/
   `inversionCapacitacion`, no 3). Campos: `share` (% de la fuerza laboral,
   FORMAL+INFORMAL=100 siempre — INFORMAL se deriva como complemento
   exacto de FORMAL, nunca se driftea por separado), `protectionCoverage`,
   `productivity`.

   **Tensión real, no una sola palanca:**
   ```
   targetFormalShare = LABOR_FORMAL_SHARE_BASE(60)
     + LABOR_FORMALIZATION_TRAINING_FACTOR(0.3) × training × ministryImpact × trainingFactor
     − LABOR_INFORMALITY_RIGIDITY_PENALTY(20) × rigidity
     clamp [15, 90]
   ```
   Regulación protectora (`rigidity`) mejora `protectionCoverage`/
   `productivity` del segmento FORMAL, pero empuja actividad hacia el
   INFORMAL (rigidez → informalidad — la MISMA relación cualitativa que ya
   usaba el wrapper legacy, ahora con un segundo efecto real, no solo el
   desempleo agregado). Capacitación contrarresta formalizando
   trabajadores, atenuada por `calculateLaborTrainingFactor` — escasez de
   instructores (recurso `teachers`, ver punto 3) reduce su efectividad,
   mismo patrón que `calculateTeacherFactor` en `education.ts`.

   `ministryImpact` (típicamente 10-80, `getMinistryImpact` no divide por
   100 — se usa directo, igual que `EDUCATION_EDU_FACTOR` en
   `indicators.ts`) se multiplica por factores pequeños (0.05-0.3), no por
   fracciones [0,1] — error de calibración real, encontrado y corregido
   DURANTE la implementación (ver "Errores" abajo).

   `share`/`protectionCoverage`/`productivity` usan DRIFT desde el día 1
   (`LABOR_CATALOG_DRIFT_RATE`), regla de oro desde el bugfix `54c7fa4`.

2. **Desempleo con el catálogo** — `calculateUnemploymentWithLaborSegments`,
   nuevo final de la cadena (`calculateUnemployment` legacy →
   `calculateUnemploymentWithLabor` → aquí). El segmento INFORMAL absorbe
   buscadores de empleo que de otro modo estarían desempleados — baja el
   desempleo MEDIDO sin "resolverlo" de verdad (esos empleos no pagan
   impuestos ni tienen protección, ver `protectionCoverage`). Acepta un
   `segments` opcional (mismo patrón que
   `calculateEducationLevelWithRegions`, `infrastructure.ts`): `turn.ts` lo
   omite (ya mutó `state.laborSegments` antes de llamar), `snapshot.ts`
   (solo lectura, no muta `state`) pasa el catálogo recién calculado sin
   persistirlo.

3. **Recurso cross-ministry** — LABOR **consume** `teachers` (producido por
   Educación desde F3.1, ya con 1 consumidor — Desarrollo Social, F3.7 —
   este es el SEGUNDO) como instructores de capacitación vocacional:
   `calculateVocationalTrainerDemand` compite por la MISMA planta docente
   que primaria/secundaria, tensión cross-ministry real (invertir mucho en
   capacitación laboral le quita instructores a la escuela).

4. **Programas** — `FORMALIZATION_INCENTIVE_PROGRAM` (sube `share` FORMAL,
   baja INFORMAL en la misma magnitud — conservación de la suma=100),
   `UNEMPLOYMENT_INSURANCE_PROGRAM` (sube `protectionCoverage` FORMAL
   únicamente — requiere registro formal), `VOCATIONAL_TRAINING_PROGRAM`
   (sube `productivity` en AMBOS segmentos — a diferencia de los otros 2,
   beneficia a toda la fuerza laboral).

5. **Crisis** — `LABOR_STRIKE_WAVE` (protección FORMAL muy erosionada +
   desempleo alto detonan huelgas, penalizan `productivity` FORMAL
   temporalmente — mismo patrón de duración que `TEACHER_STRIKE`) e
   `INFORMALITY_SURGE` (INFORMAL cruza un umbral alto, golpe puntual de
   tesorería — mismo patrón inmediato, sin duración, que `BANK_RUN`).

**UI** (`sub-decisions.tsx`): catálogo por segmento + 3 toggles de
programa, mismo patrón que `EducationDecisions`/`EconomyDecisions`.

**Error real cometido y corregido durante la implementación:** el primer
borrador dividía `ministryImpact` por 100 antes de multiplicarlo (asumiendo
un rango [0,1]), calibrando los factores nuevos (`LABOR_FORMALIZATION_
TRAINING_FACTOR`, etc.) en consecuencia (valores ~20-25). Al revisar
`indicators.ts:getMinistryImpact` y compararlo con `EDUCATION_EDU_FACTOR`
(que multiplica `ministryImpact` DIRECTO, sin dividir — el valor típico es
10-80, no [0,1]) se confirmó la inconsistencia antes de comitear: los
factores se recalibraron a 0.05-0.3 y las divisiones por 100 se
eliminaron. Detectado por revisión de código, no por un test que fallara
— los tests unitarios con valores extremos (0/100) no habrían distinguido
ambos escenarios sin verificar la magnitud intermedia contra el resto del
proyecto.

Verificación: `npx vitest run` 900/900 (876+24 tests nuevos), `tsc --noEmit`
en 0, `eslint` sin regresión (mismo baseline preexistente, confirmado con
`git stash`), `npm run build` compila limpio. `scripts/simulate.ts`
(24 meses × 3 presets) sin anomalías — se agregó una verificación nueva al
script (`laborSegments`: suma de `share` ≈100, sin valores no finitos),
mismo patrón que ya tenía `populationSegments`.

## Ministerio de Ciencia y Tecnología — núcleo común (profundización de F5.3, sept 2026)

Segundo ministerio de los 5 con integración ligera desde F5.3 en recibir el
núcleo común completo — elegido por el asistente ("Decide tu", Antonio) entre
los 4 restantes (FOREIGN_AFFAIRS/ENVIRONMENT/CULTURE/SCIENCE_TECH):
Relaciones Exteriores hubiera duplicado la superficie ya construida en
`geopolitics.ts`/Treaty; Ambiente ya había recibido 2 pasadas esta misma
racha (desastres naturales + emisiones); Cultura tiene menos conexiones
salientes a otros sistemas. Ciencia y Tecnología, en cambio, era solo un
2do productor de `engineers` — abrir investigación básica vs. aplicada era
la opción con más profundidad real ganada.

**La integración ligera original se mantiene, pero pasa a leer el catálogo**
— `calculateEngineerProductionFromScienceTech` seguía calculando la base
(ministryImpact × vinculación universitaria), ahora la escala además por el
`outputIndex` de APPLIED (por encima/debajo de 50 escala arriba/abajo).

**Las 4 piezas** (`src/lib/engine/science-tech.ts`):

1. **Catálogo — `ScienceFieldState`** (BASIC/APPLIED — excepción de 2
   categorías, mismo criterio que `LaborSegmentState`/`AgricultureSectorState`:
   el ministerio solo tenía 2 sub-decisiones reales; se agregó una 3ra,
   `enfoqueAplicado`, para repartir el presupuesto entre ambos campos, igual
   que `enfoqueSTEM` se agregó durante la propia profundización de
   Educación). Campos: `outputIndex` (calidad/rendimiento) y
   `commercializationRate` (% que se traduce en patentes/productos).

   **Tensión real — spillover entre turnos, no solo competencia por el
   mismo presupuesto:**
   ```
   targetOutput(campo) = SCIENCE_OUTPUT_BASE(35)
     + SCIENCE_INVESTMENT_FACTOR(0.3) × inversión × ministryImpact × shareFactor
     [+ SCIENCE_BASIC_TO_APPLIED_SPILLOVER(0.25) × outputIndex(BASIC, TURNO ANTERIOR)/100 × ministryImpact   — solo para APPLIED]
   ```
   El spillover lee el `outputIndex` de BASIC **del turno anterior** (no el
   mismo turno — evita una dependencia circular dentro del propio
   recálculo, mismo cuidado que ya aplicaba el orden de PASO 8 en
   `turn.ts`). Efecto real: descuidar BASIC durante mucho tiempo termina
   bajando el TECHO de APPLIED, aunque el 100% del presupuesto se destine
   ahí — la investigación aplicada depende de una base de conocimiento que
   solo la básica provee. `commercializationRate` de BASIC se mantiene
   bajo y casi fijo por diseño (no busca patentar); la de APPLIED sube con
   `vinculacionUniversidades` (transferencia tecnológica).

   Ambos campos usan DRIFT desde el día 1 (`SCIENCE_FIELD_CATALOG_DRIFT_RATE`).

2. **Recurso cross-ministry** — SCIENCE_TECH **consume** `industrial_output`
   (equipo de laboratorio, producido por Economía desde F3.2, ya con 1
   consumidor — Agricultura, F3.6 — este es el SEGUNDO), proporcional al
   `outputIndex` de APPLIED. Deliberadamente NO se creó un recurso nuevo:
   la investigación aplicada necesita equipo físico real, y ese recurso ya
   existe en el motor.

3. **Programas** — `RESEARCH_GRANTS_PROGRAM` (sube `outputIndex` BASIC),
   `TECH_TRANSFER_OFFICE_PROGRAM` (sube `commercializationRate` APPLIED
   únicamente), `INTERNATIONAL_COLLABORATION_PROGRAM` (sube `outputIndex`
   en AMBOS campos — a diferencia de los otros 2, beneficia básica y
   aplicada por igual, mismo criterio que `VOCATIONAL_TRAINING_PROGRAM` de
   Trabajo).

4. **Crisis** — `RESEARCH_STAGNATION` (BASIC muy descuidado dispara un
   colapso del spillover, penaliza `outputIndex` APPLIED temporalmente —
   mismo patrón de duración que `TEACHER_STRIKE`/`LABOR_STRIKE_WAVE`) y
   `PATENT_FRAUD_SCANDAL` (corrupción interna alta + comercialización
   acelerada sin validación real detonan un escándalo — inmediato, golpea
   `regimeMetrics.transparency` de inmediato, mismo patrón que
   `WELFARE_FRAUD_SCANDAL`, y resetea de un tirón la comercialización).

**UI** (`sub-decisions.tsx`): nuevo slider "Enfoque de investigación"
(Básica↔Aplicada) + catálogo por campo + 3 toggles de programa, mismo
patrón que `LaborDecisions`/`EducationDecisions`.

Verificación: `npx vitest run` 919/919 (900+19 tests nuevos), `tsc --noEmit`
en 0, `eslint` sin regresión (mismo baseline preexistente, confirmado con
`git stash`), `npm run build` compila limpio. `scripts/simulate.ts`
(36 meses × 3 presets) sin anomalías — se agregó verificación de
`scienceFields` (valores finitos, `outputIndex` en [0,100]) al script.

---

## Reconciliación de las dos líneas de desarrollo (nov 2026)

Dos líneas divergieron desde un ancestro común: la **línea de economía** (`master`: fiscal, política monetaria, calificación, deuda,
comercio exterior, ciclo, inversión extranjera, proyectos) y la **línea de profundización de ministerios** (14 ministerios, catálogos
por ministerio, regiones, tratados, elecciones legislativas). Decisión del usuario: **mantener ambos modelos y conectarlos**; reescribir
solo donde dos fórmulas calculaban lo mismo. Las decisiones, en orden:

1. **Inflación: un solo modelo (`monetary.ts`)**. La línea de ministerios añadió `calculateInflationWithMonetaryModel` (amortiguación por
   tasa de interés y Banco Central). `monetary.ts` ya incluye ambos (la tasa `tasaInteres` y la credibilidad del organismo `CENTRAL_BANK`),
   con inercia y emisión; se eliminó el segundo modelo. `ECONOMY_INTEREST_RATE_DAMPING_FACTOR` y `ECONOMY_INFLATION_DAMPING_MIN/MAX`
   quedaron sin uso. `ECONOMY_CENTRAL_BANK_DAMPING_FACTOR` se conserva: `detectBankRun` lo usa para medir la fortaleza del banco.
2. **PIB: un solo cálculo (`calculateGDP`)**, con el factor de productividad **sectorial** (PRIMARY/INDUSTRIAL/SERVICES) en lugar de
   `eficiencia/100`, y todos los modificadores de la línea fiscal encima (leyes, sub-decisiones, competitividad exportadora, inversión
   extranjera, proyectos, ciclo, choques). Las capas de la otra línea (infraestructura, regiones, tratados) envuelven ese PIB.
3. **Nace en equilibrio**: la productividad sectorial usaba `30 + 0,5 × impacto`, que en el estado inicial daba un factor ≈ 0,55 frente al
   0,73 de la eficiencia, es decir un PIB −25 % que desbalanceaba los ingresos fiscales. Se recalibró a `ECONOMY_SECTOR_BASE` 0 y
   `ECONOMY_SECTOR_FACTOR` 1,45 (= 1/0,69, la saturación del presupuesto inicial de Economía, ~14 %): con ese presupuesto la productividad
   vale la eficiencia, y el modelo sectorial aporta solo las **desviaciones** (presupuesto de Economía, programas, crisis, política
   industrial). En el primer turno la productividad toma el objetivo sin deriva desde la semilla (la eficiencia se recalcula con los
   funcionarios en ese turno; sin esto el PIB tardaría ~6 meses en llegar al equilibrio que tenía en el turno 1).
4. **Inversión extranjera por régimen**: la línea de ministerios multiplicaba el PIB por `GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME` (plena
   +20 % … Estado fallido −40 %), un salto de nivel que cambiaba −10 % al degradarse el régimen. Ahora ese factor entra al **clima de negocios**
   de `foreign-investment.ts` (`FDI_W_REGIME` = 1): mueve el índice de inversión con inercia y el PIB lo recibe por `FDI_GDP_EFFECT`.
   Es el SPEC §4.6 literal ("inversión extranjera +20 %") sobre la inversión, no sobre el PIB directo.
5. **Producción industrial**: `industrial_output` sigue siendo un flujo mensual oferta/demanda (`industry.ts`), no un stock. La línea de
   ministerios lo modelaba como stock producido por Economía y consumido por Agricultura/Ciencia; esos perfiles se quitaron. Solo queda el stock
   que dejan los parques industriales, que se exporta como excedente (`trade.ts`). Ciencia y Tecnología (equipo de laboratorio) pasa a ser un
   cuarto consumidor de la demanda industrial (`INDUSTRY_DEMAND_SHARE.SCIENCE_TECH` 0,3) y `INDUSTRY_SUPPLY_FACTOR` se recalibró a 0,1275 para que la razón
   inicial siga ≈ 1,08 dentro de la banda neutral con 14 ministerios.
6. **Presupuesto con 14 ministerios**: los 8 originales conservan sus proporciones (14/16/18/10/12/8/10/12) y ceden lugar a Infraestructura (5) y a los
   5 de la segunda ola (`PHASE2_MINISTRY_BUDGET`, 2,4 cada uno), de modo que tras escalar por el total inicial (~93 %) todos quedan sobre el piso
   `MIN_BUDGET_PERCENT` (2 %).
7. **Costos y población**: conviven `scaleCost`/`scaleLawCost` (referencia 10 M habitantes, línea fiscal: leyes, programas, candidatos, medios) y
   `scaleByPopulation` (referencia 50 M, línea de ministerios: obras de los demás ministerios, defensa, congreso). No se unificaron: cada uno conserva
   la calibración con la que se probó; unificarlos es trabajo futuro (cambiaría costos que hoy están calibrados).
8. **Sub-decisiones**: las de los 6 ministerios nuevos (13) pasan por el registro `SUB_DECISION_SPECS` y tienen efecto en `SUB_DECISION_EFFECTS`
   (costo y/o aprobación, neutro = valor sembrado), como las de los 8 originales. `presupuestoEmbajadas` se acotó a 0-100 con paso 5.
9. **Persistencia**: la capa de la línea fiscal (un `unnest` por tabla en una transacción) se extendió con catálogos, países, tratados, elecciones
   legislativas y decisiones pendientes. La siembra (`seed-integrity.ts`) añadió los catálogos como pasos reparables.
10. **Migraciones en base nueva**: `20261101000000_credit_rating` repetía `CAPITAL_FLIGHT` (ya creado por `20260911190000_economy_deepening`): ahora
    `ADD VALUE IF NOT EXISTS`. `20261107000000_ministry_projects_enum` añade a `LRDecisionType` los tipos de obra de los demás ministerios y a
    `EventType` el `NATURAL_DISASTER` de Medio Ambiente: ambos se emitían sin existir en la base y abortaban el turno al guardar.

**Verificación** (base nueva con las 43 migraciones; 4 presets × 3 partidas × 36 meses sin intervención, resolviendo las decisiones de crisis con la
opción sin efectos): las 12 sobreviven; PIB t36/t1 entre 0,98 y 1,09 (en `master`, 0,97–1,06); aprobación 31–56. Las decisiones de crisis con
efectos (p. ej. los hospitales militares, −3 de subordinación militar) llevan a golpe de estado en `post_conflicto` si se eligen mes tras mes: es
consecuencia de la decisión del jugador, no de la calibración.

**Pendiente conocido**: el detector `CAPITAL_FLIGHT` de la línea de ministerios (inflación + baja transparencia, con penalización de productividad)
convive con el evento de fuga de capitales de la línea fiscal (calificación): comparten tipo, con efectos distintos y sin conflicto.

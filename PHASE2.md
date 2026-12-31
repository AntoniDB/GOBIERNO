# PHASE2.md — Modulos pendientes y como integrarlos

Este documento lista los modulos de fase 2 que tienen esquema de base de datos pero no logica completa. Todos los modelos existen en `prisma/schema.prisma`.

> **Estado actual (sept 2026, corregido en una auditoría — 2 de los 8 ítems
> llevaban meses marcados como pendientes/en curso sin actualizarse tras
> resolverse):** 7 de los 8 ítems están ✅ RESUELTO. Solo el ítem 8 (medio
> ambiente y cambio climático) sigue 🔄 PARCIAL, con pendientes reales y
> concretos anotados en su sección.

---

## Modulos con esquema, sin logica

### 1. Geopolitica (`Country`, `Treaty`) — ✅ RESUELTO (F5.2 + contenido nuevo, sept 2026)
- **Modelos**: `Country` (sembrado, 5 paises vecinos), `Treaty` (`isActive`
  agregado en sesion de contenido nuevo).
- **Estado**: `src/lib/engine/geopolitics.ts` conecta `regimeType` (SPEC §4.6)
  a `sanctionsMultiplier` (resuelve el TODO de `TRADE_SANCTIONS_MULTIPLIER`,
  ya aplicado en `trade.ts` desde antes de esta sesion) y a un bono/penalidad
  de inversion extranjera al PIB (`calculateGDPWithGeopolitics`). `Country.
  relationStatus` evoluciona automaticamente hacia ALLY/NEUTRAL/HOSTILE
  segun el regimen. Crisis `DIPLOMATIC_ISOLATION` si la mayoria de paises
  quedan HOSTILE bajo un regimen autoritario. `Treaty` (tipo `ALLIANCE`):
  el jugador propone via `TurnInput.proposeTreaties` con un pais en ALLY,
  da un bono al PIB proporcional a `economicPower` mientras siga activo,
  se rompe automaticamente si la relacion se degrada. 3 tipos de tratado
  implementados (`TREATY_TYPE_PROFILES`, registro generico): `ALLIANCE`
  (solo ALLY, bono al PIB), `COMMERCIAL` (ALLY o NEUTRAL, bono al PIB menor)
  y `NON_AGGRESSION` (NEUTRAL u HOSTILE, sin bono al PIB — mitiga el riesgo
  de `DIPLOMATIC_ISOLATION`, permanente una vez firmado). Vista dedicada
  `/relaciones-exteriores` con las 3 propuestas por pais. Ver `BALANCE.md`
  § "Geopolitica (F5.2)", § "Tratados — ALLIANCE" y § "Otros tipos de
  tratado" para el detalle completo.
- **Pendiente** (fuera de alcance, documentado en BALANCE.md):
  - Ingresos/egresos de comercio exterior en `economy.ts:calculateIncome`
    (el efecto hoy es via `sanctionsMultiplier` en `trade.ts` + el bono de
    tratados al PIB, no un ingreso/egreso directo de tesoro)

### 2. Enfermedades (`Disease`) — ✅ RESUELTO (Salud-3A/3B, 2025-2026)
- **Estado**: Implementado por completo. `src/lib/engine/health-crises.ts` +
  `medical-professionals.ts` + `DISEASE_CATALOG` (game-factory.ts) manejan
  propagación, prevalencia real por enfermedad (`DiseasePrevalence`, ya no
  agregado en `sickRate`), 5 crisis sanitarias y el programa
  `VACCINATION_CAMPAIGN` conectado al catálogo. Ver `BALANCE.md` secciones
  de Salud para el detalle.

### 3. Infraestructura (`Infrastructure`, `Region`) — ✅ RESUELTO (F5.1 + Fase 4 + vista dedicada, sept 2026)
- **Modelos**: `Infrastructure` (ENERGY, WATER, ROADS, RAIL, INTERNET, HOUSING), `Region`
- **Estado (actualizado, esta sección quedó desactualizada tras F5.1 — nadie
  la marcó resuelta en su momento):** ministerio `INFRASTRUCTURE` sembrado
  y con núcleo común completo (catálogo `Infrastructure` con
  `coveragePercent`/`condition` en drift, 3 programas, consume
  `infrastructure_capacity` — resuelve el TODO histórico de `defense.ts` —,
  2 crisis `INFRASTRUCTURE_COLLAPSE`/`BLACKOUT_CRISIS`). `Region` con sus 4
  campos genéricos (`infrastructureLevel`/`accessModifier`/
  `povertyModifier`/`povertyRate`) ya leídos y con efecto real por los 7
  ministerios de Fase 3 (ver punto 5). Vista dedicada `/infraestructura`
  (sept 2026) con el catálogo nacional, el efecto por ministerio y el
  desglose por región.
- **Integracion (todo lo listado originalmente, hecho):**
  - ✅ Ministerio `INFRASTRUCTURE` seedeado, produce/mantiene el catálogo
  - ✅ Consume `infrastructure_capacity` (Defensa, F3.4)
  - ✅ `src/lib/engine/infrastructure.ts` con efectos en economía y calidad
    de vida (además terminó siendo el hogar de casi todas las Capas A
    regionales de Fase 4, no solo las de Infraestructura misma)
  - ✅ Vista `/infraestructura`

### 4. Ministerios fase 2 — ✅ RESUELTO (F5.1/F5.3 + Trabajo + Ciencia y Tecnología, sept 2026)
- **Enumerados**: `FOREIGN_AFFAIRS`, `ENVIRONMENT`, `LABOR`, `INFRASTRUCTURE`, `CULTURE`, `SCIENCE_TECH`
- **Estado**: Los 6 sembrados en `generateMinistries()`. `INFRASTRUCTURE`
  (F5.1), `LABOR` y `SCIENCE_TECH` (profundizaciones posteriores, sept
  2026) con núcleo común completo (catálogo propio, programas, recurso, 2
  crisis cada uno — ver `BALANCE.md` § "Ministerio de Trabajo — núcleo
  común" y § "Ministerio de Ciencia y Tecnología — núcleo común"). Los
  otros 3 (FOREIGN_AFFAIRS/ENVIRONMENT/CULTURE, F5.3) siguen con
  integración deliberadamente más ligera — sub-decisiones + una conexión a
  un indicador existente cada uno vía función wrapper, sin catálogo/
  programas/crisis propios (ver `BALANCE.md` § "Resto de Fase 2"). Full
  núcleo común queda pendiente para cualquiera de estos 3 si se elige
  profundizarlos más adelante.
  Nota: los 8 ministerios originales (`HEALTH...SOCIAL_DEVELOPMENT`)
  tienen núcleo común completo desde el cierre de la Fase 3 (sept 2026).

### 5. Division regional — ✅ RESUELTO (F5.1 + Fase 4 completa, sept 2026)
- **Modelo**: `Region` (populationPercent, povertyRate, infrastructureLevel,
  accessModifier, povertyModifier).
- **Estado (actualizado tras Fase 4):** los 2 pendientes de F5.1 ya se
  cerraron. Los 3 campos genéricos de `Region` alimentan un efecto REAL
  (no solo informativo) en los 7 ministerios de Fase 3, vía las Capas A de
  Fase 4: PIB (`calculateRegionalDispersionPenalty`, Economía), crimen
  (`calculateRegionalAccessCrimePenalty`, Seguridad), educación
  (`calculateRegionalEducationInfrastructureBonus`), riesgo de golpe
  (`calculateRegionalDefenseCoupRiskModifier`, Defensa), pobreza
  (`calculateRegionalPovertyDispersionPenalty`, Desarrollo Social —
  cierra específicamente el pendiente de "afectar aprobación/estabilidad
  por región de forma real"), seguridad alimentaria
  (`calculateRegionalFoodSecurityBonus`, Agricultura, solo regiones
  RURAL), independencia judicial
  (`calculateRegionalJusticeAccessPressure`, Justicia). Todas en
  `infrastructure.ts` salvo la de Justicia (vive en `justice-caseload.ts`,
  ver `BALANCE.md`). Además, la vista dedicada `/infraestructura` (sept
  2026) muestra el desglose regional completo, cerrando el segundo
  pendiente.
- `calculateRegionalPoverty`/`calculateRegionalPovertyBreakdown` (la
  lectura puramente informativa original de F5.1) se mantienen y ahora
  alimentan además la Capa A de Desarrollo Social — no reemplazan
  `state.povertyRate` (agregado nacional que sigue leyendo el resto del
  motor), pero ya no son "solo lectura sin efecto".

### 6. Demografia detallada — ✅ RESUELTO (sesión dedicada, sept 2026)
- **Concepto**: Piramide poblacional, mortalidad por edad, natalidad
- **Estado**: `src/lib/engine/demographics.ts`. Modelo nuevo
  `PopulationSegment` (migración `20260912120000_demographics`) con 3
  tramos etarios (CHILDREN/WORKING_AGE/ELDERLY), cada uno con
  `populationPercent`/`birthRate`/`deathRate` propios. Flujo mensual
  autocontenido (envejecimiento entre tramos + nacimientos + muertes +
  renormalización a 100%), sin patrón de drift (ningún programa lo toca
  en PASO 4c). Conectado a SALUD (`getMinistryImpact` sube natalidad,
  baja mortalidad de los 3 tramos) y a DESARROLLO_SOCIAL (cobertura de
  `SocialProgramCoverage` CHILDREN/ELDERLY, F3.7, sube natalidad/baja
  mortalidad de esos tramos específicos). `calculateLifeExpectancyWith
  Demographics` extiende la esperanza de vida legacy con la mortalidad
  ponderada del catálogo (wrapper-chain, mismo patrón que GDP/pobreza).
  Ver `BALANCE.md` § "Demografía detallada (sept 2026)".
- **Fuera de alcance**: migración neta, sub-tramos etarios (0-4 vs 5-14),
  vista/UI dedicada de pirámide poblacional.

### 7. Inflacion completa — ✅ RESUELTO (F3.2, sept 2026)
- **Estado**: Implementado. `src/lib/engine/economic-sectors.ts:
  calculateInflationWithMonetaryModel` amortigua/acelera la inflación según
  `tasaInteres` (sub-decisión de Economía, antes inerte) y la
  autonomía/efectividad del organismo `CENTRAL_BANK` (antes huérfano). Ver
  `BALANCE.md` § "Ministerio de Economía — núcleo común (F3.2)".

### 8. Medio ambiente y cambio climatico — 🔄 PARCIAL, 2 de 3 pendientes resueltos (F5.3 + sept 2026)
- **Concepto**: Contaminacion, emisiones, desastres naturales intensificados
- **Estado**: `environment.ts:calculateEnvironmentalQuality` conecta
  regulación ambiental + inversión en energías limpias del ministerio
  ENVIRONMENT (ya sembrado) a la seguridad alimentaria (Agricultura, F3.6)
  vía `calculateFoodSecurityWithEnvironment`. Deliberadamente NO se conectó
  a Salud (sistema de enfermedades demasiado sensible para esta sesión de
  alcance ligero).
- ✅ **Resuelto (sept 2026):** desastres naturales intensificados.
  `detectNaturalDisaster` (`environment.ts`) — calidad ambiental baja
  (bajo `NATURAL_DISASTER_QUALITY_THRESHOLD`) intensifica el riesgo de un
  desastre que golpea `infrastructureLevel` de una región RURAL al azar
  (permanente, como `BLACKOUT_CRISIS` — se repara con
  `AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION` o el plan nacional de
  modernización, cerrando un loop temático con esas LRD de Fase 4). Era el
  único de los 9 ministerios sembrados sin ningún `CrisisDetector` propio.
- ✅ **Resuelto (sept 2026):** emisiones como concepto propio.
  `calculateEmissionsLevel` (`environment.ts`) desglosa la actividad
  industrial (Economía, sector INDUSTRIAL) y agroindustrial (Agricultura,
  sector AGROINDUSTRY) en un indicador de emisiones 0-100, mitigado (no
  eliminado) por la regulación ambiental. Nuevo final de la cadena de
  calidad ambiental: `calculateEnvironmentalQuality` (legacy) →
  `calculateEnvironmentalQualityWithEmissions` (resta una penalidad
  proporcional a las emisiones) — mismo patrón de extensión que el resto
  del proyecto. `detectNaturalDisaster` y `calculateFoodSecurityWithEnvironment`
  ya usan el nuevo final de la cadena.
- **Pendiente:** conexión a salud (deliberadamente fuera de alcance, ver
  arriba) — es el único de los 3 pendientes originales que queda.

---

## Orden recomendado de implementacion

1. Geopolitica (mayor impacto en gameplay)
2. Infraestructura + Regiones (profundiza la simulacion interna)
3. Enfermedades (agrega profundidad a Salud y eventos)
4. Ministerios nuevos (expande opciones del jugador)
5. Modelo monetario (profundiza Economia)
6. Demografia (capa adicional de realismo)
7. Medio ambiente (capa de presion a largo plazo)

---

## Puntos de integracion en el codigo actual

| Archivo | Que modificar |
|---------|--------------|
| `src/lib/engine/economy.ts` | Agregar comercio exterior, modelo monetario |
| `src/lib/engine/indicators.ts` | Agregar indicador ambiental, desglose regional |
| `src/lib/engine/events.ts` | Conectar enfermedades a eventos EPIDEMIC |
| `src/lib/engine/turn.ts` | Agregar pasos para geopolitica, infraestructura |
| `src/lib/game-factory.ts` | Generar paises, enfermedades, regiones, infraestructura |
| `src/app/(game)/` | Nuevas vistas: relaciones-exteriores, infraestructura |
| `prisma/schema.prisma` | Los modelos ya existen (Country, Disease, etc.) |

---

## Reglas para la integracion

- Respetar el patron: funciones puras en `lib/engine/`, persistencia en `app/actions/`
- Centralizar constantes de balance en `lib/balance.ts`
- Crear tests para cada funcion pura nueva
- Mantener i18n en espanol
- No duplicar calculos: leer valores ya computados donde sea posible

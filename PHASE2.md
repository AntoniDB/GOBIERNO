# PHASE2.md — Modulos pendientes y como integrarlos

Este documento lista los modulos de fase 2 que tienen esquema de base de datos pero no logica completa. Todos los modelos existen en `prisma/schema.prisma`.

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

### 3. Infraestructura (`Infrastructure`, `Region`) — 🔄 EN CURSO (F5.1, sept 2026)
- **Modelos**: `Infrastructure` (ENERGY, WATER, ROADS, RAIL, INTERNET, HOUSING), `Region`
- **Estado**: `Infrastructure` sigue sin seed ni lógica (solo esquema). `Region`
  SÍ tiene datos reales desde Salud-3A (`healthCoverage`, sembrado y usado en
  `health-crises.ts`/`medical-professionals.ts`), pero sus campos genéricos
  (`povertyRate`, `infrastructureLevel`, `accessModifier`, `povertyModifier`)
  siguen sin leerse fuera de Salud — ver decisión en `BALANCE.md` § "Lo que
  NO se generalizó" (F1.4): cada ministerio que necesite desglose
  territorial añade su PROPIA columna JSON a `Region`, no un shape único.
- **Integracion**:
  - Nuevo ministerio `INFRASTRUCTURE` (ya en el enum `MinistryKey`, sin
    seedear) que produce/mantiene el catálogo `Infrastructure`
  - Consumir `infrastructure_capacity` (producido por Defensa desde F3.4,
    sin consumidor — "espera a Infraestructura (Fase 5)", ver `defense.ts`)
  - Crear `src/lib/engine/infrastructure.ts` con efectos en economia y calidad de vida
  - Nueva vista `/infraestructura` con mapa conceptual de regiones

### 4. Ministerios fase 2 — ✅ RESUELTO (F5.1/F5.3, sept 2026)
- **Enumerados**: `FOREIGN_AFFAIRS`, `ENVIRONMENT`, `LABOR`, `INFRASTRUCTURE`, `CULTURE`, `SCIENCE_TECH`
- **Estado**: Los 6 sembrados en `generateMinistries()`. `INFRASTRUCTURE`
  (F5.1) con núcleo común completo (catálogo Infrastructure, 3 programas,
  recurso, 2 crisis). Los otros 5 (F5.3) con integración deliberadamente
  más ligera — sub-decisiones + una conexión a un indicador existente cada
  uno vía función wrapper, sin catálogo/programas/crisis propios (ver
  `BALANCE.md` § "Resto de Fase 2"). Full núcleo común queda pendiente para
  cualquiera de estos 5 si una eventual Fase 4 los elige.
  Nota: los 8 ministerios originales (`HEALTH...SOCIAL_DEVELOPMENT`)
  tienen núcleo común completo desde el cierre de la Fase 3 (sept 2026).

### 5. Division regional — 🔄 PARCIAL (F5.1, sept 2026)
- **Modelo**: `Region` (populationPercent, povertyRate, infrastructureLevel)
- **Estado**: `calculateRegionalPoverty`/`calculateRegionalPovertyBreakdown`
  (`infrastructure.ts`) leen los campos genéricos de `Region` (ya sembrados
  desde Salud-3A, antes solo usados por Salud) para dar una lectura de
  pobreza por región. Es informativo — no reemplaza `state.povertyRate`
  (agregado nacional que sigue leyendo el resto del motor).
- **Pendiente**: afectar aprobación/estabilidad por región de forma real
  (hoy solo se lee, no se aplica ningún efecto de vuelta al juego); vista
  dedicada que muestre el desglose.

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

### 8. Medio ambiente y cambio climatico — 🔄 PARCIAL (F5.3, sept 2026)
- **Concepto**: Contaminacion, emisiones, desastres naturales intensificados
- **Estado**: `environment.ts:calculateEnvironmentalQuality` conecta
  regulación ambiental + inversión en energías limpias del ministerio
  ENVIRONMENT (ya sembrado) a la seguridad alimentaria (Agricultura, F3.6)
  vía `calculateFoodSecurityWithEnvironment`. Deliberadamente NO se conectó
  a Salud (sistema de enfermedades demasiado sensible para esta sesión de
  alcance ligero) ni a eventos/desastres naturales.
- **Pendiente**: conexión a salud, desastres naturales intensificados,
  emisiones como concepto propio (hoy es un solo indicador agregado de
  "calidad ambiental", no un desglose de contaminación/emisiones).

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

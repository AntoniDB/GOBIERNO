# PHASE2.md — Modulos pendientes y como integrarlos

Este documento lista los modulos de fase 2 que tienen esquema de base de datos pero no logica completa. Todos los modelos existen en `prisma/schema.prisma`.

---

## Modulos con esquema, sin logica

### 1. Geopolitica (`Country`, `Treaty`) — 🔄 EN CURSO (F5.2, sept 2026)
- **Modelos**: `Country` (sembrado, 5 paises vecinos), `Treaty` (sigue sin usar).
- **Estado**: `src/lib/engine/geopolitics.ts` conecta `regimeType` (SPEC §4.6)
  a `sanctionsMultiplier` (resuelve el TODO de `TRADE_SANCTIONS_MULTIPLIER`,
  ya aplicado en `trade.ts` desde antes de esta sesion) y a un bono/penalidad
  de inversion extranjera al PIB (`calculateGDPWithGeopolitics`). `Country.
  relationStatus` evoluciona automaticamente hacia ALLY/NEUTRAL/HOSTILE
  segun el regimen. Crisis `DIPLOMATIC_ISOLATION` si la mayoria de paises
  quedan HOSTILE bajo un regimen autoritario. Ver `BALANCE.md` § "Geopolitica
  (F5.2)" para el detalle completo y las decisiones de alcance.
- **Pendiente** (documentado como fuera de alcance de F5.2 en BALANCE.md):
  - `Treaty` (firma de alianzas/pactos por decision del jugador) — sin
    ministerio `FOREIGN_AFFAIRS` no hay panel natural donde exponerlo
  - Nueva vista `/relaciones-exteriores` en `src/app/(game)/`
  - Relacion bidireccional completa (acciones especificas del jugador con
    un pais, no solo el regimen agregado, moviendo su relationStatus)
  - Ingresos/egresos de comercio exterior en `economy.ts:calculateIncome`
    (el efecto hoy es via `sanctionsMultiplier` en `trade.ts`, no un
    ingreso/egreso directo)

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

### 4. Ministerios fase 2
- **Enumerados**: `FOREIGN_AFFAIRS`, `ENVIRONMENT`, `LABOR`, `INFRASTRUCTURE`, `CULTURE`, `SCIENCE_TECH`
- **Estado**: Definidos en el enum `MinistryKey` pero no creados en seed ni game-factory.
  Nota: los 8 ministerios originales (`HEALTH...SOCIAL_DEVELOPMENT`) SÍ
  tienen núcleo común completo desde el cierre de la Fase 3 (sept 2026) —
  catálogo propio, programas, recurso cross-ministry y crisis cada uno. Solo
  faltan estos 6.
- **Integracion**:
  - Agregar sub-decisiones para cada ministerio nuevo
  - Conectar a indicadores existentes (ej: ENVIRONMENT → salud, desastres naturales)
  - Actualizar `generateMinistries` en `game-factory.ts`
  - `INFRASTRUCTURE` se seedea primero, como parte de F5.1 (ver ítem #3)

### 5. Division regional — 🔄 EN CURSO (F5.1, sept 2026)
- **Modelo**: `Region` (populationPercent, povertyRate, infrastructureLevel)
- **Integracion**:
  - Region ya se genera con 3-6 regiones diferenciadas desde Salud-3A — no
    hace falta generar nada nuevo, solo LEER los campos genéricos que ya
    existen y hoy solo usa Salud
  - Desglosar `povertyRate` y otros indicadores por region
  - Afectar aprobacion y estabilidad por region

### 6. Demografia detallada
- **Concepto**: Piramide poblacional, mortalidad por edad, natalidad
- **Integracion**:
  - Agregar modelo `PopulationSegment` (ageGroup, count, birthRate, deathRate)
  - Conectar a ministerio de SALUD y DESARROLLO_SOCIAL

### 7. Inflacion completa — ✅ RESUELTO (F3.2, sept 2026)
- **Estado**: Implementado. `src/lib/engine/economic-sectors.ts:
  calculateInflationWithMonetaryModel` amortigua/acelera la inflación según
  `tasaInteres` (sub-decisión de Economía, antes inerte) y la
  autonomía/efectividad del organismo `CENTRAL_BANK` (antes huérfano). Ver
  `BALANCE.md` § "Ministerio de Economía — núcleo común (F3.2)".

### 8. Medio ambiente y cambio climatico
- **Concepto**: Contaminacion, emisiones, desastres naturales intensificados
- **Integracion**:
  - Conectar al ministerio ENVIRONMENT (nuevo)
  - Agregar indicador ambiental que afecte salud, agricultura, eventos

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

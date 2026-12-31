# Simulador de Gobierno y Sociedad

   Proyecto Next.js 16 (App Router) con TypeScript, Prisma 7 + PostgreSQL, Tailwind v4 y shadcn/ui.

   La especificación completa está en `SPEC.md`. Léelo siempre antes de empezar cualquier trabajo.
   Las 16 etapas de `SPEC.md` §12 (setup → condiciones de fin de partida) ya están implementadas, con 14 ministerios (los 8 originales más los 6 de la Fase 2) —
   el desarrollo actual es profundización de ministerios y expansión de contenido más allá del
   alcance original, no construcción desde cero.

   ## Documentos complementarios (leer antes de cualquier cambio)
   - `BALANCE.md` — historial de decisiones de balance y fórmulas, en orden cronológico. Es el
     registro de "por qué" de cada constante en `balance.ts`.
   - `PHASE2.md` — estado de los módulos con esquema pero sin lógica completa (geopolítica,
     infraestructura, demografía, etc.) y cómo se fueron resolviendo.
   - `KNOWN_ISSUES.md` — deuda técnica conocida, resuelta y pendiente.
   - Memoria persistente del asistente (`gobierno-estado-desarrollo.md` y afines) — plan de fases
     vigente, decisiones de alcance y el puntero de "siguiente paso" entre sesiones.
   - Kanban de Monnote (proyecto "GOBIERNO") — registro tarea por tarea del trabajo, en paralelo
     a los commits de git.

   Antes de iniciar un cambio no trivial, revisar si este archivo sigue describiendo la realidad
   del proyecto (versión de stack, alcance de SPEC.md) y corregirlo si no — evita que la próxima
   sesión arranque con información desactualizada.

   ## Reglas de oro
   - Respetar siempre la especificación de SPEC.md, no simplificar ni saltarse partes definidas
   - El motor de cálculo de turno corre en servidor (Server Actions), nunca en cliente
   - El motor debe ser puro y determinista (sembrado)
   - Centralizar constantes de balanceo en `lib/balance.ts`
   - Crear tests para cualquier función pura del motor
   - Comentar las fórmulas con su justificación
   - i18n: todo el código y UI en español

   ## Nota sobre tipos: motor vs. capa de persistencia
   `src/lib/engine/*` (el motor) está completamente tipado — no aplica lo siguiente. La capa de
   persistencia (`src/app/actions/{game,turn,decisions,seed-game}.ts`, `prisma/seed.ts`) usa
   `// @ts-nocheck` a propósito: los tipos estrictos de JSON/enums de Prisma 7 no encajan bien con
   los tipos planos del motor. Es una decisión de diseño, no deuda técnica — no la "arregles"
   quitando el `@ts-nocheck` sin planificarlo (ver `KNOWN_ISSUES.md` L9 para el detalle y por qué
   `advisor.ts`/`ai.ts`, en el mismo directorio, sí deberían mantenerse estrictos).
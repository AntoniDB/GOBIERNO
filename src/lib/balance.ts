// ─── Constantes de balanceo del motor de simulación ──────────────────────────
// Centralizar aquí TODAS las constantes numéricas para facilitar ajustes.
// Cada sección está documentada con la justificación de las fórmulas.

// ─── Escalado de costos fijos por población (KNOWN_ISSUES.md #4) ────────────
// Muchos costos fijos de este archivo (organismos, leyes, programas, LRD,
// contratación de candidatos, compra de afinidad mediática) estaban en USD
// fijo sin escalar con el tamaño del país. En un preset pequeño representaban
// un % desproporcionado del presupuesto; en uno grande, eran triviales.
//
// REFERENCE_POPULATION = 50M = población de 'estable_democratico', el primer
// preset y el único calibrado como "estable/desarrollado". Todo costo fijo
// declarado en BALANCE está calibrado asumiendo esa población: pasado por
// scaleByPopulation() con population=REFERENCE_POPULATION exacta, el costo
// vuelve sin cambios — por eso las funciones que llaman a scaleByPopulation
// pueden dejar `population` como parámetro opcional (default=REFERENCE_POPULATION)
// sin romper ningún test ni comportamiento existente.
//
// NOTA: BALANCE.md y KNOWN_ISSUES.md documentaban una referencia de 10M que no
// corresponde a ningún preset real (van de 25M a 80M) — corregido a 50M aquí.

/** Población de referencia contra la que están calibrados los costos fijos. */
export const REFERENCE_POPULATION = 50_000_000;

/**
 * Escala un costo fijo (USD/mes o USD único) proporcionalmente al tamaño del
 * país: baseline × (population / REFERENCE_POPULATION). Redondea al millar
 * más cercano para mantener cifras legibles en la UI ("M$ X.X").
 */
export function scaleByPopulation(
  baseline: number,
  population: number = REFERENCE_POPULATION,
): number {
  if (!population || population <= 0) return baseline;
  const scaled = baseline * (population / REFERENCE_POPULATION);
  return Math.round(scaled / 1000) * 1000;
}

export const BALANCE = {
  // ─── Economía ────────────────────────────────────────────────────────────
  // Ingresos fiscales = poblaciónActiva * ingresoPerCapita * tasaImpositiva

  /** Tasa impositiva base sobre ingresos (15%) */
  TAX_RATE_BASE: 0.15,

  /** Ingreso mensual per cápita base en USD */
  BASE_MONTHLY_INCOME_PER_CAPITA: 500,

  /** Fracción de la población que tributa (población activa) */
  ACTIVE_POPULATION_SHARE: 0.6,

  // ─── Política fiscal (Economía, Fase 1) ─────────────────────────────────
  // recaudación = poblaciónActiva × ingresoPerCápita × (TAX_RATE_BASE × mezcla + leyes) × factorEconómico
  //   mezcla         = Σ peso_i × rendimiento(tasa_i / neutral_i)       (IVA, renta, sociedades)
  //   rendimiento(x) = x × (1 − TAX_LAFFER × (x − 1))                   (subir la tasa erosiona la base)
  //   factorEconómico = (PIB × (1 − evasión) / referencia)^TAX_BASE_ELASTICITY
  // La referencia es la base del primer mes de la partida (Game.fiscalBaseReference): al empezar el
  // factor vale 1 y el equilibrio inicial (Issue 8) no cambia; después la recaudación sigue al PIB.

  /** Peso de cada impuesto en la recaudación con las tasas iniciales (suma 1) */
  TAX_MIX_SHARES: { iva: 0.4, impuestoRenta: 0.35, impuestoSociedades: 0.25 },

  /**
   * Erosión de la base al subir una tasa (curva de Laffer simplificada). Con 0,35 el máximo está en
   * ≈1,93 veces la tasa inicial (casi el tope de los sliders; la renta al 50 % ya lo pasa apenas) y
   * cada punto rinde menos que el anterior: subir el IVA de 16 % a 30 % (×1,9) recauda ×1,3 por ese
   * impuesto, no ×1,9.
   */
  TAX_LAFFER: 0.35,

  /** Elasticidad de la recaudación respecto de la base (PIB neto de evasión). 1 = proporcional */
  TAX_BASE_ELASTICITY: 1,

  /** Evasión fiscal = base + factor × corrupción global/100 − Agencia Tributaria, acotada */
  TAX_EVASION_BASE: 0.1,
  TAX_EVASION_CORRUPTION_FACTOR: 0.4,
  TAX_EVASION_MIN: 0.02,
  TAX_EVASION_MAX: 0.6,

  /**
   * Reducción máxima de evasión de una Agencia Tributaria (efectividad 100 y autonomía 100).
   * reducción = máx × efectividad/100 × (0,5 + autonomía/200): con 50/50 baja la evasión ≈5,6 pts.
   */
  TAX_AGENCY_MAX_EVASION_REDUCTION: 0.15,

  // ─── Deuda pública ──────────────────────────────────────────────────────
  // Si el tesoro cierra el mes en negativo, el faltante se cubre emitiendo deuda (el tesoro queda en 0).
  // La deuda paga intereses cada mes (gasto fijo):
  //   tasa anual = DEBT_BASE_ANNUAL_RATE + traspaso × (tasaInteres − 4,5)/100
  //              + diferencial según la calificación crediticia (RATING_SPREADS, Fase 3)
  // Con un superávit, lo que exceda DEBT_CASH_RESERVE_MONTHS meses de gasto amortiza deuda.

  DEBT_BASE_ANNUAL_RATE: 0.04,
  /** Fracción de la tasa de interés de referencia (sub-decisión) que se traslada a la deuda */
  DEBT_POLICY_RATE_PASSTHROUGH: 0.5,
  DEBT_MIN_ANNUAL_RATE: 0.01,
  /** Meses de gasto que se conservan en caja antes de amortizar deuda con el superávit */
  DEBT_CASH_RESERVE_MONTHS: 1,

  // ─── Riesgo país y crisis de deuda (Economía, Fase 3) ───────────────────
  // La calificación sale de un puntaje 0-100 (engine/rating.ts): 100 − penalizaciones por deuda/PIB, déficit,
  // inflación, carga de intereses, inestabilidad política, corrupción y pobreza (cada una con su peso máximo)
  // − memoria de un default reciente + bono de un Banco Central creíble. El puntaje se mueve con inercia
  // (las agencias bajan rápido y suben despacio). La letra fija el diferencial de la deuda y dispara eventos.

  /** Peso máximo (puntos de puntaje) de cada penalización */
  RATING_W_DEBT: 35,
  RATING_W_DEFICIT: 15,
  RATING_W_INFLATION: 25,
  RATING_W_BURDEN: 15,
  RATING_W_APPROVAL: 12,
  RATING_W_CORRUPTION: 20,
  RATING_W_POVERTY: 30,
  /** Riesgo estructural fijo de un mercado emergente: ningún país de la simulación llega a AAA sin esfuerzo */
  RATING_BASE_PENALTY: 8,
  /** Deuda/PIB sin penalización y con penalización máxima */
  RATING_DEBT_OK: 0.3,
  RATING_DEBT_MAX: 1.2,
  /** Déficit (% de la recaudación del mes) con penalización máxima */
  RATING_DEFICIT_MAX: 20,
  /** Inflación anual (%) sin penalización y con penalización máxima */
  RATING_INFLATION_OK: 5,
  RATING_INFLATION_MAX: 25,
  /** Carga de intereses (intereses / recaudación del mes) con penalización máxima */
  RATING_BURDEN_MAX: 0.3,
  /** Aprobación por debajo de la cual penaliza (máxima en 0) */
  RATING_APPROVAL_OK: 40,
  /** Corrupción global (%) sin penalización y con penalización máxima */
  RATING_CORRUPTION_OK: 10,
  RATING_CORRUPTION_MAX: 60,
  /** Pobreza (%) sin penalización y con penalización máxima */
  RATING_POVERTY_OK: 15,
  RATING_POVERTY_MAX: 55,
  /** Penalización máxima por un default reciente y meses que tarda en olvidarse */
  RATING_W_DEFAULT: 30,
  RATING_DEFAULT_MEMORY_MONTHS: 48,
  /** Bono máximo de un Banco Central con credibilidad máxima */
  RATING_CENTRAL_BANK_BONUS: 6,
  /** Fracción de la distancia al puntaje objetivo que se recorre por mes: bajando / subiendo */
  RATING_INERTIA_DOWN: 0.3,
  RATING_INERTIA_UP: 0.12,
  /** Puntaje mínimo de cada letra, de mayor a menor: AAA, AA, A, BBB, BB, B, CCC (debajo, D) */
  RATING_THRESHOLDS: [88, 80, 70, 60, 48, 36, 22] as const,
  /** Diferencial anual sobre la tasa base de la deuda, por letra */
  RATING_SPREADS: { AAA: 0, AA: 0.002, A: 0.005, BBB: 0.01, BB: 0.02, B: 0.035, CCC: 0.06, D: 0.09 } as const,

  /** Eventos de mercado: probabilidad mensual y puntaje por debajo del cual pueden ocurrir */
  RATING_EVENT_CAPITAL_FLIGHT_SCORE: 48,
  RATING_EVENT_CAPITAL_FLIGHT_PROB: 0.08,
  RATING_EVENT_ATTACK_SCORE: 36,
  RATING_EVENT_ATTACK_PROB: 0.06,
  /** Efectos por punto de severidad: inflación y costo por habitante (fuga de capitales) */
  RATING_CAPITAL_FLIGHT_INFLATION: 0.04,
  RATING_CAPITAL_FLIGHT_COST_PER_CAPITA: 0.08,
  /** Ataque especulativo: inflación, costo por habitante y puntaje de calificación que se pierde (a severidad 100) */
  RATING_ATTACK_INFLATION: 0.05,
  RATING_ATTACK_COST_PER_CAPITA: 0.05,
  RATING_ATTACK_SCORE_HIT: 12,

  /**
   * Crisis de deuda: se abre cuando no se pueden pagar los intereses con comodidad —
   * intereses / recaudación del mes ≥ DEBT_CRISIS_INTEREST_BURDEN, o deuda/PIB ≥ DEBT_CRISIS_DEBT_GDP.
   * El jugador elige austeridad o default; si no responde en DEBT_CRISIS_GRACE_MONTHS turnos, cae en default.
   */
  DEBT_CRISIS_INTEREST_BURDEN: 0.2,
  DEBT_CRISIS_DEBT_GDP: 1.5,
  DEBT_CRISIS_GRACE_MONTHS: 2,
  /** Meses sin nueva crisis tras resolver una (austeridad o default) */
  DEBT_CRISIS_COOLDOWN_MONTHS: 6,
  /** Austeridad: recorte relativo de todos los presupuestos ministeriales, golpe de aprobación y bono de puntaje */
  AUSTERITY_BUDGET_CUT: 0.2,
  AUSTERITY_APPROVAL_HIT: 8,
  AUSTERITY_SCORE_BONUS: 10,
  /** Default: quita de la deuda, puntaje al piso, cierre de mercados (meses), sanciones y golpes a la economía */
  DEFAULT_HAIRCUT: 0.4,
  DEFAULT_SCORE: 8,
  DEFAULT_MARKET_CLOSURE_MONTHS: 18,
  DEFAULT_SANCTIONS_MULTIPLIER: 1.5,
  DEFAULT_APPROVAL_HIT: 15,
  DEFAULT_INFLATION_SHOCK: 6,
  /** Peso por clase de los golpes de aprobación de la austeridad y el default */
  CRISIS_APPROVAL_CLASS_WEIGHT: { EXTREME_POVERTY: 1.4, POVERTY: 1.3, MIDDLE: 1.0, ELITE: 0.4 } as const,

  /**
   * Población con la que se calibraron los costos fijos en USD (programas,
   * hospitales, investigación, contratación, compra de afinidad). A esa
   * población el ingreso mensual es 0.6 × 500 × 0.15 × 10M = 450M, y estos
   * costos se escalan linealmente con la población (ver engine/cost-scale.ts)
   * para que pesen lo mismo respecto del ingreso en cualquier país.
   */
  COST_REFERENCE_POPULATION: 10_000_000,

  /**
   * Población de referencia de los costos de LEYES y ORGANISMOS (catálogo de
   * leyes, Contraloría sembrada, rango de presupuesto de organismos creables).
   * Estos valores se escribieron el 21-22/06/2026, cuando los presets sí se
   * aplicaban (25M-80M, ingreso mensual 1.125M-3.600M), no contra 10M. Se toma
   * 50M (preset "estable_democratico"; media de los presets ≈ 47M) como la
   * población para la que los valores del catálogo son "el costo real":
   *   ley mediana (400M/mes) ≈ 18% del ingreso mensual, la más cara (900M) ≈ 40%.
   * El costo se escala linealmente: costo = base × población / 50M, de modo que
   * pese lo mismo respecto del ingreso en cualquier país. Para reajustar la
   * dificultad fiscal de todas las leyes basta cambiar esta constante.
   */
  LAW_COST_REFERENCE_POPULATION: 50_000_000,

  /**
   * Rango del presupuesto mensual de un organismo creable, a la población de
   * referencia de leyes (se escala por población). El motor lo impone aunque el
   * cliente envíe otro valor: un presupuesto negativo sumaría dinero cada mes.
   */
  ORGANISM_BUDGET_MIN: 50_000_000,

  /** Presupuesto mensual de la Contraloría sembrada al crear la partida (a la población de referencia de leyes) */
  INITIAL_COMPTROLLER_BUDGET: 150_000_000,
  ORGANISM_BUDGET_MAX: 500_000_000,

  /** Personal de un organismo creable: valor por defecto y rango que el motor impone (entero) */
  ORGANISM_STAFF_DEFAULT: 10,
  ORGANISM_STAFF_MIN: 5,
  ORGANISM_STAFF_MAX: 50,

  /** Autonomía (0-100) con la que nace un organismo si el jugador no la elige */
  ORGANISM_AUTONOMY_DEFAULT: 50,

  // ─── Inflación y política monetaria (Economía, Fase 2) ──────────────────
  // La inflación es ANUAL (%) y tiene memoria: cada mes se acerca a su nivel de equilibrio
  //   equilibrio = INFLATION_TARGET + presiones × (1 + INFLATION_CRED_AMPLIFIER × (1 − credibilidad))
  //   inflación  = anterior + INFLATION_ADJUST × credibilidad × (equilibrio − anterior)   (+ shocks de eventos)
  // presiones (puntos anuales): déficit fiscal, emisión monetaria, tasa de interés y sub-decisiones.
  // Con poca credibilidad la inflación tarda en bajar y las presiones pesan más (expectativas sin ancla).

  /** Meta de inflación anual del Banco Central y nivel al que converge sin presiones */
  INFLATION_TARGET: 3,
  /** Fracción de la distancia al equilibrio que se recorre por mes con credibilidad 1 */
  INFLATION_ADJUST: 0.15,
  /** Cuánto amplifica la falta de credibilidad las presiones inflacionarias */
  INFLATION_CRED_AMPLIFIER: 1,
  /** Puntos de inflación anual de equilibrio por cada 1 % de déficit fiscal sobre la recaudación */
  INFLATION_DEFICIT_FACTOR: 0.3,
  /** Puntos de inflación anual de equilibrio por cada 1 % de la recaudación emitido como dinero */
  INFLATION_EMISSION_FACTOR: 1.5,
  /** Puntos de inflación anual de equilibrio que resta cada punto de tasa de interés sobre la neutral (4,5) */
  INFLATION_RATE_FACTOR: 0.5,

  /** Credibilidad monetaria sin Banco Central (o disuelto) y máxima posible */
  MONETARY_CRED_MIN: 0.3,
  MONETARY_CRED_MAX: 0.85,
  /** Autonomía mínima del Banco Central para fijar él la tasa y negarse a emitir */
  CB_AUTONOMY_THRESHOLD: 50,
  /** Tasa real neutral de la regla de Taylor: tasa = r* + inflación + TAYLOR_INFLATION_WEIGHT × (inflación − meta) */
  CB_NEUTRAL_REAL_RATE: 1.5,
  TAYLOR_INFLATION_WEIGHT: 0.5,
  /** Máximo que el Banco Central mueve la tasa en un mes (puntos) */
  CB_MAX_RATE_STEP: 1,

  /** Umbral de inflación para crisis económica */
  INFLATION_CRISIS_THRESHOLD: 15,

  /** Cuánto cae el PIB cuando hay crisis económica */
  GDP_CRISIS_PENALTY: 5,

  // ─── Presupuestos ────────────────────────────────────────────────────────

  /** Presupuesto mínimo por ministerio (%) */
  MIN_BUDGET_PERCENT: 2,

  /** Presupuesto máximo por ministerio (%) */
  MAX_BUDGET_PERCENT: 40,

  /** Salario base mensual de un ministro en USD */
  BASE_SALARY_PER_MINISTER: 5000,

  // ─── Eficiencia ministerial ──────────────────────────────────────────────
  // eficiencia = (1 - corrupcion/100) * (skillMinistro/100) * 100
  // Representa calidad de gestion pura (0-100), independiente del presupuesto.
  // El impacto real en indicadores se obtiene con:
  //   impact = eficiencia * (1 − exp(−budgetPercent / 12))
  //   Curva no-lineal de presupuesto: rendimientos decrecientes.
  //   5% budget → ~34% factor, 20% → ~81%, 40% → ~96%.

  // ─── Corrupción ──────────────────────────────────────────────────────────

  /** Incremento base mensual de corrupción individual (sin controles) */
  CORRUPTION_BASE_INCREASE: 1.5,

  /** Factor de corrupción por presupuesto grande (>20% del total) */
  CORRUPTION_BUDGET_FACTOR: 0.1,

  /**
   * Reducción mensual de corrupción por Contraloría activa, a efectividad 100: resta este valor × efectividad/100.
   * Calibrada para que la Contraloría con la que nace cada partida (efectividad 40) compense exactamente
   * CORRUPTION_BASE_INCREASE (40 % × 3,75 = 1,5): un jugador pasivo mantiene su corrupción, su eficiencia y su PIB.
   * Con 3 la corrupción subía +0,3/mes, la eficiencia de los ministerios bajaba ~0,2/mes y el PIB caía ~8 % en 24 meses
   * (KNOWN_ISSUES #27). Disolver la Contraloría devuelve la subida de +1,5/mes.
   */
  COMPTROLLER_CORRUPTION_REDUCTION: 3.75,

  /** Reducción mensual de corrupción por Fiscalía Anticorrupción activa (base) */
  ANTICORRUPTION_CORRUPTION_REDUCTION: 2,

  /** Efecto disuasivo: reducción extra si hay casos judiciales en curso */
  CORRUPTION_DETERRENCE_BY_CASES: 0.5,

  /** Umbral de corrupción individual para abrir caso automático */
  CORRUPTION_AUTO_CASE_THRESHOLD: 60,

  // ─── Indicadores sociales ────────────────────────────────────────────────
  // Recalibrados para el nuevo rango de impacto (10-75 puntos reales)
  // Cada factor multiplica el impact (eficiencia × budgetFactor no-lineal)

  /** Pobreza: impacto de Desarrollo Social (por cada punto de impact) */
  POVERTY_SOCIAL_DEV_FACTOR: -0.50,

  /** Pobreza base (sin intervencion estatal) */
  POVERTY_BASE: 43,

  /** Pobreza: impacto del desempleo (por cada 1% de desempleo) */
  POVERTY_UNEMPLOYMENT_FACTOR: 0.5,

  /** Pobreza: impacto de inflacion (por cada 1% de inflacion) */
  POVERTY_INFLATION_FACTOR: 0.3,

  /** Desempleo: impacto de Economia (por cada punto de impact) */
  UNEMPLOYMENT_ECONOMY_FACTOR: -0.26,

  /** Desempleo base (sin intervencion) */
  UNEMPLOYMENT_BASE: 25,

  /** Salud/enfermos: impacto de Salud (por cada punto de impact) */
  SICK_HEALTH_FACTOR: -0.34,

  /** Salud/enfermos base */
  SICK_BASE: 28,

  /** Seguridad alimentaria: impacto de Agricultura (por cada punto de impact) */
  FOOD_AGRICULTURE_FACTOR: 0.35,

  /** Seguridad alimentaria base */
  FOOD_BASE: 54,

  /** Crimen: impacto de Seguridad (por cada punto de impact) */
  CRIME_SECURITY_FACTOR: -0.35,

  /** Crimen: impacto de pobreza */
  CRIME_POVERTY_FACTOR: 0.3,

  /** Crimen: impacto de desempleo */
  CRIME_UNEMPLOYMENT_FACTOR: 0.4,

  /** Crimen base */
  CRIME_BASE: 29,

  /** Educacion: impacto de Educacion (por cada punto de impact) */
  EDUCATION_EDU_FACTOR: 0.42,

  /** Educacion base */
  EDUCATION_BASE: 34,

  /** Gini: impacto de impuesto progresivo */
  GINI_PROGRESSIVE_TAX_FACTOR: -2,

  /** Gini: impacto de liberalización económica */
  GINI_LIBERALIZATION_FACTOR: 3,

  /** Gini base */
  GINI_BASE: 42,

  // ─── Aprobación ──────────────────────────────────────────────────────────

  /** Peso de indicadores en aprobación general */
  APPROVAL_INDICATOR_WEIGHT: 0.3,

  /** Peso de corrupción en aprobación (inverso) */
  APPROVAL_CORRUPTION_WEIGHT: 0.2,

  /**
   * Puntos de aprobación que quita un evento negativo por punto de severidad (0-100), antes de
   * multiplicar por su peso en la clase (EVENT_CLASS_IMPACT). Antes el motor aplicaba además un ×10
   * oculto (0,1 × 10 = 1 punto por punto de severidad): una protesta de severidad 36 bajaba 58 puntos
   * a la clase pobre y un desastre moderado disparaba un golpe de estado (KNOWN_ISSUES #24).
   */
  APPROVAL_EVENT_WEIGHT: 0.2,

  /** Un evento positivo (descubrimiento, avance médico) suma esta fracción de lo que restaría uno negativo */
  APPROVAL_EVENT_POSITIVE_FACTOR: 0.5,

  /** Tope de lo que los eventos del mes pueden quitar / sumar a la aprobación de una clase */
  APPROVAL_EVENT_MAX_PENALTY: 25,
  APPROVAL_EVENT_MAX_BONUS: 10,

  /** Aprobación base (sin modificadores) */
  APPROVAL_BASE: 50,

  /**
   * Inercia de la aprobación: fracción de la distancia entre la aprobación de la clase y su valor
   * "objetivo" (lo que dicen hoy las condiciones, calculateApprovalByClass) que se recorre cada mes.
   *   aprobación(t) = aprobación(t−1) + APPROVAL_INERTIA × (objetivo − aprobación(t−1))
   * Un mes malo aislado mueve la aprobación ~1/3 de lo que bajó el objetivo y se recupera en pocos meses;
   * una situación sostenida sí la arrastra (≈90 % del camino en 5 meses). Antes la aprobación era
   * el objetivo de ese mes, sin memoria: un solo evento grave podía disparar un golpe de estado.
   * Rige para la aprobación que ven el jugador, el fin de partida y las elecciones.
   */
  APPROVAL_INERTIA: 0.35,

  // ─── Régimen ─────────────────────────────────────────────────────────────

  /** Umbrales para clasificación de régimen */
  REGIME_FULL_DEMOCRACY: 70,
  REGIME_DEFECTIVE_DEMOCRACY: 55,
  REGIME_HYBRID: 35,
  REGIME_AUTHORITARIAN: 20,

  /** Pesos especiales para democracia plena */
  REGIME_CRITICAL_METRICS: ["pressFreedom", "judicialIndependence", "politicalPluralism"] as const,

  /** Cuánto afecta censurar un medio */
  REGIME_CENSOR_PRESS_PENALTY: -15,
  REGIME_CENSOR_POWER_BONUS: 5,

  /** Efectos de acciones en métricas de régimen */
  REGIME_NOMBRAR_JUECES_AFINES: { judicial: -10, powerConcentration: 5 },
  REGIME_DISOLVER_CONGRESO: { pluralism: -30, powerConcentration: 25 },
  REGIME_ESTADO_EMERGENCIA_MENSUAL: { civilLiberties: -10 },
  REGIME_COMPRAR_VOTOS: { transparency: -15 },
  REGIME_LEY_TRANSPARENCIA: { transparency: 20 },
  REGIME_CONTRALORIA_AUTONOMA: { transparency: 15, judicial: 5 },
  REGIME_DEFENSORIA_AUTONOMA: { civilLiberties: 15 },
  REGIME_ELECCIONES_LIMPIAS: { pluralism: 10 },
  REGIME_SUBORDINAR_GENERALES: { militarySubordination: 10 },
  REGIME_MILITARES_COMO_MINISTROS: { militarySubordination: -10 },

  /** Nombrar todos los directores de un ministerio sin proceso transparente */
  REGIME_DIRECTORES_AFINES: { transparency: -3, judicialIndependence: -3 },

  // ─── Eventos ─────────────────────────────────────────────────────────────

  /** Probabilidades base mensuales (se multiplican por severity ratio) */
  EVENT_EPIDEMIC_PROB: 0.08,
  EVENT_SCANDAL_PROB: 0.06,
  EVENT_PROTEST_PROB: 0.08,
  EVENT_CRIME_SURGE_PROB: 0.07,
  EVENT_COUP_PROB: 0.05,
  EVENT_DISASTER_PROB: 0.03,

  /** Umbrales para disparar eventos */
  EVENT_EPIDEMIC_HEALTH_THRESHOLD: 55,
  EVENT_SCANDAL_CORRUPTION_THRESHOLD: 40,
  EVENT_PROTEST_POVERTY_THRESHOLD: 50,
  EVENT_PROTEST_APPROVAL_THRESHOLD: 20,
  EVENT_CRIME_SURGE_THRESHOLD: 65,
  EVENT_COUP_APPROVAL_THRESHOLD: 25,
  EVENT_ECONOMIC_CRISIS_INFLATION: 15,
  // Efectos de la crisis económica por punto de severidad (0-100). Antes era severidad × población × 5
  // de costo y +severidad de inflación: con la inflación real (Fase 2) eso hundía cualquier partida.
  /**
   * Severidad = BASE + (inflación − umbral) × POR_PUNTO, máx. 100: con 15 % de inflación es 30 y llega a
   * 100 con ~32 %. Antes era inflación × 5 (100 desde 20 %) y cada crisis hundía la aprobación del mes.
   */
  EVENT_ECONOMIC_CRISIS_BASE_SEVERITY: 30,
  EVENT_ECONOMIC_CRISIS_SEVERITY_PER_POINT: 4,
  /** Puntos de inflación anual que suma la crisis por punto de severidad (máx. +5: no se realimenta) */
  EVENT_ECONOMIC_CRISIS_INFLATION_SHOCK: 0.05,
  /** Costo para el tesoro por habitante y punto de severidad */
  EVENT_ECONOMIC_CRISIS_COST_PER_CAPITA: 0.5,
  /** Puntos de desempleo por punto de severidad */
  EVENT_ECONOMIC_CRISIS_UNEMPLOYMENT: 0.05,

  // ─── Choques de los eventos sobre los indicadores (Issue 25) ─────────────
  // Antes los deltas de los eventos se sumaban al estado en el paso 11b, pero el snapshot y el paso 8 del
  // mes siguiente recalculaban los indicadores desde su fórmula y el delta se perdía. Ahora cada evento
  // suma un "choque" a su indicador que persiste y se disipa (como la inflación, que ya tenía memoria):
  //   indicador = fórmula + choque;   choque(t+1) = choque(t) × EVENT_SHOCK_RETENTION + nuevos choques
  /** Fracción del choque que sigue vigente al mes siguiente (0,7 → vida media ≈ 2 meses) */
  EVENT_SHOCK_RETENTION: 0.7,
  /** Tope del choque acumulado de un indicador, en puntos (± este valor) */
  EVENT_SHOCK_MAX: 25,
  /** Puntos de choque por punto de severidad: crimen en una protesta y en una ola de criminalidad, alimentación en un desastre, enfermos en una epidemia */
  EVENT_PROTEST_CRIME: 0.03,
  EVENT_CRIME_SURGE_CRIME: 0.1,
  EVENT_DISASTER_FOOD: 0.15,
  EVENT_EPIDEMIC_SICK: 0.1,

  // ─── Resto de efectos de los eventos (Issue 26) ──────────────────────────
  // Estos efectos se declaraban en effectsApplied pero ningún código los leía. Ahora cada uno tiene destino:
  //   PIB (choque gdpPct, % del PIB), eficiencia de Salud/Seguridad (choques), corrupción y reputación de
  //   funcionarios, subordinación militar y libertades civiles (métricas de régimen) y aprobación.
  /** Puntos de % del PIB que quita por punto de severidad: protesta (interrupción económica) y desastre (infraestructura dañada). La crisis económica usa GDP_CRISIS_PENALTY */
  EVENT_PROTEST_GDP: 0.01,
  EVENT_DISASTER_GDP: 0.03,
  /** Puntos de eficiencia ministerial que quita por punto de severidad: epidemia → Salud, ola de criminalidad → Seguridad */
  EVENT_EPIDEMIC_HEALTH_EFFICIENCY: 0.1,
  EVENT_CRIME_SURGE_SECURITY_EFFICIENCY: 0.1,
  /** Escándalo: puntos de corrupción que suma a cada funcionario activo y reputación que pierden los más corruptos, por punto de severidad */
  EVENT_SCANDAL_CORRUPTION: 0.02,
  EVENT_SCANDAL_REPUTATION: 0.1,
  /** Cuántos funcionarios (los más corruptos) quedan expuestos por un escándalo */
  EVENT_SCANDAL_EXPOSED_OFFICIALS: 3,
  /** Intento de golpe: puntos que quita por punto de severidad a la subordinación militar y a las libertades civiles, y multiplicador de su impacto en la aprobación */
  EVENT_COUP_MILITARY_SUBORDINATION: 0.15,
  EVENT_COUP_CIVIL_LIBERTIES: 0.1,
  EVENT_COUP_APPROVAL_MULT: 2,

  /** Multiplicadores de impacto de eventos por clase social.
   *  Epidemias, desastres y protestas golpean más a clases bajas (menos recursos).
   *  Escándalos, golpes y crisis criminal golpean más a clases medias/altas
   *  (más informadas y políticamente activas). */
  EVENT_CLASS_IMPACT: {
    EPIDEMIC:       { EXTREME_POVERTY: 1.5, POVERTY: 1.3, MIDDLE: 0.7, ELITE: 0.3 },
    PROTEST:        { EXTREME_POVERTY: 1.6, POVERTY: 1.6, MIDDLE: 0.6, ELITE: 0.2 },
    SCANDAL:        { EXTREME_POVERTY: 0.4, POVERTY: 0.5, MIDDLE: 1.2, ELITE: 1.3 },
    CRIME_SURGE:    { EXTREME_POVERTY: 0.5, POVERTY: 0.8, MIDDLE: 1.3, ELITE: 0.7 },
    COUP_ATTEMPT:   { EXTREME_POVERTY: 0.3, POVERTY: 0.5, MIDDLE: 1.3, ELITE: 1.4 },
    DISASTER:       { EXTREME_POVERTY: 1.5, POVERTY: 1.3, MIDDLE: 0.7, ELITE: 0.3 },
    ECONOMIC_CRISIS:{ EXTREME_POVERTY: 0.7, POVERTY: 1.0, MIDDLE: 1.4, ELITE: 0.6 },
    // Crisis sanitarias: golpean más a quienes dependen de la salud pública
    DISEASE_OUTBREAK:   { EXTREME_POVERTY: 1.5, POVERTY: 1.3, MIDDLE: 0.7, ELITE: 0.3 },
    HOSPITAL_COLLAPSE:  { EXTREME_POVERTY: 1.5, POVERTY: 1.3, MIDDLE: 0.8, ELITE: 0.3 },
    MEDICATION_SHORTAGE:{ EXTREME_POVERTY: 1.3, POVERTY: 1.2, MIDDLE: 0.9, ELITE: 0.4 },
    // Escándalo de mala praxis y filtraciones: como un escándalo
    MALPRACTICE_SCANDAL:{ EXTREME_POVERTY: 0.4, POVERTY: 0.5, MIDDLE: 1.2, ELITE: 1.3 },
    LEAK:               { EXTREME_POVERTY: 0.4, POVERTY: 0.5, MIDDLE: 1.2, ELITE: 1.3 },
    // Eventos de mercado: golpean sobre todo a quienes tienen ahorros y empleo formal
    CAPITAL_FLIGHT:     { EXTREME_POVERTY: 0.6, POVERTY: 0.9, MIDDLE: 1.3, ELITE: 1.0 },
    SPECULATIVE_ATTACK: { EXTREME_POVERTY: 0.6, POVERTY: 0.9, MIDDLE: 1.3, ELITE: 1.0 },
  } as const,

  // ─── Medios ──────────────────────────────────────────────────────────────

  /** Sentimiento base de cobertura (sin sesgo) */
  MEDIA_BASE_SENTIMENT: 0,

  /** Factor de sesgo por afinidad gubernamental */
  MEDIA_AFFINITY_SENTIMENT_FACTOR: 0.01,

  /** Bonificación a libertad de prensa al restaurar un medio previamente censurado */
  MEDIA_RESTORE_PRESS_FREEDOM_BONUS: 10,

  /** Penalización a concentración de poder al restaurar un medio */
  MEDIA_RESTORE_POWER_CONCENTRATION_PENALTY: -3,

  /** Costo BASE en tesorería de comprar afinidad de un medio (se escala por población) */
  MEDIA_BUY_AFFINITY_COST: 5_000_000,

  /** Cantidad de puntos de afinidad ganados al comprar un medio */
  MEDIA_BUY_AFFINITY_AMOUNT: 15,

  /** Penalización a transparencia por comprar afinidad de un medio */
  MEDIA_BUY_AFFINITY_TRANSPARENCY_PENALTY: -8,

  /** Impacto máximo en aprobación por editorial de opinión */
  MEDIA_EDITORIAL_MAX_IMPACT: 2,

  /** Peso de los indicadores en el sentimiento editorial */
  MEDIA_EDITORIAL_APPROVAL_WEIGHT: 0.4,
  MEDIA_EDITORIAL_ECONOMY_WEIGHT: 0.3,
  MEDIA_EDITORIAL_CORRUPTION_WEIGHT: 0.3,

  /** Probabilidad mensual de reportaje de investigación por medio opositor */
  MEDIA_INVESTIGATIVE_PROB: 0.06,

  /** Umbral de corrupción global para que surjan reportajes de investigación */
  MEDIA_INVESTIGATIVE_CORRUPTION_THRESHOLD: 40,

  /** Umbral de libertad de prensa para que surjan reportajes de investigación */
  MEDIA_INVESTIGATIVE_PRESS_FREEDOM_THRESHOLD: 50,

  /** Reducción de reputación del funcionario expuesto */
  MEDIA_INVESTIGATIVE_REPUTATION_HIT: 15,

  /** Bonus de credibilidad para el medio que publica el reportaje */
  MEDIA_INVESTIGATIVE_CREDIBILITY_BONUS: 5,

  /** Probabilidad de que el reportaje dispare apertura automática de caso */
  MEDIA_INVESTIGATIVE_CASE_PROB: 0.4,

  // ─── Justicia ────────────────────────────────────────────────────────────

  /** Meses por fase judicial */
  JUSTICE_INVESTIGATION_MIN_MONTHS: 3,
  JUSTICE_INVESTIGATION_MAX_MONTHS: 8,
  JUSTICE_TRIAL_MIN_MONTHS: 2,
  JUSTICE_TRIAL_MAX_MONTHS: 6,

  /** Probabilidad mensual de abrir caso automático cuando corrupción > threshold */
  JUSTICE_AUTO_CASE_MONTHLY_PROB: 0.04,

  // ─── Senado ──────────────────────────────────────────────────────────────

  /** Ciclo electoral en años (F2.2: ya estaba declarada, nunca conectada) */
  SENATE_ELECTION_CYCLE_YEARS: 4,

  /** Peso de la afinidad ideológica en el voto */
  SENATE_IDEOLOGY_WEIGHT: 0.6,

  /** Peso de la lealtad al partido en el voto */
  SENATE_PARTY_LOYALTY_WEIGHT: 0.25,

  /** Peso de la aprobación del gobierno en el voto */
  SENATE_APPROVAL_WEIGHT: 0.15,

  // ─── Elecciones legislativas (F2.2, SPEC §4.2) ────────────────────────────
  // recomposeLegislature (legislative-elections.ts) cada
  // SENATE_ELECTION_CYCLE_YEARS: nueva popularidad por partido, bancas
  // reasignadas por metodo de resto mayor (preserva el total fijo de cada
  // camara), senadores individuales regenerados proporcionalmente.

  /** Cuanto se mueve la popularidad del oficialista por cada punto de
   *  aprobacion sobre/bajo 50. La oposicion se mueve al reves, repartido
   *  entre los partidos opositores. */
  ELECTION_APPROVAL_SWING_FACTOR: 0.3,

  /** Swing aleatorio por partido (±puntos de popularidad), independiente
   *  de la aprobacion — las elecciones no son 100% predecibles. */
  ELECTION_RANDOM_SWING_MAGNITUDE: 4,

  // ─── Movilidad social ─────────────────────────────────────────────────────

  /** Factor de educación en la movilidad social (por cada punto sobre 50) */
  SOCIAL_MOBILITY_EDUCATION_FACTOR: 0.02,

  /** Factor de crecimiento económico en la movilidad social (por cada 1% de crecimiento del PIB) */
  SOCIAL_MOBILITY_GDP_FACTOR: 0.01,

  // ─── Régimen: regeneración gradual ────────────────────────────────────────

  /** Tasa mensual de regeneración hacia el baseline (puntos por mes) */
  REGIME_REGENERATION_RATE: 0.5,

  /** Valores baseline hacia los que tienden las métricas sin intervención */
  REGIME_BASELINE: {
    powerConcentration: 30,
    pressFreedom: 70,
    judicialIndependence: 60,
    politicalPluralism: 70,
    civilLiberties: 70,
    transparency: 50,
    militarySubordination: 60,
  } as const,

  /** Keys del effectsJson de leyes que impactan métricas de régimen */
  REGIME_LAW_EFFECT_KEYS: [
    "transparency",
    "pressFreedom",
    "judicialIndependence",
    "politicalPluralism",
    "civilLiberties",
    "powerConcentration",
    "militarySubordination",
  ] as const,

  // ─── Protestas por clase social ───────────────────────────────────────────

  /** Umbral de aprobación por debajo del cual una clase puede protestar */
  PROTEST_CLASS_APPROVAL_THRESHOLD: 20,

  /** Umbral de porcentaje poblacional mínimo para que una protesta de clase sea masiva */
  PROTEST_CLASS_POPULATION_THRESHOLD: 25,

  /** Probabilidad base mensual de protesta cuando se cumplen condiciones por clase */
  PROTEST_CLASS_PROB: 0.10,

  // ─── Población ───────────────────────────────────────────────────────────

  /** Crecimiento poblacional mensual base */
  POPULATION_GROWTH_RATE: 0.001, // 0.1% mensual ≈ 1.2% anual

  /** Tasa de mortalidad base mensual */
  POPULATION_DEATH_RATE: 0.0006,

  // ─── Candidatos ──────────────────────────────────────────────────────────

  /** Bonus de skill por nivel educativo (multiplicado por educationLevel/100) */
  CANDIDATE_EDUCATION_SKILL_BONUS: 20,

  /** Reduccion de corrupcion inicial por transparencia */
  CANDIDATE_TRANSPARENCY_REDUCTION: 10,

  /** Meses antes de que un candidato expire */
  CANDIDATE_EXPIRATION_MONTHS: 6,

  /** Costo base de contratar un candidato (se escala por población) */
  CANDIDATE_HIRE_COST_BASE: 200_000,

  /** Costo extra por cada oficial ACTIVE del mismo rol existente (se escala por población) */
  CANDIDATE_HIRE_COST_PER_SAME_ROLE: 50_000,

  // ─── Organismos ──────────────────────────────────────────────────────────

  /** Presupuesto mensual inicial de la Contraloría General, sembrado al crear
   *  partida (seed-game.ts). Fiscalía Anticorrupción e Inteligencia no tienen
   *  costo fijo: el jugador los crea con un slider libre (create-organism.tsx). */
  COMPTROLLER_INITIAL_BUDGET: 150_000_000,

  // ─── IA ────────────────────────────────────────────────────────────────

  /** Feature flag maestro: si es false, no se muestra ni ejecuta nada de IA */
  AI_ENABLED: true,
  /** Máximo de tokens en la respuesta narrativa de eventos */
  AI_EVENT_MAX_TOKENS: 350,
  /** Máximo de tokens en la respuesta narrativa de coberturas */
  AI_COVERAGE_MAX_TOKENS: 500,
  /** Máximo de tokens en la respuesta del asesor de gobierno */
  AI_ADVISOR_MAX_TOKENS: 800,
  /** Temperatura para generación (0 = determinista, 1 = creativo) */
  AI_TEMPERATURE: 0.7,
  /** Timeout de API call en ms */
  AI_TIMEOUT_MS: 20000,

  // ─── Golpe de estado ─────────────────────────────────────────────────────
  // Formula multifactor: riesgo = BASE + pesos * factores - pesos_defensa * impact
  // Golpe se ejecuta si riesgo > 50.

  /** Riesgo base de golpe (%) */
  COUP_BASE_RISK: 5,

  /** Peso de subordinacion militar: (100 - militarySubordination) * peso */
  COUP_MILITARY_SUBORDINATION_WEIGHT: 0.32,

  /** Peso de aprobacion: (100 - approval) * peso */
  COUP_APPROVAL_WEIGHT: 0.28,

  /** Peso de corrupcion: corruption * peso */
  COUP_CORRUPTION_WEIGHT: 0.22,

  /** Peso de defensa: defenseImpact * peso (resta del riesgo) */
  COUP_DEFENSE_WEIGHT: 0.15,

  /** Peso de inteligencia: intelEffectiveness * peso (resta del riesgo) */
  COUP_INTELLIGENCE_WEIGHT: 0.10,

  // ─── Esperanza de Vida ───────────────────────────────────────────────────
  // lifeExpectancy = LE_BASE
  //   − LE_SICK_FACTOR × sickRate
  //   − LE_CRIME_FACTOR × crimeRate
  //   − LE_POVERTY_FACTOR × povertyRate
  //   + LE_FOOD_FACTOR × foodSecurity
  //   + LE_GDP_FACTOR × (gdpPerCapita / 1000)
  // Rangos calibrados: colapsado ~53, default ~68, desarrollado ~84.
  // Ver tabla de calibracion en AGENTS.md o commit de la Sesion Salud-1.

  /** Base asintotica de esperanza de vida con todo perfecto */
  LE_BASE: 78,

  /**
   * Factor de sickRate: cada 1% extra de enfermos quita 0.12 anios.
   * Era 0.28 (calibrado con sickRate ≈ 20 %, penalización ≈ 5,6 años). Desde el modelo de
   * 14 enfermedades (Salud-2) el sickRate de una partida normal ronda 45–50 %; 0.12 deja la
   * penalización en ≈ 5,5–6 años (la calibración original) y sigue premiando una buena
   * política sanitaria (sickRate 57 % → 35 % ≙ 6,8 → 4,2 años).
   */
  LE_SICK_FACTOR: 0.12,

  /** Factor de crimeRate: cada 1% extra de crimen quita 0.14 anios */
  LE_CRIME_FACTOR: 0.14,

  /** Factor de povertyRate: cada 1% extra de pobreza quita 0.12 anios */
  LE_POVERTY_FACTOR: 0.12,

  /** Factor de foodSecurity: cada 1% extra de seg. alimentaria suma 0.09 anios */
  LE_FOOD_FACTOR: 0.09,

  /** Factor de gdpPerCapita: cada $1000 extra de PIB per capita anual suma 0.40 anios */
  LE_GDP_FACTOR: 0.40,

  /** Minimo absoluto de esperanza de vida (estado fallido extremo) */
  LE_CLAMP_MIN: 48,

  /** Maximo absoluto de esperanza de vida (pais desarrollado optimo) */
  LE_CLAMP_MAX: 85,

  // ─── Balance de recursos entre ministerios ─────────────────────────────────

  /** Tasa mensual de decaimiento del excedente (1.5%) */
  RESOURCE_DECAY_RATE: 0.015,

  /** Cap maximo del bonus por excedente de recursos (multiplicador) */
  RESOURCE_SURPLUS_BONUS_CAP: 0.2,

  /** Floor de eficiencia por recursos: la eficiencia nunca cae por debajo de esto */
  RESOURCE_EFFICIENCY_FLOOR: 0.3,

  // ─── Salud regional ─────────────────────────────────────────────────────
  // Cobertura: coverage_i = min(1.0, (beds / (population * sickRate * 0.01)) * (1 - accessModifier))
  // Demanda de camas = población región × sickRate × HOSPITALIZATION_SHARE (engine/hospital-capacity.ts)
  // Saturación: cuando la demanda supera las camas, mortalidad se multiplica hasta x3.0
  // mortalityMultiplier = 1 + min(2.0, (demanda − camas) / camas / 3)

  /**
   * Población para la que se escribieron las camas de generateRegions (3.800 para
   * "estable_democratico", 1.020 para "post_conflicto"). Al crear una partida las
   * camas se multiplican por población / esta referencia, y las que añade cada
   * hospital construido también, para que la red crezca con el país.
   */
  HEALTH_NETWORK_REFERENCE_POPULATION: 10_000_000,

  /**
   * Fracción de los enfermos que ocupa una cama a la vez (demanda de camas =
   * población de la región × sickRate × esta fracción). Las camas del juego son una
   * unidad abstracta, ~160 veces menor que la realidad, así que NO es el ~8%
   * hospitalario real (con el 8% la saturación era de 50× a 1.600× el umbral incluso
   * a 10M y el colapso hospitalario se disparaba siempre). Se calibró para que con
   * sickRate ≈ 49% (el de una partida nueva con el modelo de enfermedades, Issue 11) la saturación de cada región del
   * preset sea: estable_democratico 0,3-1,2 (sin colapso al empezar), pobre/crisis
   * 1,4-3,2 en las regiones rurales y post_conflicto hasta 10 en las más pobres.
   */
  HOSPITALIZATION_SHARE: 0.00042,

  /** Base de cobertura por instalacion: cuantas personas cubre 1 bed */
  HEALTH_BED_COVERAGE_PER_PERSON: 0.002,

  /** Peso de la cobertura primaria en la reduccion de sickRate */
  HEALTH_PRIMARY_WEIGHT: 0.5,

  /** Peso de la cobertura secundaria en la reduccion de sickRate */
  HEALTH_SECONDARY_WEIGHT: 0.3,

  /** Peso de la cobertura terciaria en la reduccion de sickRate */
  HEALTH_TERTIARY_WEIGHT: 0.2,

  /** Cap maximo del multiplicador de mortalidad por saturacion */
  HEALTH_SATURATION_MORTALITY_CAP: 3.0,

  /** Factor de saturacion en el calculo de LE: cada punto de mortalidad extra quita estos anios */
  LE_SATURATION_FACTOR: 0.10,

  // ─── Enfermedades ───────────────────────────────────────────────────────
  // Cada enfermedad tiene prevalencia que evoluciona segun el sistema sanitario.
  // sickRate = 1 - Π(1 - prev_i)  (probabilidad de union, para display)
  // diseaseMortality = Σ(prev_i * mortalityRate_i)  (aditiva, para el motor)

  /**
   * Eficiencia de Salud con la que se siembra la prevalencia inicial de cada
   * enfermedad: es la eficiencia con la que nacen todos los ministerios (55).
   * Sembrar en el equilibrio (en vez de en 0) evita que el sickRate "suba" ~3 pts/mes
   * durante años solo por haber arrancado desde cero.
   */
  DISEASE_SEED_HEALTH_EFFICIENCY: 55,

  /** Factor de diseaseMortality en LE: 0.04 anos por punto de mortalidad por enfermedad */
  LE_DISEASE_FACTOR: 0.04,

  /** Umbrales de cobertura sanitaria para reducir prevalencia: 100 = maxima cobertura */
  DISEASE_COVERAGE_MAX: 100,
  /** Multiplicador del contagio de transmisibles: contagionRate × (1 − coverage) × N */
  CONTAGION_MULTIPLIER: 5,

  // ─── Programas operativos (Salud-3A Capa D) ──────────────────────────────
  // Programas persistentes lanzables por el Ministro (sin aprobacion del Senado).
  // Costo mensual descontado del tesoro automaticamente.
  // Costos calibrados contra pais de COST_REFERENCE_POPULATION (10M, presupuesto
  // Salud 63M/mes): 3 programas simultaneos ≈ 12% del presupuesto Salud;
  // + terciario ≈ 25%. Son costos BASE: el motor los escala por poblacion
  // con scaleCost() antes de cobrarlos o mostrarlos.

  /** Costo mensual: campaña de vacunacion por enfermedad especifica */
  PROGRAM_VACCINATION_COST: 2_000_000,

  /** Costo mensual: programa de prevencion / educacion sanitaria */
  PROGRAM_PREVENTION_COST: 3_000_000,

  /** Costo mensual: programa de salud mental */
  PROGRAM_MENTAL_HEALTH_COST: 2_500_000,

  /** Reduccion de prevalencia por mes (puntos-porcentaje) */
  VACCINATION_PREVALENCE_DECAY: 0.8,
  PREVENTION_PREVALENCE_DECAY: 0.15,
  MENTAL_HEALTH_PREVALENCE_DECAY: 0.5,

  /** Minimo alcanzable como fraccion de prevalenceBase mientras el programa está activo */
  VACCINATION_MIN_RATIO: 0.10,
  PREVENTION_MIN_RATIO: 0.90,
  MENTAL_HEALTH_MIN_RATIO: 0.20,

  /** Recuperacion hacia prevalenceBase al desactivar (pp/mes) */
  VACCINATION_RECOVERY_RATE: 0.4,
  PREVENTION_RECOVERY_RATE: 0.2,
  MENTAL_HEALTH_RECOVERY_RATE: 0.3,

  /** Bonus mensual de aprobacion del programa de salud mental (mientras activo) */
  MENTAL_HEALTH_APPROVAL_BONUS: {
    EXTREME_POVERTY: 0,
    POVERTY: 3,
    MIDDLE: 2,
    ELITE: 0,
  } as const,

  // ─── construccion de hospitales (LRD) y investigacion ────────────────────

  /** Costo mensual de construccion por nivel de hospital */
  HOSPITAL_COSTS: {
    primary: 3_000_000,
    secondary: 6_000_000,
    tertiary: 8_000_000,
  } as const,

  /** Duracion en meses de construccion por nivel de hospital */
  HOSPITAL_DURATIONS: {
    primary: 12,
    secondary: 18,
    tertiary: 24,
  } as const,

  /** Camas y facilities anadidas al completar construccion por nivel */
  HOSPITAL_BEDS_ADDED: {
    primary: 150,
    secondary: 200,
    tertiary: 300,
  } as const,

  HOSPITAL_FACILITIES_ADDED: {
    primary: 1,
    secondary: 1,
    tertiary: 1,
  } as const,

  /** Costo mensual de la investigacion en enfermedades locales (LRD) */
  MEDICAL_RESEARCH_COST: 6_000_000,

  /** Duracion de la investigacion en meses */
  MEDICAL_RESEARCH_DURATION: 48,

  /** Reduccion de mortalityRate al completar investigacion si ya tenia vacuna */
  MEDICAL_RESEARCH_MORTALITY_REDUCTION: 0.5,

  // ─── Produccion de profesionales medicos (Salud-3A Capa E) ────────────────
  // output_mensual = (edu.budget/100) × (edu.efficiency/100) × population × FACTOR
  // Calibrado: pais promedio (16% / 60% eff / red 3.800 beds) → +20% superavit.
  // demanda_mensual = totalBeds_nacional × MEDICS_PER_BED

  /** Factor de conversion: convierte presupuesto+eficiencia+poblacion en mdcs/mes */
  MEDICAL_PROFESSIONALS_FACTOR: 0.00095,

  /** Medicos necesarios por cama hospitalaria (1 medico / 5 camas) */
  MEDICS_PER_BED: 0.2,

  /** Cap maximo del bonus por superavit de medicos (factor operativo multiplicador) */
  MEDICS_SURPLUS_BONUS_CAP: 0.2,

  /** Floor del factor operativo de hospitales (nunca 0 — siempre algo funcional) */
  MEDICS_OPERATIONAL_FLOOR: 0.05,

  // ─── Comercio Exterior (Salud-3B-i) ─────────────────────────────────────────
  // Sistema genérico de importación/exportación de bienes.
  // Ver tablas de calibración aprobadas en SPEC.md → Salud-3B-i.

  /** Umbral de tesorería para factor de importación = 1.0 (M$50) */
  TRADE_TREASURY_CRITICAL_THRESHOLD: 50_000_000,

  /** Piso mínimo del factor de importación por tesorería (35%) */
  TRADE_IMPORT_MIN_FACTOR: 0.35,

  /** Multiplicador de sanciones default (1.0 = sin efecto). TODO geopolítica */
  TRADE_SANCTIONS_MULTIPLIER: 1.0,

  /** Umbral de cobertura de importación para activar penalización de escasez */
  TRADE_SHORTAGE_COVERAGE_THRESHOLD: 0.5,

  /** Multiplicador de mortalidad por escasez: crónicas dependen de tratamiento continuo */
  TRADE_SHORTAGE_MORTALITY_MULTIPLIER_CHRONIC: 1.5,

  /** Multiplicador de mortalidad por escasez: transmisibles afectadas parcialmente */
  TRADE_SHORTAGE_MORTALITY_MULTIPLIER_TRANSMISSIBLE: 1.2,

  /** Multiplicador de mortalidad por escasez: salud mental afectada marginalmente */
  TRADE_SHORTAGE_MORTALITY_MULTIPLIER_MENTAL: 1.1,

  // ─── Comercio exterior agregado y tipo de cambio (Economía, Fase 4) ──────────
  // Además de los medicamentos importados (arriba), la economía exporta y compra bienes en el exterior
  // (engine/foreign-trade.ts). Todo vale 1 (o 100) en el estado inicial, así que el equilibrio inicial no cambia:
  //   competitividad = productividad × apertura × tipoCambio^ε × represalia / sanciones
  //   exportaciones  = PIB/12 × EXPORT_GDP_SHARE × competitividad
  //   otras importaciones = PIB/12 × IMPORT_GDP_SHARE × apertura × tipoCambio^−ε × ((1+arancel)/(1+arancelInicial))^−ε_arancel
  //   PIB = fórmula × (1 + EXPORT_GDP_LINK × (competitividad − 1))

  /** Exportaciones e importaciones (distintas de los medicamentos) en % del PIB mensual con todo en su valor inicial */
  EXPORT_GDP_SHARE: 0.12,
  IMPORT_GDP_SHARE: 0.12,
  /** Eficiencia (promedio de Economía y Agricultura) con la que la productividad exportadora vale 1 */
  EXPORT_REFERENCE_EFFICIENCY: 55,
  /** Cuánto suben las exportaciones / importaciones con la apertura (politicaIndustrial 100 vs 50) */
  EXPORT_OPENNESS_EFFECT: 0.25,
  IMPORT_OPENNESS_EFFECT: 0.4,
  /** Elasticidad de exportaciones e importaciones al tipo de cambio (depreciar exporta más e importa menos) */
  EXPORT_FX_ELASTICITY: 0.8,
  IMPORT_FX_ELASTICITY: 0.8,
  /** Represalia: fracción de exportaciones que se pierde por cada 100 puntos de arancel sobre el inicial */
  EXPORT_RETALIATION: 0.5,
  /** Elasticidad de las importaciones al precio con arancel */
  IMPORT_TARIFF_ELASTICITY: 1.2,
  /** Cuánto mueve el PIB la competitividad exportadora (0,1 → +10 % de competitividad = +1 % de PIB) */
  EXPORT_GDP_LINK: 0.1,

  /** Tipo de cambio real (índice, 100 = inicial; más alto = más depreciado) y sus límites */
  FX_BASE: 100,
  FX_MIN: 50,
  FX_MAX: 300,
  /**
   * objetivo = 100 × (1 + FX_TRADE_WEIGHT × déficit comercial/(PIB/12) + FX_INFLATION_WEIGHT × (inflación − meta)
   *                     + FX_RATING_WEIGHT × max(0, FX_RATING_OK − puntaje))
   * y cada mes recorre FX_ADJUST de la distancia al objetivo (inercia).
   */
  FX_TRADE_WEIGHT: 2,
  FX_INFLATION_WEIGHT: 0.01,
  FX_RATING_WEIGHT: 0.004,
  FX_RATING_OK: 60,
  FX_ADJUST: 0.2,
  /** Intervención cambiaria al 100 %: fracción del movimiento que se evita, y su costo (× PIB mensual × movimiento evitado en puntos/100) */
  FX_DEFENSE_MAX: 0.9,
  FX_DEFENSE_COST: 0.5,
  /** Movimiento mensual del tipo de cambio (%) a partir del cual se avisa al jugador */
  FX_WARN_MOVE: 10,
  /** Puntos de inflación de equilibrio por cada punto de depreciación sobre 100 (inflación importada) */
  INFLATION_FX_PASSTHROUGH: 0.1,

  // ─── Aranceles separados, libre comercio e inversión extranjera (Economía, Fase 4: entrega C) ──────────────────
  // Arancel de importación = sub-decisión `aranceles` (inicial 10 %); arancel de exportación = `arancelesExportacion` (retenciones, inicial 0).
  //   ingreso por aranceles de exportación = exportaciones × tasa/100 (al tesoro)
  //   competitividad × (1 − EXPORT_TAX_ELASTICITY × tasa/100)
  /** Fracción de competitividad exportadora que se pierde por cada 100 puntos de arancel de exportación */
  EXPORT_TAX_ELASTICITY: 2,

  // Libre comercio: cada socio firmado (negociación de varios meses, LRD) cubre una parte `share` del comercio. Con cobertura c = Σ share firmados (0-1):
  //   exportaciones × (1 + FTA_EXPORT_BOOST × c)      otras importaciones × (1 + FTA_IMPORT_BOOST × c)
  //   represalia por aranceles × (1 − c)               arancel de importación efectivo = arancel × (1 − FTA_TARIFF_CUT × c)
  FTA_EXPORT_BOOST: 0.5,
  FTA_IMPORT_BOOST: 0.15,
  FTA_TARIFF_CUT: 0.3,
  /**
   * Catálogo fijo de socios ficticios: `share` = parte del comercio (suma 1), `months` y `monthlyCost` (a 10 M de habitantes) de la negociación,
   * y una condición que debe cumplirse para empezar a negociar (kind: openness_min = politicaIndustrial ≥, import_tariff_max / export_tariff_max =
   * aranceles ≤, rating_min = calificación ≥, corruption_max = corrupción global ≤, intervention_max = intervención cambiaria ≤).
   */
  FREE_TRADE_PARTNERS: [
    { id: "UNION_AUSTRAL", name: "Unión Austral", share: 0.28, months: 24, monthlyCost: 12_000_000, condition: { kind: "openness_min", value: 60, label: "apertura comercial de 60 o más" } },
    { id: "LIGA_BOREAL", name: "Liga Boreal", share: 0.22, months: 20, monthlyCost: 10_000_000, condition: { kind: "import_tariff_max", value: 8, label: "aranceles de importación de 8 % o menos" } },
    { id: "PACTO_PACIFICO", name: "Pacto del Pacífico", share: 0.18, months: 18, monthlyCost: 8_000_000, condition: { kind: "rating_min", value: 55, label: "calificación crediticia de 55 o más" } },
    { id: "CONFEDERACION_MERIDIONAL", name: "Confederación Meridional", share: 0.14, months: 15, monthlyCost: 7_000_000, condition: { kind: "corruption_max", value: 40, label: "corrupción global de 40 o menos" } },
    { id: "MANCOMUNIDAD_ANDINA", name: "Mancomunidad Andina", share: 0.11, months: 12, monthlyCost: 5_000_000, condition: { kind: "export_tariff_max", value: 5, label: "aranceles de exportación de 5 % o menos" } },
    { id: "ALIANZA_MAR_INTERIOR", name: "Alianza del Mar Interior", share: 0.07, months: 10, monthlyCost: 4_000_000, condition: { kind: "intervention_max", value: 30, label: "intervención cambiaria de 30 % o menos" } },
  ] as ReadonlyArray<{
    id: string; name: string; share: number; months: number; monthlyCost: number;
    condition: { kind: "openness_min" | "import_tariff_max" | "export_tariff_max" | "rating_min" | "corruption_max" | "intervention_max"; value: number; label: string };
  }>,

  // Inversión extranjera: índice (100 = inicial) que se acerca con inercia a un objetivo según el clima de negocios:
  //   clima  = 1 + FDI_W_RATING × (calificación − FDI_RATING_REF)/100 + FDI_W_CORRUPTION × (FDI_CORRUPTION_REF − corrupción)/100
  //              + FDI_W_OPENNESS × (politicaIndustrial − 50)/50 + FDI_W_TAX × (25 − impuestoSociedades)/100 + FDI_W_INCENTIVE × incentivos/100 + FDI_W_REGIME × factor del régimen
  //   objetivo = clamp(100 × clima, FDI_MIN, FDI_MAX);  índice += FDI_ADJUST × (objetivo − índice)
  // Efectos, con d = índice/100 − 1 (0 en el estado inicial, así que el equilibrio no cambia):
  //   PIB × (1 + FDI_GDP_EFFECT × d);  desempleo −FDI_UNEMPLOYMENT_EFFECT × d (puntos);  remesas de utilidades = FDI_YIELD × d × PIB/12 (suman a las importaciones)
  //   incentivos: costo mensual = FDI_INCENTIVE_COST × incentivos/100 × PIB/12 (al tesoro)
  FDI_BASE: 100,
  FDI_MIN: 40,
  FDI_MAX: 220,
  FDI_ADJUST: 0.1,
  FDI_RATING_REF: 70,
  FDI_CORRUPTION_REF: 15,
  FDI_W_RATING: 0.4,
  FDI_W_CORRUPTION: 0.4,
  FDI_W_OPENNESS: 0.3,
  FDI_W_TAX: 0.3,
  FDI_W_INCENTIVE: 0.5,
  /** Peso del régimen político en el clima (GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME: plena +0,2 … estado fallido −0,4): SPEC §4.6 literal sobre el índice de inversión, no sobre el PIB directo */
  FDI_W_REGIME: 1,
  FDI_GDP_EFFECT: 0.06,
  FDI_UNEMPLOYMENT_EFFECT: 3,
  FDI_YIELD: 0.03,
  FDI_INCENTIVE_COST: 0.006,
  /** El índice cae bajo este valor / sube sobre este otro: aviso al jugador (una vez al cruzarlo) */
  FDI_WARN_LOW: 70,
  FDI_WARN_HIGH: 140,

  // ─── Producción industrial (Economía, Fase 4: entrega A) ────────────────────
  // Economía produce `industrial_output` y Salud, Defensa y Agricultura lo consumen (equipamiento, maquinaria, insumos).
  //   oferta/demanda = INDUSTRY_SUPPLY_FACTOR × (eficiencia Economía / EXPORT_REFERENCE_EFFICIENCY) × protección
  //                    / Σ (presupuesto% del consumidor/100 × INDUSTRY_DEMAND_SHARE)
  //   protección     = 1 + INDUSTRY_PROTECTION_EFFECT × (50 − politicaIndustrial)/50     (el proteccionismo favorece la industria local)
  // El PIB y la recaudación se cancelan (oferta y demanda escalan igual con ellos), así que no hay círculo con el PIB.
  // Calibrado para que, con los presupuestos iniciales, Economía al 55 % y política industrial 50, la razón valga ≈ 1,08 (14 ministerios, Ciencia y Tecnología consume equipo de laboratorio): dentro de la
  // banda neutral [INDUSTRY_BAND_LOW, INDUSTRY_BAND_HIGH], donde ni los consumidores ni las exportaciones cambian (equilibrio inicial intacto).
  INDUSTRY_SUPPLY_FACTOR: 0.1275,
  /** Demanda industrial por cada punto de presupuesto del ministerio consumidor */
  INDUSTRY_DEMAND_SHARE: { HEALTH: 0.25, DEFENSE: 0.6, AGRICULTURE: 0.5, SCIENCE_TECH: 0.3 } as Record<string, number>,
  /** Banda neutral de la razón oferta/demanda: por debajo hay penalización; por encima, bono */
  INDUSTRY_BAND_LOW: 1,
  INDUSTRY_BAND_HIGH: 1.1,
  INDUSTRY_PROTECTION_EFFECT: 0.2,
  /** Con razón < 1 la eficiencia del consumidor se multiplica por razón^INDUSTRY_DEFICIT_EXPONENT (piso RESOURCE_EFFICIENCY_FLOOR) */
  INDUSTRY_DEFICIT_EXPONENT: 0.6,
  /** Con razón > INDUSTRY_BAND_HIGH: bono = CAP × (1 − exp(−(razón − BAND_HIGH)/X)) */
  INDUSTRY_SURPLUS_BONUS_CAP: 0.1,
  INDUSTRY_SURPLUS_X: 0.3,
  /** Competitividad exportadora × (1 + INDUSTRY_EXPORT_EFFECT × desviación de la razón fuera de la banda neutral, acotada a [0,5; 1,5]) */
  INDUSTRY_EXPORT_EFFECT: 0.3,

  // ─── Ciclo económico (Economía, Fase 4: entrega A) ──────────────────────────
  // Un índice cíclico en [−1, 1] recorre las fases EXPANSION → AUGE → RECESION → DEPRESION. Cada fase dura un número de meses
  // sorteado entre MIN y MAX (RNG sembrado por partida y mes, independiente del resto) y el índice se acerca a su objetivo:
  //   índice(t+1) = índice + CYCLE_SPEED × (objetivo de la fase − índice)
  // Efectos (la recesión se amortigua con la política; el auge no):
  //   PIB (%)      = CYCLE_GDP_AMPLITUDE × índice efectivo
  //   desempleo    = −CYCLE_UNEMPLOYMENT_AMPLITUDE × índice efectivo   (puntos)
  //   índice efectivo = índice × (1 − amortiguación) si índice < 0
  //   amortiguación = min(CYCLE_MAX_DAMPING, CYCLE_RATE_DAMPING × (tasa neutral − tasa)/tasa neutral + CYCLE_CREDIBILITY_DAMPING × credibilidad normalizada)
  // Los objetivos y duraciones están equilibrados para que el índice medio sea ≈ 0 (el ciclo oscila, no desplaza el equilibrio).
  CYCLE_SPEED: 0.25,
  CYCLE_TARGETS: { EXPANSION: 0.5, AUGE: 0.9, RECESION: -0.5, DEPRESION: -0.9 } as Record<string, number>,
  CYCLE_PHASE_MONTHS: {
    EXPANSION: [12, 28], AUGE: [3, 8], RECESION: [8, 18], DEPRESION: [4, 10],
  } as Record<string, [number, number]>,
  /** Duración de la primera expansión de una partida (más amplia que la normal: desincroniza la primera recesión entre partidas) */
  CYCLE_FIRST_EXPANSION_MONTHS: [4, 28] as [number, number],
  /** Con inflación anual sobre la meta + este margen el auge se agota el doble de rápido (sobrecalentamiento) */
  CYCLE_OVERHEAT_MARGIN: 5,
  CYCLE_GDP_AMPLITUDE: 3,
  CYCLE_UNEMPLOYMENT_AMPLITUDE: 2.5,
  CYCLE_RATE_DAMPING: 0.35,
  CYCLE_CREDIBILITY_DAMPING: 0.25,
  CYCLE_MAX_DAMPING: 0.5,

  // ─── Proyectos de larga duración de Economía (Fase 4: entrega B) ────────────
  // Obras que el jugador inicia (LRD): cuestan `costo` por mes (a la población de referencia, escalado por población como los
  // hospitales) durante `meses` y, al completarse, dan un efecto permanente que se DERIVA de las obras completadas (sin estado
  // nuevo). Una partida que no construye nada no cambia (equilibrio inicial intacto). Los repetibles (`max` > 1) rinden menos
  // cada vez: con n obras el factor es Σ PROJECT_DECAY^i (i < n) = 1 + 0,6 + 0,36.
  //   PIB (%)        = Σ proyectos × gdpPct × factor              desempleo (puntos) = −unemployment × factor
  //   oferta industrial × (1 + industrySupply × factor)            exportaciones: competitividad × (1 + exportEffect × factor)
  //   evasión −= evasionReduction × factor                         seguridad alimentaria += foodSecurity × factor
  //   amortiguación del ciclo += fundDamping (tope total CYCLE_FUND_MAX_TOTAL)
  PROJECT_DECAY: 0.6,
  /** Tope de la amortiguación del ciclo sumando política (tasa, Banco Central) y Fondo de estabilización */
  CYCLE_FUND_MAX_TOTAL: 0.7,
  ECONOMY_PROJECTS: {
    INDUSTRIAL_PARK: {
      name: "Parque industrial", months: 18, monthlyCost: 14_000_000, max: 3,
      effects: { gdpPct: 0.8, unemployment: 0.4, industrySupply: 0.08 },
    },
    LOGISTICS_PORT: {
      name: "Puerto y corredor logístico", months: 24, monthlyCost: 12_000_000, max: 3,
      effects: { exportEffect: 0.06, gdpPct: 0.2 },
    },
    STABILIZATION_FUND: {
      name: "Fondo de estabilización fiscal", months: 12, monthlyCost: 10_000_000, max: 1,
      effects: { fundDamping: 0.2 },
    },
    TAX_REFORM: {
      name: "Reforma tributaria y modernización de la agencia", months: 12, monthlyCost: 16_000_000, max: 1,
      effects: { evasionReduction: 0.006 },
    },
    INDUSTRIAL_FISHING: {
      name: "Pesca industrial", months: 12, monthlyCost: 10_000_000, max: 1,
      effects: { exportEffect: 0.05, foodSecurity: 3 },
    },
  } as Record<string, {
    name: string; months: number; monthlyCost: number; max: number;
    effects: Partial<Record<"gdpPct" | "unemployment" | "industrySupply" | "exportEffect" | "evasionReduction" | "foodSecurity" | "fundDamping", number>>;
  }>,

  // ─── Crisis Sanitarias (Salud-3B-ii) ──────────────────────────────────────
  // 5 crisis específicas del Ministerio de Salud conectadas al catálogo de
  // enfermedades, saturación hospitalaria, comercio exterior y corrupción.

  // Crisis 1: Brote epidémico (DISEASE_OUTBREAK) — reemplaza al EPIDEMIC viejo
  OUTBREAK_PREVALENCE_THRESHOLD: 15,          // % prevalencia minima en TRANSMISSIBLES
  OUTBREAK_REGIONAL_COVERAGE_THRESHOLD: 40,    // cobertura regional maxima para disparar
  OUTBREAK_BASE_PROB: 0.08,                    // probabilidad base mensual (misma que viejo EPIDEMIC)
  OUTBREAK_MORTALITY_MULTIPLIER_MIN: 1.3,      // mortalidad temporal minima
  OUTBREAK_MORTALITY_MULTIPLIER_MAX: 2.0,      // mortalidad temporal maxima
  OUTBREAK_AUTO_LAW_SEVERITY_THRESHOLD: 60,    // severidad minima para auto-proponer ley
  OUTBREAK_AUTO_LAW_PROB: 0.40,               // probabilidad de auto-proponer ley de emergencia
  OUTBREAK_DURATION_MIN: 2,                    // meses minimos de duracion
  OUTBREAK_DURATION_MAX: 4,                    // meses maximos de duracion

  // Crisis 2: Colapso hospitalario (HOSPITAL_COLLAPSE)
  COLLAPSE_SATURATION_THRESHOLD: 1.5,          // demanda de camas > 1.5x camas de la región
  COLLAPSE_CONSECUTIVE_MONTHS: 3,              // meses consecutivos necesarios
  COLLAPSE_MORTALITY_FACTOR: 0.01,             // multiplicador de mortalidad por punto de severidad

  // Crisis 3: Escasez de medicamentos (MEDICATION_SHORTAGE) — aprovecha TRADE_SHORTAGE_COVERAGE_THRESHOLD

  // Crisis 4: Escándalo de mala praxis (MALPRACTICE_SCANDAL)
  MALPRACTICE_BASE_PROB: 0.015,                // probabilidad base mensual
  MALPRACTICE_CORRUPTION_THRESHOLD: 30,        // internalCorruption minima para escalar

  // Crisis 5: Avance médico (MEDICAL_BREAKTHROUGH)
  BREAKTHROUGH_RESEARCH_PROB: 0.30,            // prob si LRD completada este mes
  BREAKTHROUGH_EFFICIENCY_PROB: 0.15,          // prob si HEALTH.efficiency >= threshold por N meses
  BREAKTHROUGH_EFFICIENCY_THRESHOLD: 70,       // umbral de eficiencia
  BREAKTHROUGH_EFFICIENCY_STREAK: 3,           // meses consecutivos necesarios
  BREAKTHROUGH_MORTALITY_REDUCTION: 0.8,       // factor multiplicativo (1 - 0.8 = 20% reduccion)
  BREAKTHROUGH_MORTALITY_FLOOR_RATIO: 0.05,    // piso: mortalityRate no baja de 5% del original

  // ─── Sub-decisiones de ministerio (ver SUB_DECISION_EFFECTS abajo) ───────────

  /**
   * Multiplicador global de los efectos de las sub-decisiones sobre indicadores y
   * aprobación (no sobre costos). 1 = tabla tal cual; 0 las desactiva; 0.5 las
   * reduce a la mitad. Es el único mando para endurecer o suavizar todas a la vez.
   */
  SUBDECISION_EFFECT_SCALE: 1,

  // ─── Catálogo de niveles educativos (F3.1, núcleo común Fase 3) ───────────
  // qualityIndex_nivel = EDUCATION_BASE
  //   + EDUCATION_EDU_FACTOR × ministryImpact × (shareNivel / 33.33) × teacherFactor
  // shareNivel = subDecisions.primaria/secundaria/superior (suman 100 —
  //  overinvertir un nivel a costa de otro sube su calidad y baja la del resto).
  // Reutiliza EDUCATION_BASE/EDUCATION_EDU_FACTOR (arriba) para que un reparto
  // perfectamente balanceado (33/33/34) converja al valor del calculo legacy.

  /** Umbrales de poblacion/matricula/desercion — ver calculateEnrollmentRate. */
  EDUCATION_ENROLLMENT_BASE: 40,
  EDUCATION_ENROLLMENT_QUALITY_FACTOR: 0.5,
  EDUCATION_ENROLLMENT_POVERTY_FACTOR: -0.3,

  EDUCATION_DROPOUT_BASE: 25,
  EDUCATION_DROPOUT_QUALITY_FACTOR: -0.2,
  EDUCATION_DROPOUT_POVERTY_FACTOR: 0.25,

  /** Factor de reparto: nivel con exactamente 1/3 del presupuesto = factor 1.0 */
  EDUCATION_LEVEL_SHARE_BASELINE: 33.33,

  // BUGFIX post-F3.1/F3.2 (sept 2026): qualityIndex/enrollmentRate/dropoutRate
  // SE RECOMPUTABAN de golpe cada turno (snap al valor de formula), lo que
  // borraba en el MISMO turno cualquier bono de programa aplicado en PASO 4c
  // — PASO 8 corre despues y sobreescribia el catalogo entero sin leer el
  // valor previo. Confirmado empiricamente: con o sin programa activo, el
  // resultado tras updateEducationLevels era IDENTICO. Ahora cada campo
  // converge (drift) hacia el objetivo de formula en vez de saltar de golpe
  // — mismo patron que ya usaba outputShare (ECONOMY_SHARE_DRIFT_RATE) desde
  // F3.2, generalizado aqui a los 3 campos de Educacion. Con esto, el bono de
  // un programa persiste una fraccion (1 - DRIFT_RATE) por turno mientras el
  // programa siga activo, en vez de desaparecer al instante.
  EDUCATION_CATALOG_DRIFT_RATE: 0.35,

  // ─── Produccion de docentes e ingenieros (F3.1) ───────────────────────────
  // teachers: produce Educacion (nivel superior), CONSUME la propia Educacion
  // (primaria+secundaria necesitan planta docente) — auto-loop de recursos:
  // desinvertir en superior degrada la calidad de los otros niveles via
  // escasez de docentes, sin tocar `efficiency` de gestion del ministerio.
  // engineers: produce Educacion (superior × enfoqueSTEM), sin consumidor
  // aun — se acumula en stock nacional a la espera de Economia-3/Infraestructura,
  // igual que medical_professionals esperaba a Salud antes de existir.

  /** output_docentes = (shareSuperior/100) × (efficiency/100) × population × factor */
  TEACHER_PRODUCTION_FACTOR: 0.0006,

  /** demanda_docentes = Σ(enrollmentRate% × population × levelPopulationShare) / ratio */
  STUDENTS_PER_TEACHER_RATIO: 25,
  /** Reparto poblacional entre primaria/secundaria para el calculo de demanda de docentes. */
  EDUCATION_PRIMARY_POPULATION_SHARE: 0.15,
  EDUCATION_SECONDARY_POPULATION_SHARE: 0.12,

  /** output_ingenieros = (shareSuperior/100) × (enfoqueSTEM/100) × (efficiency/100) × population × factor */
  ENGINEER_PRODUCTION_FACTOR: 0.0004,

  // ─── Programas operativos de Educación (F3.1) ─────────────────────────────
  // Mismo patron que Salud-3A Capa D: costo mensual fijo (escalado por
  // poblacion), efecto sobre el catalogo mientras esten activos.

  /** Costo mensual: becas estudiantiles (reduce desercion en TERTIARY) */
  PROGRAM_SCHOLARSHIP_COST: 4_000_000,
  /** Costo mensual: alfabetizacion (sube matricula/completion en PRIMARY) */
  PROGRAM_LITERACY_COST: 2_500_000,
  /** Costo mensual: formacion docente (sube qualityIndex en los 3 niveles) */
  PROGRAM_TEACHER_TRAINING_COST: 5_000_000,

  /** Reduccion de dropoutRate en TERTIARY mientras la beca este activa (pp/mes) */
  SCHOLARSHIP_DROPOUT_REDUCTION: 0.6,
  /** Minimo alcanzable de dropoutRate en TERTIARY con becas activas */
  SCHOLARSHIP_DROPOUT_MIN_RATIO: 0.4,

  /** Aumento de enrollmentRate en PRIMARY mientras la alfabetizacion este activa (pp/mes) */
  LITERACY_ENROLLMENT_INCREASE: 0.5,
  /** Maximo alcanzable de enrollmentRate en PRIMARY con alfabetizacion activa */
  LITERACY_ENROLLMENT_MAX: 95,

  /** Aumento de qualityIndex en los 3 niveles mientras formacion docente este activa (pp/mes) */
  TEACHER_TRAINING_QUALITY_INCREASE: 0.8,
  /** Maximo alcanzable de qualityIndex con formacion docente activa */
  TEACHER_TRAINING_QUALITY_MAX: 90,

  // ─── Crisis educativas (F3.1) ──────────────────────────────────────────────

  // Crisis 1: Huelga docente (TEACHER_STRIKE) — subinversión sostenida en un nivel
  TEACHER_STRIKE_QUALITY_THRESHOLD: 30,      // qualityIndex minima antes de arriesgar huelga
  TEACHER_STRIKE_BASE_PROB: 0.05,            // probabilidad base mensual bajo el umbral
  TEACHER_STRIKE_QUALITY_PENALTY: 15,        // caida temporal de qualityIndex del nivel afectado
  TEACHER_STRIKE_DURATION_MONTHS: 2,         // meses que dura el impacto

  // Crisis 2: Fuga de cerebros (BRAIN_DRAIN) — aprobacion baja + stock de
  // ingenieros/docentes alto se escapa (emigran) en vez de quedarse
  BRAIN_DRAIN_APPROVAL_THRESHOLD: 30,        // aprobacion general maxima para arriesgar fuga
  BRAIN_DRAIN_BASE_PROB: 0.04,               // probabilidad base mensual bajo el umbral
  BRAIN_DRAIN_STOCK_LOSS_RATIO: 0.25,        // % del stock de engineers/teachers que emigra

  // ─── Catálogo de sectores económicos (F3.2, núcleo común Fase 3) ──────────
  // productivity_sector = ECONOMY_SECTOR_BASE
  //   + ECONOMY_SECTOR_FACTOR × ministryImpact × policyModifier(sector)
  // policyModifier depende de politicaIndustrial (0=proteccionismo,
  // 100=apertura): INDUSTRIAL crece con proteccionismo, SERVICES con
  // apertura, PRIMARY es neutral (mas ligado a Agricultura-3, futuro).
  // outputShare migra lentamente hacia el reparto proporcional a la
  // productividad relativa — no se fija directamente.

  // Calibración (fusión con el modelo fiscal): el PIB usa la productividad sectorial ponderada como factor, y antes de
  // los sectores usaba eficiencia/100. Para que el juego nazca en equilibrio y no cambie el nivel del PIB (ni, con él,
  // los ingresos fiscales), la productividad objetivo reproduce ese factor con el presupuesto inicial de Economía
  // (~14 %, saturación 1−e^(−14/12) = 0,69): BASE 0 y FACTOR = 1/0,69 ≈ 1,45. Así, con eficiencia 73 la productividad
  // es ≈ 73 y el PIB no se mueve; lo que sí aporta el modelo sectorial son las desviaciones: presupuesto de Economía
  // por encima/debajo del inicial, programas (empleo, PYMES, exportación), crisis y política industrial.
  ECONOMY_SECTOR_BASE: 0,
  ECONOMY_SECTOR_FACTOR: 1.45,
  /** Reparto igualitario de referencia: 100/3 sectores */
  ECONOMY_SECTOR_SHARE_BASELINE: 33.33,

  /** Cuanto sube productividad INDUSTRIAL por cada punto de proteccionismo (politicaIndustrial < 50) */
  ECONOMY_PROTECTIONISM_INDUSTRIAL_BONUS: 0.3,
  /** Cuanto sube productividad SERVICES por cada punto de apertura (politicaIndustrial > 50) */
  ECONOMY_OPENNESS_SERVICES_BONUS: 0.3,

  /** Velocidad mensual de migracion de outputShare hacia el reparto por productividad */
  ECONOMY_SHARE_DRIFT_RATE: 0.05,

  // BUGFIX post-F3.2 (sept 2026): productivity SE RECOMPUTABA de golpe cada
  // turno igual que le pasaba a qualityIndex en Educacion (ver
  // EDUCATION_CATALOG_DRIFT_RATE) — PASO 8 sobreescribia el valor que
  // EMPLOYMENT_PLAN/SME_CREDIT/EXPORT_PROMOTION acababan de subir en PASO 4c,
  // dejando los 3 programas de Economia sin ningun efecto real. Confirmado
  // empiricamente (con/sin programa, resultado identico). productivity ahora
  // converge (drift) hacia el objetivo de calculateSectorProductivity en vez
  // de saltar de golpe, igual que ya hacia outputShare.
  ECONOMY_PRODUCTIVITY_DRIFT_RATE: 0.35,

  // ─── Modelo monetario (F3.2, PHASE2.md §7) ────────────────────────────────
  // inflacion_final = calculateInflation(deficit) × interestDamping × bankDamping
  // Antes calculateInflationSimple usaba SOLO deficit fiscal — tasaInteres y
  // el organismo CENTRAL_BANK (creable desde Justicia) no tenian ningun
  // efecto economico, solo un ajuste cosmetico de powerConcentration al
  // disolverlo.

  /** Tasa de interes neutral: ni frena ni acelera inflacion (default UI: 5%) */
  ECONOMY_NEUTRAL_INTEREST_RATE: 5,
  /** Cuanto amortigua/acelera la inflacion cada punto de tasa por encima/debajo de la neutral */
  ECONOMY_INTEREST_RATE_DAMPING_FACTOR: 0.04,
  /** Cuanto amortigua la inflacion un Banco Central autonomo y efectivo (autonomyLevel × effectiveness = 1.0) */
  ECONOMY_CENTRAL_BANK_DAMPING_FACTOR: 0.4,
  /** El damping combinado nunca duplica ni anula mas de la mitad la inflacion base */
  ECONOMY_INFLATION_DAMPING_MIN: 0.5,
  ECONOMY_INFLATION_DAMPING_MAX: 1.5,

  // ─── Programas operativos de Economía (F3.2) ──────────────────────────────

  /** Costo mensual: plan de empleo publico en el sector primario (sube productividad PRIMARY) */
  PROGRAM_EMPLOYMENT_PLAN_COST: 6_000_000,
  /** Costo mensual: credito a PyMEs (sube productividad INDUSTRIAL) */
  PROGRAM_SME_CREDIT_COST: 5_000_000,
  /** Costo mensual: promocion de exportaciones (sube productividad SERVICES) */
  PROGRAM_EXPORT_PROMOTION_COST: 4_500_000,

  // NOTA: los 3 programas tocan `EconomicSector.productivity` (catalogo
  // persistente), NUNCA `unemploymentRate`/`gdp` directamente — esos campos
  // se RECALCULAN desde cero en PASO 8 del motor a partir del catalogo, asi
  // que cualquier programa que los tocara directamente en PASO 4c perderia
  // su efecto al llegar a PASO 8 (mismo patron de bug que los postmortems
  // de ISSUES.md). Por eso "plan de empleo" sube PRIMARY en vez de bajar
  // unemploymentRate — completa la simetria PRIMARY/INDUSTRIAL/SERVICES.

  /** Aumento de productivity PRIMARY por mes mientras EMPLOYMENT_PLAN este activo (pp) */
  EMPLOYMENT_PLAN_PRODUCTIVITY_INCREASE: 0.8,
  EMPLOYMENT_PLAN_PRODUCTIVITY_MAX: 90,

  /** Aumento de productivity INDUSTRIAL por mes mientras SME_CREDIT este activo (pp) */
  SME_CREDIT_PRODUCTIVITY_INCREASE: 0.8,
  SME_CREDIT_PRODUCTIVITY_MAX: 90,

  /** Aumento de productivity SERVICES por mes mientras EXPORT_PROMOTION este activo (pp) */
  EXPORT_PROMOTION_PRODUCTIVITY_INCREASE: 0.8,
  EXPORT_PROMOTION_PRODUCTIVITY_MAX: 90,

  // ─── Produccion de industrial_output (F3.2) ───────────────────────────────
  // output = (productivityIndustrial/100) × (outputShareIndustrial/100) ×
  //          (efficiency/100) × population × factor
  // Sin consumidor todavia — se acumula a la espera de Defensa-3/Infraestructura.
  INDUSTRIAL_OUTPUT_FACTOR: 0.0005,

  // ─── Crisis económicas (F3.2) ──────────────────────────────────────────────

  // Crisis 1: Fuga de capitales (CAPITAL_FLIGHT) — inflacion alta + baja
  // transparencia. Penaliza productividad de los 3 sectores temporalmente
  // (mismo patron de remainingMonths que TEACHER_STRIKE).
  CAPITAL_FLIGHT_INFLATION_THRESHOLD: 15,
  CAPITAL_FLIGHT_TRANSPARENCY_THRESHOLD: 35,
  CAPITAL_FLIGHT_BASE_PROB: 0.05,
  CAPITAL_FLIGHT_PRODUCTIVITY_PENALTY: 12,
  CAPITAL_FLIGHT_DURATION_MONTHS: 3,

  // Crisis 2: Corrida bancaria (BANK_RUN) — inflacion muy alta + Banco
  // Central debil o inexistente. Efecto inmediato (sin duracion): golpe de
  // tesoreria + caida puntual de productividad financiera (SERVICES).
  BANK_RUN_INFLATION_THRESHOLD: 25,
  BANK_RUN_BASE_PROB: 0.04,
  BANK_RUN_TREASURY_LOSS_RATIO: 0.05,
  BANK_RUN_SERVICES_PRODUCTIVITY_PENALTY: 15,

  // ─── Ministerio de Seguridad — catalogo de categorias de crimen (F3.3) ────
  // Reemplaza el `crimeRate` agregado (antes solo eficiencia×pobreza×desempleo,
  // sin leer patrullajeUrbano/politicaDrogas/inversionCarceles). 3 categorias:
  // VIOLENT/PROPERTY (bajan con patrullajeUrbano), DRUG_TRAFFICKING (baja con
  // postura represiva de politicaDrogas, a costa de libertades civiles).
  // Reutiliza el orden de magnitud de CRIME_SECURITY_FACTOR/CRIME_POVERTY_FACTOR/
  // CRIME_UNEMPLOYMENT_FACTOR (arriba) para que el agregado de las 3 categorias
  // converja al mismo rango que el calculo legacy con sliders neutrales (50/50).
  SECURITY_VIOLENT_BASE: 30,
  SECURITY_PROPERTY_BASE: 32,
  SECURITY_TRAFFICKING_BASE: 25,
  SECURITY_EFFICIENCY_FACTOR: 0.35,
  SECURITY_POVERTY_FACTOR_VIOLENT: 0.15,
  SECURITY_POVERTY_FACTOR_PROPERTY: 0.35,
  SECURITY_UNEMPLOYMENT_FACTOR_PROPERTY: 0.45,
  /** Bono de supresion directa a DRUG_TRAFFICKING cuando politicaDrogas es represiva (< 50) */
  SECURITY_REPRESSIVE_ENFORCEMENT_BONUS: 0.4,
  /** Deterrencia: mas clearanceRate del mes anterior reduce un poco la incidencia de este mes */
  SECURITY_CLEARANCE_DETERRENCE_FACTOR: 0.08,

  /** clearanceRate objetivo: eficiencia del ministerio + inversion en carceles (capacidad de proceso) */
  SECURITY_CLEARANCE_BASE: 30,
  SECURITY_CLEARANCE_EFFICIENCY_FACTOR: 0.4,
  SECURITY_CLEARANCE_PRISON_INVESTMENT_FACTOR: 0.2,

  // BUGFIX aplicado desde el dia 1 aqui (lección de EDUCATION_CATALOG_DRIFT_RATE/
  // ECONOMY_PRODUCTIVITY_DRIFT_RATE): incidenceRate/clearanceRate CONVERGEN
  // hacia el objetivo de formula en vez de saltar de golpe, para que el bono
  // de COMMUNITY_POLICING/ANTI_TRAFFICKING_TASKFORCE/PRISON_REFORM (PASO 4c)
  // no se borre en el mismo turno cuando PASO 8 recalcula el catalogo.
  SECURITY_CATALOG_DRIFT_RATE: 0.35,

  // ── Politica antidrogas y libertades civiles ───────────────────────────
  // politicaDrogas represiva (< umbral) tensiona libertades civiles cada mes
  // mientras se mantenga; preventiva (> umbral) las recupera levemente.
  // Delta mensual pequeño (no un decreto puntual como REGIME_ESTADO_EMERGENCIA_
  // MENSUAL: -10) porque es una postura de politica sostenida, no una accion.
  // civilLiberties es un campo PERSISTENTE que calculateRegimeMetrics acumula
  // via deltas (no lo recalcula de cero), asi que tocarlo aqui es seguro.
  SECURITY_REPRESSIVE_DRUGS_THRESHOLD: 30,
  SECURITY_REPRESSIVE_DRUGS_CIVIL_LIBERTIES_PENALTY: -1.5,
  SECURITY_PREVENTIVE_DRUGS_THRESHOLD: 70,
  SECURITY_PREVENTIVE_DRUGS_CIVIL_LIBERTIES_BONUS: 1,

  // ─── Programas operativos de Seguridad (F3.3) ─────────────────────────────
  PROGRAM_COMMUNITY_POLICING_COST: 5_500_000,
  PROGRAM_ANTI_TRAFFICKING_TASKFORCE_COST: 6_000_000,
  PROGRAM_PRISON_REFORM_COST: 4_000_000,

  COMMUNITY_POLICING_INCIDENCE_DECREASE: 0.8,
  COMMUNITY_POLICING_INCIDENCE_MIN: 10,
  ANTI_TRAFFICKING_INCIDENCE_DECREASE: 1,
  ANTI_TRAFFICKING_INCIDENCE_MIN: 8,
  PRISON_REFORM_CLEARANCE_INCREASE: 0.8,
  PRISON_REFORM_CLEARANCE_MAX: 85,

  // ─── Recurso cross-ministry: capacidad carcelaria (F3.3) ──────────────────
  // Producido por Seguridad via inversionCarceles; sin consumidor todavia
  // (espera a Justicia, F3.5), igual que industrial_output esperaba a
  // Infraestructura. bonusX se declara en resource-balance.ts:RESOURCE_TYPES.
  SECURITY_PRISON_CAPACITY_FACTOR: 0.6,

  // ─── Crisis de Seguridad (F3.3) ────────────────────────────────────────────

  // Crisis 1: Escalada de crimen organizado (ORGANIZED_CRIME_ESCALATION) —
  // trafico e incidencia violenta altos a la vez. Pico temporal de VIOLENT
  // (mismo patron remainingMonths que TEACHER_STRIKE/CAPITAL_FLIGHT).
  ORGANIZED_CRIME_TRAFFICKING_THRESHOLD: 55,
  ORGANIZED_CRIME_VIOLENT_THRESHOLD: 50,
  ORGANIZED_CRIME_BASE_PROB: 0.06,
  ORGANIZED_CRIME_VIOLENT_PENALTY: 15,
  ORGANIZED_CRIME_DURATION_MONTHS: 3,

  // Crisis 2: Motin carcelario (PRISON_RIOT) — poca capacidad carcelaria
  // (stock bajo) + baja inversion. Efecto inmediato (sin duracion, como
  // BANK_RUN): golpe puntual a aprobacion y libertades civiles.
  PRISON_RIOT_CAPACITY_STOCK_THRESHOLD: 20,
  PRISON_RIOT_INVESTMENT_THRESHOLD: 30,
  PRISON_RIOT_BASE_PROB: 0.05,
  PRISON_RIOT_CIVIL_LIBERTIES_PENALTY: -3,

  // ─── Ministerio de Defensa — catalogo de ramas militares (F3.4) ───────────
  // Reemplaza el uso agregado de `efficiency`×`budgetPercent` en el riesgo de
  // golpe (game-over.ts) por 3 ramas (ARMY/NAVY/AIR_FORCE) con readiness y
  // loyalty propias — la condicion `golpe_estado` deja de ser un solo roll
  // de probabilidad agregado y pasa a depender de la rama mas debil/desleal
  // (TODO historico en game-factory.ts/resource-balance.ts: "generales
  // individuales con lealtad y faccion hacen emergente golpe_estado").
  // incidenceRate-equivalente aqui es `readiness` (mas alto = mejor,
  // al reves que incidenceRate de Seguridad) y `loyalty` (mas alto = mejor).
  DEFENSE_READINESS_BASE: 35,
  DEFENSE_READINESS_EFFICIENCY_FACTOR: 0.5,
  /** NAVY/AIR_FORCE responden mas a gastoEquipamiento (capital-intensivas); ARMY es mas estable. */
  DEFENSE_READINESS_EQUIPMENT_BONUS_NAVY_AIRFORCE: 0.3,

  DEFENSE_LOYALTY_BASE: 40,
  DEFENSE_LOYALTY_SUBORDINATION_FACTOR: 0.45,
  DEFENSE_LOYALTY_CORRUPTION_FACTOR: 0.25,

  // BUGFIX aplicado desde el dia 1 (ver EDUCATION_CATALOG_DRIFT_RATE): readiness
  // y loyalty CONVERGEN hacia el objetivo de formula en vez de saltar de golpe,
  // para que el bono de MILITARY_MODERNIZATION/OFFICER_LOYALTY_PROGRAM (PASO
  // 4c) no se borre en el mismo turno cuando PASO 8 recalcula el catalogo.
  DEFENSE_CATALOG_DRIFT_RATE: 0.35,

  /** Umbral de loyalty por debajo del cual el riesgo de golpe (game-over.ts) sube. */
  DEFENSE_LOYALTY_COUP_RISK_THRESHOLD: 30,
  /** Cuanto sube coupRisk por cada punto de loyalty debajo del umbral, en la rama mas desleal. */
  DEFENSE_LOYALTY_COUP_RISK_FACTOR: 0.6,

  // ─── Programas operativos de Defensa (F3.4) ───────────────────────────────
  PROGRAM_MILITARY_MODERNIZATION_COST: 7_000_000,
  PROGRAM_OFFICER_LOYALTY_PROGRAM_COST: 5_000_000,
  PROGRAM_CIVIC_ACTION_PROGRAM_COST: 4_000_000,

  MILITARY_MODERNIZATION_READINESS_INCREASE: 0.8,
  MILITARY_MODERNIZATION_READINESS_MAX: 90,
  OFFICER_LOYALTY_PROGRAM_LOYALTY_INCREASE: 0.8,
  OFFICER_LOYALTY_PROGRAM_LOYALTY_MAX: 90,
  /** CIVIC_ACTION_PROGRAM inyecta directamente al stock de infrastructure_capacity (recurso, no catalogo — seguro tocarlo, ver resource-balance.ts). */
  CIVIC_ACTION_PROGRAM_INFRASTRUCTURE_BONUS: 15,

  // ─── Recursos cross-ministry: soldados e infraestructura militar (F3.4) ───
  // Defensa PRODUCE y CONSUME soldiers (auto-loop, igual que Educacion con
  // teachers): tropasActivas via conscripcion (servicioMilitar la duplica),
  // consumido como sostenimiento de las tropas activas declaradas. Tambien
  // PRODUCE infrastructure_capacity (cuerpo de ingenieros militares), sin
  // consumidor todavia — espera a Infraestructura (Fase 5). Resuelve el TODO
  // historico de resource-balance.ts/game-factory.ts.
  /** Multiplicador de conscripcion si servicioMilitar (obligatorio) esta activo. */
  DEFENSE_SOLDIER_SERVICIO_MILITAR_MULTIPLIER: 1.6,
  /** Sostenimiento de las tropas activas declaradas: >1 porque rotacion/desgaste exige mas que el headcount nominal. */
  DEFENSE_SOLDIER_UPKEEP_RATIO: 1.05,
  DEFENSE_INFRASTRUCTURE_PRODUCTION_FACTOR: 0.5,

  // ─── Crisis de Defensa (F3.4) ──────────────────────────────────────────────

  // Crisis 1: Desercion/motin de una rama (GENERAL_DEFECTION) — loyalty
  // critica en alguna rama + baja subordinacion militar general. Penaliza
  // readiness de esa rama temporalmente Y presiona militarySubordination de
  // inmediato (mismo patron que PRISON_RIOT con civilLiberties: se aplica en
  // PASO 11, despues de que PASO 10 ya corrio regenerateRegimeMetrics este
  // turno, asi que no se cancela sola).
  GENERAL_DEFECTION_LOYALTY_THRESHOLD: 20,
  GENERAL_DEFECTION_SUBORDINATION_THRESHOLD: 40,
  GENERAL_DEFECTION_BASE_PROB: 0.05,
  GENERAL_DEFECTION_READINESS_PENALTY: 15,
  GENERAL_DEFECTION_DURATION_MONTHS: 3,
  GENERAL_DEFECTION_SUBORDINATION_PENALTY: -4,

  // Crisis 2: Falla de equipamiento (EQUIPMENT_CRISIS) — gastoEquipamiento
  // muy bajo + readiness ya deteriorada. Efecto inmediato (sin duracion,
  // como BANK_RUN): golpe puntual de tesoreria (reparacion de emergencia) +
  // caida puntual de readiness en la rama peor equipada (NAVY/AIR_FORCE).
  EQUIPMENT_CRISIS_SPENDING_THRESHOLD: 20,
  EQUIPMENT_CRISIS_READINESS_THRESHOLD: 30,
  EQUIPMENT_CRISIS_BASE_PROB: 0.05,
  EQUIPMENT_CRISIS_TREASURY_COST: 8_000_000,
  EQUIPMENT_CRISIS_READINESS_PENALTY: 12,

  // ─── Ministerio de Justicia — catalogo de tipos de caso (F3.5) ────────────
  // Reemplaza el uso inerte de juecesContratados/prioridadCorrupcion/
  // durezaPenal (declaradas desde la seed, leidas por ningun calculo) por un
  // catalogo de 3 tipos de caso (CORRUPTION/CRIMINAL/CIVIL, mismos valores
  // que el enum CaseType ya existente) con backlog y tasa de condena
  // propias. No reescribe generateVerdict/getPhaseThreshold (el sistema de
  // simulacion de casos caso-por-caso, con tests extensos ya calibrados) —
  // el catalogo es una capa nueva encima, que ademas LEE datos reales de
  // `state.judicialCases` (activeCaseCount), no solo formulas ministeriales.
  JUSTICE_BACKLOG_BASE: 40,
  JUSTICE_BACKLOG_EFFICIENCY_FACTOR: 0.4,
  /** Peso de casos activos de ese tipo sobre el backlog (mas casos reales pendientes = mas backlog). */
  JUSTICE_BACKLOG_CASELOAD_FACTOR: 2,

  JUSTICE_CONVICTION_BASE: 35,
  JUSTICE_CONVICTION_EFFICIENCY_FACTOR: 0.35,
  /** dureza penal sube tendencia a condena en CORRUPTION/CRIMINAL; CIVIL no es penal, no la lee. */
  JUSTICE_CONVICTION_DUREZA_FACTOR: 0.2,

  // BUGFIX aplicado desde el dia 1 (ver EDUCATION_CATALOG_DRIFT_RATE):
  // backlogRate/convictionRate CONVERGEN hacia el objetivo de formula en vez
  // de saltar de golpe, para que el bono de ANTI_CORRUPTION_TASKFORCE/
  // FAST_TRACK_COURTS/JUDICIAL_TRAINING_PROGRAM (PASO 4c) no se borre en el
  // mismo turno cuando PASO 8 recalcula el catalogo.
  JUSTICE_CATALOG_DRIFT_RATE: 0.35,

  // ─── Programas operativos de Justicia (F3.5) ──────────────────────────────
  PROGRAM_ANTI_CORRUPTION_TASKFORCE_COST: 6_000_000,
  PROGRAM_FAST_TRACK_COURTS_COST: 5_000_000,
  PROGRAM_JUDICIAL_TRAINING_PROGRAM_COST: 4_500_000,

  ANTI_CORRUPTION_TASKFORCE_BACKLOG_DECREASE: 1,
  ANTI_CORRUPTION_TASKFORCE_BACKLOG_MIN: 10,
  FAST_TRACK_COURTS_BACKLOG_DECREASE: 1,
  FAST_TRACK_COURTS_BACKLOG_MIN: 10,
  JUDICIAL_TRAINING_CONVICTION_INCREASE: 0.8,
  JUDICIAL_TRAINING_CONVICTION_MAX: 90,

  // ─── Recurso cross-ministry: consumo de capacidad carcelaria (F3.5) ───────
  // Justicia CONSUME prison_capacity (producido por Seguridad desde F3.3,
  // sin consumidor hasta ahora — resuelve el TODO explicito dejado en esa
  // sesion): las condenas de CORRUPTION/CRIMINAL necesitan cupo carcelario
  // proporcional a su backlog y tasa de condena.
  JUSTICE_PRISON_CAPACITY_DEMAND_FACTOR: 0.3,

  // ─── Crisis de Justicia (F3.5) ─────────────────────────────────────────────

  // Crisis 1: Colapso de mora judicial (JUDICIAL_BACKLOG_CRISIS) — backlog
  // critico en algun tipo de caso + baja eficiencia ministerial. Penaliza
  // convictionRate de ese tipo temporalmente (casos caen por prescripcion),
  // mismo patron remainingMonths que TEACHER_STRIKE/CAPITAL_FLIGHT.
  JUDICIAL_BACKLOG_CRISIS_THRESHOLD: 70,
  JUDICIAL_BACKLOG_CRISIS_EFFICIENCY_THRESHOLD: 35,
  JUDICIAL_BACKLOG_CRISIS_BASE_PROB: 0.06,
  JUDICIAL_BACKLOG_CRISIS_CONVICTION_PENALTY: 15,
  JUDICIAL_BACKLOG_CRISIS_DURATION_MONTHS: 3,

  // Crisis 2: Escandalo de impunidad (IMPUNITY_SCANDAL) — tasa de condena
  // de CORRUPTION muy baja + independencia judicial ya debil. Efecto
  // inmediato (sin duracion, como BANK_RUN/EQUIPMENT_CRISIS): golpe puntual
  // a independencia judicial (regimeMetrics, campo acumulativo — seguro
  // tocarlo directo, ver applyDrugPolicyRegimePressure en security.ts).
  IMPUNITY_SCANDAL_CONVICTION_THRESHOLD: 25,
  IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_THRESHOLD: 40,
  IMPUNITY_SCANDAL_BASE_PROB: 0.05,
  IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_PENALTY: -4,

  // ─── Ministerio de Agricultura — catalogo de sectores (F3.6) ──────────────
  // Reemplaza el uso inerte de subsidioPequenoProductor/infraestructuraRural
  // (declaradas desde la seed, leidas por ningun calculo) por un catalogo de
  // 2 sectores (SMALLHOLDER/AGROINDUSTRY, unico ministerio con solo 2
  // sub-decisiones en el SPEC, de ahi 2 sectores en vez de 3). Tambien
  // resuelve el gap de SPEC §5 ("seguridad alimentaria: funcion de
  // Agricultura.eficiencia, IMPORTACIONES" — antes calculateFoodSecurity
  // solo leia eficiencia, nunca importaciones) via trade.ts, ya generico
  // (solo necesito una categoria nueva de TradeGoodCategory).
  AGRICULTURE_YIELD_BASE: 30,
  AGRICULTURE_YIELD_EFFICIENCY_FACTOR: 0.4,
  /** SMALLHOLDER se beneficia mas de infraestructuraRural (caminos para llegar al mercado) que AGROINDUSTRY (logistica propia). */
  AGRICULTURE_RURAL_INFRA_FACTOR_SMALLHOLDER: 0.25,
  AGRICULTURE_RURAL_INFRA_FACTOR_AGROINDUSTRY: 0.1,

  /** Velocidad mensual de migracion de landShare hacia el reparto por yield — mismo patron que ECONOMY_SHARE_DRIFT_RATE. */
  AGRICULTURE_LAND_SHARE_DRIFT_RATE: 0.05,
  AGRICULTURE_SECTOR_SHARE_BASELINE: 50,

  // BUGFIX aplicado desde el dia 1 (ver EDUCATION_CATALOG_DRIFT_RATE): yield
  // CONVERGE hacia el objetivo de formula en vez de saltar de golpe, para
  // que el bono de SMALLHOLDER_SUPPORT_PROGRAM/AGRIBUSINESS_MODERNIZATION/
  // RURAL_INFRASTRUCTURE_PROGRAM (PASO 4c) no se borre en PASO 8.
  AGRICULTURE_CATALOG_DRIFT_RATE: 0.35,

  // ─── Seguridad alimentaria con importaciones (F3.6) ───────────────────────
  // foodSecurity = FOOD_BASE + FOOD_YIELD_FACTOR × yieldPonderado
  //                          + FOOD_IMPORT_FACTOR × coberturaImportacion
  // Mismo orden de magnitud que el legacy FOOD_BASE/FOOD_AGRICULTURE_FACTOR
  // (indicators.ts) para que converja con reparto neutral y sin comercio.
  FOOD_SECURITY_BASE: 40,
  FOOD_SECURITY_YIELD_FACTOR: 0.35,
  /** coberturaImportacion = min(1.5, volumenImportado / demandaPoblacion) — tope para que el bono no sea ilimitado. */
  FOOD_SECURITY_IMPORT_FACTOR: 12,
  FOOD_SECURITY_IMPORT_COVERAGE_CAP: 1.5,

  // ─── Programas operativos de Agricultura (F3.6) ───────────────────────────
  PROGRAM_SMALLHOLDER_SUPPORT_PROGRAM_COST: 4_000_000,
  PROGRAM_AGRIBUSINESS_MODERNIZATION_COST: 5_500_000,
  PROGRAM_RURAL_INFRASTRUCTURE_PROGRAM_COST: 5_000_000,

  SMALLHOLDER_SUPPORT_YIELD_INCREASE: 0.8,
  SMALLHOLDER_SUPPORT_YIELD_MAX: 90,
  AGRIBUSINESS_MODERNIZATION_YIELD_INCREASE: 0.8,
  AGRIBUSINESS_MODERNIZATION_YIELD_MAX: 90,
  /** RURAL_INFRASTRUCTURE_PROGRAM sube yield en los 2 sectores, en menor medida que los programas dirigidos. */
  RURAL_INFRASTRUCTURE_YIELD_INCREASE: 0.5,
  RURAL_INFRASTRUCTURE_YIELD_MAX: 90,

  // ─── Recurso cross-ministry: consumo de produccion industrial (F3.6) ──────
  // Agricultura CONSUME industrial_output (producido por Economia desde
  // F3.2, sin consumidor hasta ahora): mecanizacion — tractores, fertilizantes
  // industriales — escala con el peso de AGROINDUSTRY (SMALLHOLDER depende
  // mucho menos de insumos industriales).
  AGRICULTURE_INDUSTRIAL_OUTPUT_DEMAND_FACTOR: 0.4,

  // ─── Crisis de Agricultura (F3.6) ──────────────────────────────────────────

  // Crisis 1: Sequia (DROUGHT) — infraestructuraRural (riego) baja. Penaliza
  // yield de los 2 sectores temporalmente, mismo patron remainingMonths que
  // TEACHER_STRIKE/CAPITAL_FLIGHT.
  DROUGHT_RURAL_INFRA_THRESHOLD: 30,
  DROUGHT_BASE_PROB: 0.06,
  DROUGHT_YIELD_PENALTY: 12,
  DROUGHT_DURATION_MONTHS: 3,

  // Crisis 2: Plaga/plaga agricola (CROP_BLIGHT) — el sector con peor yield
  // sostenido (subinversion cronica) sufre una plaga. Mismo patron que
  // TEACHER_STRIKE (afecta al peor, no a un umbral fijo).
  CROP_BLIGHT_YIELD_THRESHOLD: 25,
  CROP_BLIGHT_BASE_PROB: 0.05,
  CROP_BLIGHT_YIELD_PENALTY: 15,
  CROP_BLIGHT_DURATION_MONTHS: 3,

  // ─── Ministerio de Desarrollo Social — catalogo de cobertura (F3.7) ───────
  // Septimo y ultimo ministerio de la Fase 3. Reemplaza el uso inerte de
  // focalizacion/prioridadNinos/prioridadAdultosMayores/prioridadMujeres por
  // un catalogo de 3 grupos demograficos (CHILDREN/ELDERLY/WOMEN, 1:1 con
  // las 3 sub-decisiones de prioridad). focalizacion: 0=focalizado (leftLabel
  // en la UI), 100=universal (rightLabel) — universal AMPLIA cobertura pero
  // DILUYE efectividad por persona; focalizado hace lo opuesto (tension
  // clasica de politica social real).
  SOCIAL_COVERAGE_BASE: 30,
  SOCIAL_COVERAGE_EFFICIENCY_FACTOR: 0.4,
  /** Cuanto sube coverageRate por cada punto de universalidad (focalizacion alta) */
  SOCIAL_COVERAGE_UNIVERSAL_BONUS: 0.25,

  SOCIAL_EFFECTIVENESS_BASE: 35,
  SOCIAL_EFFECTIVENESS_EFFICIENCY_FACTOR: 0.35,
  /** Cuanto sube effectivenessRate por cada punto de focalizacion (universalidad baja) */
  SOCIAL_EFFECTIVENESS_TARGETING_BONUS: 0.25,

  // BUGFIX aplicado desde el dia 1 (ver EDUCATION_CATALOG_DRIFT_RATE):
  // coverageRate/effectivenessRate CONVERGEN hacia el objetivo de formula en
  // vez de saltar de golpe, para que el bono de CHILD_WELFARE_PROGRAM/
  // ELDERLY_PENSION_PROGRAM/WOMEN_EMPOWERMENT_PROGRAM (PASO 4c) no se borre
  // en el mismo turno cuando PASO 8 recalcula el catalogo.
  SOCIAL_CATALOG_DRIFT_RATE: 0.35,

  // ─── Reduccion de pobreza por programas sociales (F3.7) ───────────────────
  // povertyRate_final = calculatePoverty(state) − POVERTY_REDUCTION_FACTOR ×
  //   promedio(coverageRate × effectivenessRate / 100) de los 3 grupos.
  // calculatePoverty (legacy) ya lee la eficiencia del ministerio via
  // getMinistryImpact("desarrollo_social") — este catalogo aporta un
  // segundo termino que hace reales las sub-decisiones de focalizacion/
  // prioridad, antes completamente inertes.
  SOCIAL_POVERTY_REDUCTION_FACTOR: 0.12,

  // ─── Programas operativos de Desarrollo Social (F3.7) ─────────────────────
  PROGRAM_CHILD_WELFARE_PROGRAM_COST: 4_500_000,
  PROGRAM_ELDERLY_PENSION_PROGRAM_COST: 5_000_000,
  PROGRAM_WOMEN_EMPOWERMENT_PROGRAM_COST: 4_000_000,

  CHILD_WELFARE_COVERAGE_INCREASE: 0.8,
  CHILD_WELFARE_COVERAGE_MAX: 90,
  ELDERLY_PENSION_COVERAGE_INCREASE: 0.8,
  ELDERLY_PENSION_COVERAGE_MAX: 90,
  WOMEN_EMPOWERMENT_COVERAGE_INCREASE: 0.8,
  WOMEN_EMPOWERMENT_COVERAGE_MAX: 90,

  // ─── Recurso cross-ministry: consumo de ingenieros (F3.7) ─────────────────
  // Desarrollo Social CONSUME engineers (producido por Educacion desde F3.1,
  // sin consumidor hasta ahora): construccion/mantenimiento de infraestructura
  // social (centros comunitarios, guarderias, centros de dia), proporcional
  // a la cobertura total de los 3 grupos.
  SOCIAL_ENGINEERS_DEMAND_FACTOR: 0.05,

  // ─── Crisis de Desarrollo Social (F3.7) ────────────────────────────────────

  // Crisis 1: Escandalo de fraude en programas sociales (WELFARE_FRAUD_SCANDAL)
  // — corrupcion interna alta + efectividad promedio baja (fondos que no
  // llegan). Penaliza coverageRate de los 3 grupos temporalmente (el
  // escandalo paraliza la operacion mientras se investiga) Y presiona
  // transparencia de inmediato (regimeMetrics, campo acumulativo — mismo
  // patron que IMPUNITY_SCANDAL con judicialIndependence).
  WELFARE_FRAUD_CORRUPTION_THRESHOLD: 50,
  WELFARE_FRAUD_EFFECTIVENESS_THRESHOLD: 30,
  WELFARE_FRAUD_BASE_PROB: 0.05,
  WELFARE_FRAUD_COVERAGE_PENALTY: 12,
  WELFARE_FRAUD_DURATION_MONTHS: 3,
  WELFARE_FRAUD_TRANSPARENCY_PENALTY: -4,

  // Crisis 2: Protesta de grupo marginado (MARGINALIZED_GROUP_PROTEST) — el
  // grupo con peor cobertura sostenida + pobreza nacional alta. Mismo patron
  // que TEACHER_STRIKE (afecta al peor, no un umbral fijo compartido):
  // penaliza effectivenessRate de ese grupo temporalmente (el aparato estatal
  // desvia recursos a contener la protesta en vez de ejecutar el programa).
  MARGINALIZED_GROUP_PROTEST_COVERAGE_THRESHOLD: 25,
  MARGINALIZED_GROUP_PROTEST_POVERTY_THRESHOLD: 45,
  MARGINALIZED_GROUP_PROTEST_BASE_PROB: 0.05,
  MARGINALIZED_GROUP_PROTEST_EFFECTIVENESS_PENALTY: 12,
  MARGINALIZED_GROUP_PROTEST_DURATION_MONTHS: 3,

  // ─── Ministerio de Infraestructura — catalogo (F5.1, Fase 5) ──────────────
  // Primer ministerio de Fase 2/5: no profundiza uno de los 8 originales,
  // SIEMBRA uno nuevo (INFRASTRUCTURE, ya en el enum MinistryKey desde el
  // inicio del proyecto, nunca creado en game-factory). Catalogo de 6 tipos
  // (ENERGY/WATER/ROADS/RAIL/INTERNET/HOUSING, ya en el enum
  // InfrastructureType) con coveragePercent y condition. 2 sub-decisiones:
  // inversionMantenimiento (0=obra nueva, 100=mantenimiento preventivo) y
  // priorizacionUrbanoRural (0=rural, 100=urbano) — cada tipo tiene una
  // afinidad urbana/rural propia (INFRASTRUCTURE_URBAN_WEIGHT), asi que
  // priorizar un extremo maximiza cobertura en los tipos afines y descuida
  // los opuestos (tension real, no una sola palanca que sube todo).
  INFRASTRUCTURE_COVERAGE_BASE: 35,
  INFRASTRUCTURE_COVERAGE_EFFICIENCY_FACTOR: 0.4,
  /** Bono a coveragePercent por alineacion entre priorizacionUrbanoRural y la afinidad natural del tipo. */
  INFRASTRUCTURE_COVERAGE_ALIGNMENT_FACTOR: 15,
  /** Bono a coveragePercent por priorizar obra nueva (inversionMantenimiento baja). */
  INFRASTRUCTURE_COVERAGE_NEW_CONSTRUCTION_FACTOR: 10,

  INFRASTRUCTURE_CONDITION_BASE: 40,
  INFRASTRUCTURE_CONDITION_EFFICIENCY_FACTOR: 0.3,
  /** Bono a condition por priorizar mantenimiento preventivo (inversionMantenimiento alta). */
  INFRASTRUCTURE_CONDITION_MAINTENANCE_FACTOR: 20,

  /** Afinidad urbana natural de cada tipo (0=rural, 100=urbano) — usada para calcular alignment con priorizacionUrbanoRural. */
  INFRASTRUCTURE_URBAN_WEIGHT: {
    ENERGY: 50,
    WATER: 30,
    ROADS: 20,
    RAIL: 80,
    INTERNET: 70,
    HOUSING: 60,
  },

  // BUGFIX aplicado desde el dia 1 (ver EDUCATION_CATALOG_DRIFT_RATE):
  // coveragePercent/condition CONVERGEN hacia el objetivo de formula en vez
  // de saltar de golpe, para que el bono de los programas (PASO 4c) no se
  // borre en el mismo turno cuando PASO 8 recalcula el catalogo.
  INFRASTRUCTURE_CATALOG_DRIFT_RATE: 0.35,

  // ─── PIB con bono de infraestructura (F5.1) ───────────────────────────────
  // gdp_final = calculateGDPWithSectors(state) × (1 + INFRA_GDP_BONUS_FACTOR × calidadPonderada)
  // calidadPonderada = promedio(coveragePercent × condition / 100) de los 6 tipos.
  INFRASTRUCTURE_GDP_BONUS_FACTOR: 0.15,

  // ─── Programas operativos de Infraestructura (F5.1) ───────────────────────
  PROGRAM_RURAL_ELECTRIFICATION_PROGRAM_COST: 6_000_000,
  PROGRAM_BROADBAND_EXPANSION_PROGRAM_COST: 5_500_000,
  PROGRAM_INFRASTRUCTURE_MAINTENANCE_PROGRAM_COST: 5_000_000,

  RURAL_ELECTRIFICATION_COVERAGE_INCREASE: 0.8,
  RURAL_ELECTRIFICATION_COVERAGE_MAX: 90,
  BROADBAND_EXPANSION_COVERAGE_INCREASE: 0.8,
  BROADBAND_EXPANSION_COVERAGE_MAX: 90,
  /** INFRASTRUCTURE_MAINTENANCE_PROGRAM sube condition en los 6 tipos. */
  INFRASTRUCTURE_MAINTENANCE_CONDITION_INCREASE: 0.6,
  INFRASTRUCTURE_MAINTENANCE_CONDITION_MAX: 90,

  // ─── Recurso cross-ministry: consumo de infrastructure_capacity (F5.1) ────
  // INFRASTRUCTURE consume infrastructure_capacity (producido por Defensa
  // desde F3.4, sin consumidor hasta ahora — "espera a Infraestructura
  // (Fase 5)", cierra ese TODO explicito). Demanda proporcional a la
  // cobertura total en expansion (mas obra nueva consume mas capacidad).
  INFRASTRUCTURE_CAPACITY_DEMAND_FACTOR: 0.06,

  // ─── Division regional (F5.1) — lectura, sin reemplazar el agregado nacional ──
  // calculateRegionalPoverty(region, nationalPovertyRate) combina el
  // agregado nacional con el perfil propio de la region — no reemplaza
  // newState.povertyRate (que sigue siendo el agregado nacional que leen
  // el resto de sistemas), es una capa de LECTURA nueva para UI/analisis.
  REGIONAL_POVERTY_NATIONAL_WEIGHT: 0.5,
  REGIONAL_POVERTY_LOCAL_WEIGHT: 0.5,

  // ─── Crisis de Infraestructura (F5.1) ──────────────────────────────────────

  // Crisis 1: Colapso de infraestructura (INFRASTRUCTURE_COLLAPSE) — el tipo
  // con peor condition sostenida (subinversion cronica) falla. Penaliza
  // coveragePercent de ese tipo temporalmente + golpe puntual de tesoreria
  // (reparacion de emergencia), mismo patron que EQUIPMENT_CRISIS.
  INFRASTRUCTURE_COLLAPSE_CONDITION_THRESHOLD: 25,
  INFRASTRUCTURE_COLLAPSE_BASE_PROB: 0.05,
  INFRASTRUCTURE_COLLAPSE_COVERAGE_PENALTY: 15,
  INFRASTRUCTURE_COLLAPSE_DURATION_MONTHS: 3,
  INFRASTRUCTURE_COLLAPSE_TREASURY_COST: 7_000_000,

  // Crisis 2: Apagon nacional (BLACKOUT_CRISIS) — ENERGY con condition Y
  // coverage criticos a la vez. Efecto inmediato (sin duracion, como
  // BANK_RUN): penaliza productivity de los 3 sectores economicos (un
  // apagon detiene fabricas, comercio y hasta el campo mecanizado por
  // igual) — cruza a economic-sectors.ts, mismo criterio que otras crisis
  // que tocan campos compartidos de otro ministerio directamente.
  BLACKOUT_CRISIS_CONDITION_THRESHOLD: 20,
  BLACKOUT_CRISIS_COVERAGE_THRESHOLD: 30,
  BLACKOUT_CRISIS_BASE_PROB: 0.04,
  BLACKOUT_CRISIS_PRODUCTIVITY_PENALTY: 8,

  // ─── Geopolítica (F5.2, Fase 5, PHASE2.md §1) ──────────────────────────────
  // Segunda sesion de Fase 5, "mayor impacto de fase 2" segun PHASE2.md.
  // Cierra el bucle que SPEC §4.6 define pero el motor nunca implemento:
  // la deriva autoritaria no tenia NINGUN costo externo. Resuelve el TODO
  // explicito en TRADE_SANCTIONS_MULTIPLIER (arriba): sanctionsMultiplier
  // pasa de ser un valor fijo (1.0) a derivarse de calculateRegimeType
  // (misma clasificacion que usa snapshot.ts, recalculada aqui porque
  // regimeType no se persiste en GameState). No se creo el ministerio
  // FOREIGN_AFFAIRS en esta sesion (PHASE2.md ordena Geopolitica ANTES de
  // "ministerios nuevos") — Country/Treaty se modelan como mecanica
  // automatica derivada de politica domestica, sin panel de decisiones
  // propio todavia.
  //
  // Multiplicador de sanciones por regimen (SPEC §4.6 "consecuencias del
  // regimen"): plena/defectuosa = comercio favorable, hibrido = neutral,
  // autoritario = "sanciones suaves", dictadura/fallido = "sanciones duras".
  GEOPOLITICS_SANCTIONS_BY_REGIME: {
    "Democracia plena": 0.85,
    "Democracia defectuosa": 0.95,
    "Régimen híbrido": 1.0,
    "Autoritarismo electoral": 1.2,
    "Dictadura": 1.5,
    "Estado fallido": 1.7,
  },

  // Bono/penalidad de inversion extranjera por regimen (SPEC §4.6:
  // "Democracia plena: inversion extranjera +20%"). Antes multiplicaba el PIB directamente; tras la fusion con el
  // modelo de inversion extranjera (foreign-investment.ts) entra al clima de negocios (FDI_W_REGIME) y el PIB lo
  // recibe a traves del indice acumulado (FDI_GDP_EFFECT), con inercia, en vez de un salto de nivel por regimen.
  GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME: {
    "Democracia plena": 0.2,
    "Democracia defectuosa": 0.08,
    "Régimen híbrido": 0,
    "Autoritarismo electoral": -0.1,
    "Dictadura": -0.25,
    "Estado fallido": -0.4,
  },

  // ─── Catalogo de paises vecinos (F5.2) ─────────────────────────────────────
  // relationStatus es un enum discreto (ALLY/NEUTRAL/HOSTILE), no un numero
  // — no puede usar drift continuo (EDUCATION_CATALOG_DRIFT_RATE) como los
  // catalogos de la Fase 3. En su lugar, cada mes hay una probabilidad de
  // avanzar UN escalon (no saltar directo) hacia el estado objetivo que
  // implica el regimen actual — mismo espiritu de "no saltar de golpe",
  // adaptado a un campo categorico.
  GEOPOLITICS_RELATION_SHIFT_PROB: 0.15,
  GEOPOLITICS_NEIGHBOR_COUNT: 5,

  // ─── Crisis de Geopolitica (F5.2) ───────────────────────────────────────────
  // Aislamiento diplomatico (DIPLOMATIC_ISOLATION) — mayoria de paises en
  // relacion HOSTILE + regimen autoritario/dictatorial. Efecto inmediato
  // (sin duracion, como BANK_RUN): golpe puntual al PIB (via penalizar
  // productivity de SERVICES, el sector mas expuesto al comercio exterior),
  // mismo criterio que BLACKOUT_CRISIS cruzando a economicSectors.
  DIPLOMATIC_ISOLATION_HOSTILE_SHARE_THRESHOLD: 0.6,
  DIPLOMATIC_ISOLATION_BASE_PROB: 0.05,
  DIPLOMATIC_ISOLATION_SERVICES_PRODUCTIVITY_PENALTY: 10,

  // ─── Resto de Fase 2 (F5.3): 5 ministerios nuevos ──────────────────────────
  // Última sesión de Fase 5, cierra PHASE2.md. A diferencia de los 7
  // ministerios de Fase 3 (núcleo común completo: catálogo + programas +
  // recurso + crisis), PHASE2.md pide para estos 5 una integración MÁS
  // LIGERA — "agregar sub-decisiones, conectar a indicadores existentes" —
  // no un sistema completo cada uno. Full núcleo común queda como
  // candidato de una eventual Fase 4 si alguno de estos 5 es elegido.
  // Cada uno se conecta a UN indicador existente via una funcion wrapper
  // (mismo patron de extension que calculateGDPWithSectors → WithInfra
  // → WithGeopolitics), sin tocar la formula legacy.

  // FOREIGN_AFFAIRS: modula la velocidad de las relaciones diplomaticas
  // (GEOPOLITICS_RELATION_SHIFT_PROB, F5.2) — cierra la limitacion
  // documentada explicitamente en esa sesion ("Country/Treaty sin
  // ministerio dueño"). Un ministerio eficiente acelera el avance.
  FOREIGN_AFFAIRS_SHIFT_PROB_BONUS_FACTOR: 0.15,

  // ENVIRONMENT: calidad ambiental (regulacion + inversion en energias
  // limpias) afecta el rendimiento agricola — PHASE2.md §8: "contaminacion,
  // emisiones... conectar a salud, agricultura, eventos". Se conecta a
  // Agricultura (F3.6) en vez de Salud para no tocar el sistema de
  // enfermedades, mucho mas sensible y con tests extensos.
  ENVIRONMENT_QUALITY_BASE: 40,
  ENVIRONMENT_QUALITY_EFFICIENCY_FACTOR: 0.35,
  ENVIRONMENT_QUALITY_REGULATION_FACTOR: 0.25,
  /** Cuanto de la calidad ambiental (0-1) se traduce en bono/penalidad de seguridad alimentaria. */
  ENVIRONMENT_FOOD_SECURITY_FACTOR: 8,

  // ─── Crisis: NATURAL_DISASTER (cierra PHASE2.md #8 "desastres naturales
  // intensificados", sept 2026) ────────────────────────────────────────────
  // Unico ministerio de los 9 sembrados sin ningun CrisisDetector propio
  // hasta ahora. Calidad ambiental baja (bajo BASE=40, señal de
  // subinversion) intensifica el riesgo de un desastre natural — efecto
  // inmediato (sin duracion, como BLACKOUT_CRISIS/BANK_RUN) sobre
  // infrastructureLevel de una region RURAL al azar (las mas expuestas a
  // inundaciones/sequias). Mismo campo directamente mutable que ya usan
  // las Capas A/LRD de Fase 4 — se recupera con AGRICULTURE_IRRIGATION_
  // SYSTEM_CONSTRUCTION o el plan nacional, cerrando un loop tematico con
  // ese trabajo.
  // 50, no 35: calculateEnvironmentalQuality nunca baja de ENVIRONMENT_
  // QUALITY_BASE=40 (ministryImpact/regulacion solo SUMAN, nunca restan) —
  // un umbral por debajo de 40 nunca dispararia. 50 separa con margen un
  // escenario de gestion mala (efficiency/regulacion bajos, quality~41-45)
  // de uno bueno (quality~60-70).
  NATURAL_DISASTER_QUALITY_THRESHOLD: 50,
  NATURAL_DISASTER_BASE_PROB: 0.05,
  NATURAL_DISASTER_INFRA_PENALTY: 15,

  // ─── Emisiones como concepto propio (cierra otro tercio de PHASE2.md #8,
  // sept 2026) ─────────────────────────────────────────────────────────────
  // Antes, "calidad ambiental" era un solo indicador agregado (regulacion +
  // eficiencia ministerial). Ahora se desglosa un concepto propio,
  // `calculateEmissionsLevel`: la actividad industrial (Economia,
  // EconomicSectorState INDUSTRIAL) y agroindustrial (Agricultura,
  // AgricultureSectorState AGROINDUSTRY) generan emisiones — mismo patron
  // de "leer un campo ya calculado por otro ministerio sin duplicar
  // calculo" que el resto del proyecto. La regulacion ambiental MITIGA
  // (no elimina) las emisiones por unidad de actividad — mas regulacion
  // significa produccion mas limpia, no menos produccion. Extiende
  // calculateEnvironmentalQuality (legacy, sin cambios) con un nuevo
  // wrapper `calculateEnvironmentalQualityWithEmissions` — mismo patron de
  // cadena que el resto del proyecto (GDP, crimen, educacion, etc.):
  // el legacy sigue calculando la base, esta capa resta la penalidad.
  EMISSIONS_INDUSTRIAL_FACTOR: 0.6,
  EMISSIONS_AGROINDUSTRY_FACTOR: 0.4,
  /** Cuanto reduce la regulacion las emisiones por unidad de actividad (0-1: 100 de regulacion = -EMISSIONS_REGULATION_MITIGATION*100% de emisiones). */
  EMISSIONS_REGULATION_MITIGATION: 0.5,
  /** Cuantos puntos de calidad ambiental resta el nivel de emisiones (0-100) en su maximo. */
  EMISSIONS_QUALITY_PENALTY_FACTOR: 20,

  // ─── Ambiente — núcleo común (profundización de F5.3, sept 2026) ──────────
  // Primer catálogo real de Ambiente: PollutionSourceState (AIR/WATER/SOIL).
  // Corrige de paso un hallazgo real: `inversionEnergiasLimpias` era una
  // sub-decision sembrada (game-factory.ts) y renderizada en UI
  // (sub-decisions.tsx) pero SIN NINGUN efecto en el motor — 0 ocurrencias
  // en environment.ts antes de esta sesion. Tension real, 2 palancas con
  // cobertura distinta por medio: `inversionEnergiasLimpias` mitiga fuerte
  // AIR (menos combustion fosil), debil WATER, nada SOIL (no hay energia
  // limpia que reduzca contaminacion de suelo); `regulacionAmbiental` mitiga
  // las 3, mejor WATER/SOIL (limites a vertidos/agroquimicos) que AIR — hacen
  // falta AMBAS palancas para cubrir los 3 medios, ninguna sola alcanza.
  POLLUTION_BASE: 30,
  POLLUTION_INDUSTRIAL_AIR_FACTOR: 0.5,
  POLLUTION_INDUSTRIAL_WATER_FACTOR: 0.25,
  POLLUTION_AGRO_WATER_FACTOR: 0.3,
  POLLUTION_AGRO_SOIL_FACTOR: 0.5,
  POLLUTION_CLEAN_ENERGY_AIR_MITIGATION: 25,
  POLLUTION_CLEAN_ENERGY_WATER_MITIGATION: 8,
  POLLUTION_REGULATION_AIR_MITIGATION: 8,
  POLLUTION_REGULATION_WATER_MITIGATION: 20,
  POLLUTION_REGULATION_SOIL_MITIGATION: 20,
  POLLUTION_CATALOG_DRIFT_RATE: 0.15,

  /** Nuevo final de la cadena de calidad ambiental: penalidad adicional por el promedio de los 3 medios (0-100), encima de la ya existente por emisiones. Moderado a proposito para no duplicar el castigo — emisiones y contaminacion miden cosas relacionadas pero no identicas (flujo de actividad vs. estado acumulado por medio). */
  POLLUTION_QUALITY_PENALTY_FACTOR: 15,

  /** Recurso: Ambiente consume infrastructure_capacity (2do consumidor junto a Infraestructura) para proyectos de energia limpia, proporcional a inversionEnergiasLimpias. */
  ENVIRONMENT_CLEAN_ENERGY_INFRA_DEMAND_FACTOR: 0.15,

  /** Programa: monitoreo de calidad del aire — baja pollutionLevel AIR hacia un minimo. */
  PROGRAM_AIR_QUALITY_MONITORING_COST: 4_000_000,
  AIR_QUALITY_MONITORING_POLLUTION_MIN: 15,
  AIR_QUALITY_MONITORING_POLLUTION_DECREASE: 1.5,

  /** Programa: tratamiento de agua — baja pollutionLevel WATER hacia un minimo. */
  PROGRAM_WATER_TREATMENT_COST: 4_500_000,
  WATER_TREATMENT_POLLUTION_MIN: 15,
  WATER_TREATMENT_POLLUTION_DECREASE: 2,

  /** Programa: reforestación — baja pollutionLevel SOIL hacia un minimo, y da un bono MENOR a AIR (los bosques tambien absorben carbono). */
  PROGRAM_REFORESTATION_COST: 5_000_000,
  REFORESTATION_SOIL_POLLUTION_MIN: 15,
  REFORESTATION_SOIL_POLLUTION_DECREASE: 2,
  REFORESTATION_AIR_POLLUTION_DECREASE: 0.5,

  /** Crisis: contaminacion del agua — WATER muy alto daña temporalmente el yield de AGROINDUSTRY (mismo patron remainingMonths que TEACHER_STRIKE/LABOR_STRIKE_WAVE). Sin tocar Salud, mismo criterio ya documentado (PHASE2.md #8). */
  WATER_CONTAMINATION_THRESHOLD: 70,
  WATER_CONTAMINATION_BASE_PROB: 0.1,
  WATER_CONTAMINATION_YIELD_PENALTY: 8,
  WATER_CONTAMINATION_DURATION_MONTHS: 3,

  // LABOR: regulacion laboral + capacitacion mueven el desempleo real —
  // extiende calculateUnemployment (legacy, indicators.ts) igual que
  // Agricultura extendio calculateFoodSecurity en F3.6.
  LABOR_UNEMPLOYMENT_EFFICIENCY_FACTOR: 0.02,
  /** Capacitacion baja desempleo (mejor empleabilidad); regulacion muy protectora lo sube un poco (rigidez del mercado). */
  LABOR_TRAINING_UNEMPLOYMENT_REDUCTION: 3,
  LABOR_REGULATION_RIGIDITY_PENALTY: 1.5,

  // ─── Trabajo — núcleo común (profundización de F5.3, sept 2026) ───────────
  // Catálogo LaborSegmentState (FORMAL/INFORMAL — misma excepción de 2
  // categorías que Agricultura F3.6: el ministerio solo tiene 2
  // sub-decisiones reales). Tensión real, no una sola palanca: regulación
  // protectora sube el bienestar del segmento FORMAL pero empuja actividad
  // hacia el INFORMAL (rigidez → informalidad, mismo signo que ya usaba el
  // wrapper legacy de arriba); capacitación contrarresta formalizando
  // trabajadores, atenuada por escasez de instructores (consume `teachers`,
  // compite con la demanda propia de Educación — mismo patrón de escasez que
  // `calculateTeacherFactor`, education.ts).
  LABOR_FORMAL_SHARE_BASE: 60,
  /** Multiplica training(0-1) x ministryImpact(tipicamente 10-80) x trainingFactor(0.5-1) — mismo orden de magnitud que EDUCATION_EDU_FACTOR (indicators.ts no divide ministryImpact por 100, se usa directo). */
  LABOR_FORMALIZATION_TRAINING_FACTOR: 0.3,
  LABOR_INFORMALITY_RIGIDITY_PENALTY: 20,
  LABOR_FORMAL_SHARE_MIN: 15,
  LABOR_FORMAL_SHARE_MAX: 90,
  /** Drift hacia el objetivo de formula (no snap) — misma regla de oro que todo catalogo desde el bugfix de F3.1/F3.2 (54c7fa4). */
  LABOR_CATALOG_DRIFT_RATE: 0.15,

  /** Proteccion social: FORMAL sube con regulacion (derechos exigibles); INFORMAL queda casi fija (sin marco legal que la cubra). */
  LABOR_FORMAL_PROTECTION_BASE: 55,
  /** rigidity(0-1) x ministryImpact(10-80) x factor — mismo criterio de escala que LABOR_FORMALIZATION_TRAINING_FACTOR arriba. */
  LABOR_RIGIDITY_PROTECTION_FACTOR: 0.25,
  LABOR_INFORMAL_PROTECTION_BASE: 12,
  /** ministryImpact(10-80) x factor — deliberadamente chico: el segmento INFORMAL apenas se beneficia de la gestion ministerial, sin marco legal que lo cubra. */
  LABOR_INFORMAL_PROTECTION_MINISTRY_FACTOR: 0.05,

  /** Productividad: capacitacion sube la FORMAL (mano de obra calificada usa mejor equipo/proceso); INFORMAL apenas se beneficia (sin acceso a la misma inversion). */
  LABOR_FORMAL_PRODUCTIVITY_BASE: 55,
  LABOR_PRODUCTIVITY_TRAINING_FACTOR: 0.25,
  LABOR_INFORMAL_PRODUCTIVITY_BASE: 35,
  LABOR_INFORMAL_PRODUCTIVITY_MINISTRY_FACTOR: 0.05,

  /** Demanda de instructores (recurso `teachers`, compite con Educacion) proporcional a la inversion en capacitacion. Analogo a calculateTeacherDemand. */
  LABOR_TRAINER_DEMAND_FACTOR: 0.00003,

  /** El segmento INFORMAL absorbe buscadores de empleo que de otro modo estarian desempleados — baja el desempleo MEDIDO, no lo "resuelve" (sin proteccion/impuestos). Extiende calculateUnemploymentWithLabor (legacy, sin cambios) con un nuevo wrapper final que lee el catalogo. */
  LABOR_INFORMALITY_ABSORPTION_FACTOR: 5,

  /** Programa: incentivos a la formalizacion — sube share FORMAL hacia un maximo. */
  PROGRAM_FORMALIZATION_INCENTIVE_COST: 5_000_000,
  FORMALIZATION_INCENTIVE_SHARE_MAX: 85,
  FORMALIZATION_INCENTIVE_SHARE_INCREASE: 1.5,

  /** Programa: seguro de desempleo — sube protectionCoverage FORMAL hacia un maximo (requiere registro formal, por eso no toca INFORMAL). */
  PROGRAM_UNEMPLOYMENT_INSURANCE_COST: 5_500_000,
  UNEMPLOYMENT_INSURANCE_PROTECTION_MAX: 85,
  UNEMPLOYMENT_INSURANCE_PROTECTION_INCREASE: 2,

  /** Programa: formacion vocacional — sube productivity en AMBOS segmentos hacia un maximo (a diferencia de los otros 2, beneficia a toda la fuerza laboral, formal e informal por igual). */
  PROGRAM_VOCATIONAL_TRAINING_COST: 4_500_000,
  VOCATIONAL_TRAINING_PRODUCTIVITY_MAX: 80,
  VOCATIONAL_TRAINING_PRODUCTIVITY_INCREASE: 1.5,

  /** Crisis: ola de huelgas — proteccion FORMAL muy baja + desempleo alto detonan huelgas que golpean productivity FORMAL temporalmente (mismo patron remainingMonths que TEACHER_STRIKE/CAPITAL_FLIGHT). */
  LABOR_STRIKE_WAVE_PROTECTION_THRESHOLD: 30,
  LABOR_STRIKE_WAVE_UNEMPLOYMENT_THRESHOLD: 15,
  LABOR_STRIKE_WAVE_BASE_PROB: 0.12,
  LABOR_STRIKE_WAVE_PRODUCTIVITY_PENALTY: 10,
  LABOR_STRIKE_WAVE_DURATION_MONTHS: 2,

  /** Crisis: repunte de informalidad — INFORMAL share muy alto erosiona la recaudacion (golpe puntual de tesoreria, mismo patron inmediato que BANK_RUN). */
  LABOR_INFORMALITY_SURGE_SHARE_THRESHOLD: 70,
  LABOR_INFORMALITY_SURGE_BASE_PROB: 0.1,
  LABOR_INFORMALITY_SURGE_TREASURY_LOSS_RATIO: 0.015,

  // CULTURE: inversion cultural como pluralismo blando — toca
  // regimeMetrics.politicalPluralism directamente (campo acumulativo via
  // deltas, mismo patron seguro que applyDrugPolicyRegimePressure en
  // security.ts), no calculateGeneralApproval (usado en multiples puntos
  // sensibles de turn.ts: mociones de censura, resultado electoral — demasiado
  // riesgo para envolverlo en una sesion de alcance ligero).
  CULTURE_INVESTMENT_THRESHOLD: 60,
  CULTURE_PLURALISM_BONUS: 0.4,
  CULTURE_DISINVESTMENT_THRESHOLD: 20,
  CULTURE_PLURALISM_PENALTY: -0.3,

  // SCIENCE_TECH: produce el recurso `engineers` (ya declarado en
  // RESOURCE_TYPES desde F3.1) — entrada propia en MINISTRY_RESOURCE_
  // PROFILES, sumada nacionalmente junto a la de Educacion (mismo recurso,
  // dos productores, ver calculateResourceFlows: suma por tipo across
  // ministerios). vinculacionUniversidades premia la sinergia con Educacion.
  SCIENCE_TECH_ENGINEER_PRODUCTION_FACTOR: 0.35,

  // ─── Ciencia y Tecnología — núcleo común (profundización de F5.3, sept 2026) ──
  // Catálogo ScienceFieldState (BASIC/APPLIED — misma excepción de 2
  // categorías que Trabajo/Agricultura: el ministerio solo tenia 2
  // sub-decisiones reales; se agrega una 3ra, `enfoqueAplicado`, para
  // repartir el presupuesto entre ambos campos). Tensión real: la
  // investigación básica alimenta el TECHO de la aplicada vía un termino
  // de "spillover" que lee el outputIndex de BASIC del turno ANTERIOR (no
  // el mismo turno, para evitar dependencia circular) — descuidarla mucho
  // tiempo termina limitando tambien lo aplicado, aunque toda la inversion
  // se concentre ahi.
  SCIENCE_FIELD_SHARE_BASELINE: 50,
  SCIENCE_OUTPUT_BASE: 35,
  /** investment(0-1) x ministryImpact(10-80 tipico) x shareFactor(0-2) — mismo orden de magnitud que EDUCATION_EDU_FACTOR (ministryImpact se usa directo, sin dividir por 100). */
  SCIENCE_INVESTMENT_FACTOR: 0.3,
  /** outputIndex BASIC del turno anterior (0-100) x este factor = termino que se suma al target de APPLIED. */
  SCIENCE_BASIC_TO_APPLIED_SPILLOVER: 0.25,
  SCIENCE_FIELD_CATALOG_DRIFT_RATE: 0.15,

  /** Comercializacion: BASIC se mantiene casi fija y baja (no busca patentar); APPLIED sube con vinculacion universitaria (transferencia tecnologica). */
  SCIENCE_BASIC_COMMERCIALIZATION_BASE: 8,
  SCIENCE_APPLIED_COMMERCIALIZATION_BASE: 20,
  SCIENCE_UNIVERSITY_LINKAGE_COMMERCIALIZATION_FACTOR: 0.3,

  /** Demanda de industrial_output (equipo de laboratorio) proporcional al outputIndex de APPLIED — reutiliza el recurso existente (Economia F3.2) en vez de crear uno nuevo. */
  SCIENCE_LAB_EQUIPMENT_DEMAND_FACTOR: 0.15,

  /** Programa: subsidios a investigacion basica — sube outputIndex BASIC hacia un maximo. */
  PROGRAM_RESEARCH_GRANTS_COST: 5_000_000,
  RESEARCH_GRANTS_OUTPUT_MAX: 85,
  RESEARCH_GRANTS_OUTPUT_INCREASE: 1.5,

  /** Programa: oficina de transferencia tecnologica — sube commercializationRate APPLIED hacia un maximo. */
  PROGRAM_TECH_TRANSFER_OFFICE_COST: 4_500_000,
  TECH_TRANSFER_OFFICE_COMMERCIALIZATION_MAX: 75,
  TECH_TRANSFER_OFFICE_COMMERCIALIZATION_INCREASE: 2,

  /** Programa: colaboracion internacional — sube outputIndex en AMBOS campos hacia un maximo (a diferencia de los otros 2, beneficia basica y aplicada por igual). */
  PROGRAM_INTERNATIONAL_COLLABORATION_COST: 5_500_000,
  INTERNATIONAL_COLLABORATION_OUTPUT_MAX: 80,
  INTERNATIONAL_COLLABORATION_OUTPUT_INCREASE: 1.5,

  /** Crisis: estancamiento cientifico — BASIC muy descuidado por un tiempo colapsa tambien el output APPLIED (el spillover se corta de golpe), penalidad temporal (mismo patron remainingMonths que TEACHER_STRIKE/LABOR_STRIKE_WAVE). */
  RESEARCH_STAGNATION_BASIC_THRESHOLD: 25,
  RESEARCH_STAGNATION_BASE_PROB: 0.12,
  RESEARCH_STAGNATION_APPLIED_PENALTY: 12,
  RESEARCH_STAGNATION_DURATION_MONTHS: 3,

  /** Crisis: escandalo de fraude de patentes — corrupcion interna alta + comercializacion muy acelerada en APPLIED detonan un escandalo (patentes apuradas sin validacion real). Inmediato, golpea transparencia (mismo patron que WELFARE_FRAUD_SCANDAL) y resetea de un tiron la comercializacion APPLIED. */
  PATENT_FRAUD_CORRUPTION_THRESHOLD: 40,
  PATENT_FRAUD_COMMERCIALIZATION_THRESHOLD: 60,
  PATENT_FRAUD_BASE_PROB: 0.1,
  PATENT_FRAUD_TRANSPARENCY_PENALTY: -4,
  PATENT_FRAUD_COMMERCIALIZATION_RESET: 20,

  // ─── Rebalanceo de presupuesto (F5.3) ──────────────────────────────────────
  // Los 5 ministerios nuevos entran con presupuesto bajo (expanden opciones,
  // no reemplazan gasto de los ministerios ya profundizados). Los 8 originales
  // conservan sus proporciones y ceden lugar proporcionalmente (ver
  // generateMinistries); estos 5 pesos, más 5 de Infraestructura, salen de los 100.
  // 2,4 cada uno: con el total inicial (~93 % tras sueldos y Contraloría) queda sobre
  // el piso MIN_BUDGET_PERCENT (2 %) que el motor impone a todo ministerio.
  PHASE2_MINISTRY_BUDGET: {
    FOREIGN_AFFAIRS: 2.4,
    ENVIRONMENT: 2.4,
    LABOR: 2.4,
    CULTURE: 2.4,
    SCIENCE_TECH: 2.4,
  },

  // ─── Demografía detallada (PHASE2.md §6) ────────────────────────────────────
  // Único ítem de PHASE2.md que requiere modelo nuevo (PopulationSegment,
  // migración) — quedó fuera de alcance de F5.3 por tamaño. Catálogo de 3
  // tramos etarios (CHILDREN 0-14/WORKING_AGE 15-64/ELDERLY 65+, mapea con
  // los grupos de SocialProgramCoverage — F3.7) con un modelo de flujo
  // demográfico puro: envejecimiento entre tramos + nacimientos + muertes,
  // conectado a Salud y Desarrollo Social (PHASE2.md lo pide explícito).
  // NO usa el patrón "drift hacia fórmula" de la Fase 3 — ningún programa
  // toca este catálogo directamente en PASO 4c, es un flujo autocontenido
  // (la tasa de transición ENTRE tramos ya es la pacing mechanism natural).

  /** Duración promedio en el tramo CHILDREN (años) antes de pasar a WORKING_AGE. */
  DEMOGRAPHICS_CHILDHOOD_YEARS: 15,
  /** Duración promedio en el tramo WORKING_AGE (años) antes de pasar a ELDERLY. */
  DEMOGRAPHICS_WORKING_AGE_YEARS: 50,

  DEMOGRAPHICS_BIRTH_RATE_BASE: 15,
  DEMOGRAPHICS_BIRTH_RATE_HEALTH_FACTOR: 0.04,
  /** Cobertura de CHILDREN (SocialProgramCoverage, F3.7) incentiva la natalidad (apoyo a familias). */
  DEMOGRAPHICS_BIRTH_RATE_CHILD_COVERAGE_FACTOR: 0.03,

  DEMOGRAPHICS_CHILDREN_DEATH_RATE_BASE: 8,
  DEMOGRAPHICS_WORKING_AGE_DEATH_RATE_BASE: 4,
  DEMOGRAPHICS_ELDERLY_DEATH_RATE_BASE: 45,
  DEMOGRAPHICS_DEATH_RATE_HEALTH_FACTOR: 0.15,
  /** Cobertura de CHILDREN/ELDERLY (SocialProgramCoverage, F3.7) baja la mortalidad de ese tramo especifico. */
  DEMOGRAPHICS_DEATH_RATE_COVERAGE_FACTOR: 0.1,

  // ─── Esperanza de vida con calidad demográfica ─────────────────────────────
  // calculateLifeExpectancyWithDemographics extiende calculateLifeExpectancy
  // (legacy, indicators.ts) — mismo patrón de cadena de wrappers que PIB/
  // seguridad alimentaria/desempleo. deathRate ponderado por tramo, más alto
  // que el baseline implícito de la fórmula legacy, resta esperanza de vida;
  // más bajo (mejor calidad demográfica), la suma.
  DEMOGRAPHICS_LE_BASELINE_WEIGHTED_DEATH_RATE: 12,
  DEMOGRAPHICS_LE_FACTOR: 0.08,

  // ─── Economía Capa A — regional (Fase 4, sept 2026) ────────────────────────
  // calculateRegionalDispersionPenalty (infrastructure.ts) penaliza el PIB
  // cuando la infraestructura esta muy concentrada en pocas regiones. Acotado
  // para no dominar el calculo del PIB (mismo espiritu que
  // GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME).
  REGIONAL_GDP_DISPERSION_FACTOR: 0.4,
  REGIONAL_GDP_DISPERSION_CAP: 0.05,

  // ─── Economía — comercio exterior (F4.3, Fase 4, sept 2026) ────────────────
  // Primer bien de EXPORT del juego: Economía exporta una fracción del stock
  // acumulado de industrial_output (resourceStocks) que Agricultura no
  // consume — un consumidor mas para un recurso que antes solo decaía
  // (RESOURCE_DECAY_RATE=0.015, muy lento) si nadie lo usaba. Automático, sin
  // sub-decisión de jugador (a diferencia de IMPORT, que sí es ajustable via
  // tradeFlowDecisions).
  // Fracción del stock exportada cada mes (no el 100%: deja margen para el
  // bono de eficiencia por excedente que calculateResourceEfficiency ya
  // otorga, y para que Agricultura siga teniendo de donde consumir).
  ECONOMY_EXPORT_SURPLUS_SHARE: 0.4,
  // Precio por unidad exportada — calibrado para que, con un stock típico de
  // unos pocos miles de unidades tras varios meses de producción sin
  // consumidor pleno, el ingreso mensual sea significativo pero no domine
  // el tesoro (decenas de millones, no miles de millones).
  ECONOMY_EXPORT_UNIT_PRICE: 8000,

  // ─── Seguridad Capa A — regional (F4.5, Fase 4, sept 2026) ─────────────────
  // calculateRegionalAccessCrimePenalty (infrastructure.ts) penaliza/bonifica
  // el crimen segun la dificultad de acceso estatal promedio (accessModifier
  // ponderado por poblacion). Acotado para no dominar el calculo (mismo
  // espiritu que REGIONAL_GDP_DISPERSION_CAP).
  REGIONAL_CRIME_ACCESS_FACTOR: 0.3,
  REGIONAL_CRIME_ACCESS_CAP: 0.05,

  // ─── Educación Capa A — regional (F4.7, Fase 4, sept 2026) ─────────────────
  // calculateRegionalEducationInfrastructureBonus (infrastructure.ts)
  // penaliza/bonifica la calidad educativa segun la infraestructura regional
  // promedio (infrastructureLevel ponderado por poblacion, no accessModifier
  // como en Seguridad — deliberado, ver comentario en infrastructure.ts).
  // Acotado para no dominar el calculo (mismo espiritu que
  // REGIONAL_CRIME_ACCESS_CAP/REGIONAL_GDP_DISPERSION_CAP).
  REGIONAL_EDUCATION_INFRA_FACTOR: 0.3,
  REGIONAL_EDUCATION_INFRA_CAP: 0.05,

  // ─── Defensa Capa A — regional (F4.9, Fase 4, sept 2026) ───────────────────
  // calculateRegionalDefenseCoupRiskModifier (infrastructure.ts) suma un
  // termino ADITIVO (no multiplicativo, a diferencia de las otras Capas A)
  // al riesgo de golpe por dificultad de acceso estatal regional. Asimetrico
  // a proposito: solo penaliza. Calibrado para ser del mismo orden de
  // magnitud que COUP_BASE_RISK (5) — nunca domina el calculo de coupRisk,
  // que ya suma DEFENSE_LOYALTY_COUP_RISK_THRESHOLD×FACTOR (max 18) por el
  // termino base de lealtad.
  REGIONAL_DEFENSE_ACCESS_FACTOR: 10,
  REGIONAL_DEFENSE_ACCESS_CAP: 5,

  // ─── Tratados — ALLIANCE (contenido nuevo, sept 2026) ──────────────────────
  // calculateTreatyGDPBonus (geopolitics.ts) suma un bono al PIB por cada
  // tratado ALLIANCE activo, proporcional al economicPower del país aliado
  // (paises economicamente mas fuertes valen mas como aliados). Acotado
  // (TREATY_ALLIANCE_GDP_BONUS_CAP) para que aliarse con todos los vecinos
  // no infle el PIB sin limite.
  TREATY_ALLIANCE_GDP_BONUS_PER_TREATY: 0.03,
  TREATY_ALLIANCE_GDP_BONUS_CAP: 0.1,

  // ─── Otros tipos de tratado (contenido nuevo, sept 2026) ────────────────────
  // COMMERCIAL: mismo mecanismo que ALLIANCE (bono al PIB proporcional a
  // economicPower) pero elegible tambien con NEUTRAL (un tratado comercial
  // no requiere ser aliado militar) — bono menor por tratado que ALLIANCE,
  // ya que es mas facil de conseguir.
  TREATY_COMMERCIAL_GDP_BONUS_PER_TREATY: 0.02,
  TREATY_COMMERCIAL_GDP_BONUS_CAP: 0.08,

  // NON_AGGRESSION: sin bono al PIB — su efecto es mitigar el riesgo de
  // DIPLOMATIC_ISOLATION (calculateEffectiveHostileShare, geopolitics.ts):
  // un pais HOSTILE con un pacto de no agresion activo no cuenta hacia el
  // share de paises hostiles que dispara la crisis. Permanente una vez
  // firmado (no se rompe si la relacion mejora o empeora despues).

  // ─── LRD propios de Fase 4 (sept 2026) ──────────────────────────────────────
  // Mismo patrón que HOSPITAL_CONSTRUCTION/MEDICAL_RESEARCH (Salud-3A Capa D):
  // registro genérico en LRD_EFFECT_HANDLERS (long-running-decisions.ts), sin
  // tocar turn.ts. Los 4 tocan campos DIRECTAMENTE mutables (resourceStocks,
  // Region.accessModifier/infrastructureLevel) — nunca un campo de catálogo
  // que ya usa el patrón drift (EconomicSector.productivity, SecurityCategory.
  // clearanceRate, etc.), que un recompute de PASO 8 borraría el mismo turno
  // (mismo bug que el bugfix de F3.1/F3.2 — lección aplicada desde el diseño).

  /** Economía: parque industrial — inyección directa al stock de industrial_output. */
  ECONOMY_INDUSTRIAL_PARK_COST: 5_000_000,
  ECONOMY_INDUSTRIAL_PARK_DURATION: 18,
  ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST: 3000,

  // ─── Economía — 2da LRD, regional (2da ronda de profundización, sept 2026) ─
  // A diferencia del parque industrial (nacional), Economía no tenía ninguna
  // LRD regional — la única de las 7 en esa situación (los otros 5 solo
  // tienen LRD regional; Justicia y Salud ya tienen ambas). Zona franca:
  // sube infrastructureLevel de una región elegida, mismo campo que
  // EDUCATION_UNIVERSITY_CONSTRUCTION/AGRICULTURE_IRRIGATION_SYSTEM_
  // CONSTRUCTION — alimenta directamente calculateRegionalDispersionPenalty
  // (Economía Capa A, F4.1): subir la infraestructura de la región más
  // rezagada reduce la desviación estándar regional y por tanto la
  // penalización al PIB.
  ECONOMY_FREE_TRADE_ZONE_COST: 5_500_000,
  ECONOMY_FREE_TRADE_ZONE_DURATION: 16,
  ECONOMY_FREE_TRADE_ZONE_INFRA_BOOST: 15,

  /** Seguridad: academia de policía — reduce accessModifier de una región elegida. */
  SECURITY_POLICE_ACADEMY_COST: 4_000_000,
  SECURITY_POLICE_ACADEMY_DURATION: 15,
  SECURITY_POLICE_ACADEMY_ACCESS_REDUCTION: 0.15,

  // ─── Seguridad — 2da LRD, nacional (2da ronda de profundización, sept 2026) ─
  // A diferencia de la academia de policía (regional), esta LRD no toma
  // parametros de región — mismo espíritu que ECONOMY_INDUSTRIAL_PARK_
  // CONSTRUCTION/MEDICAL_RESEARCH/JUSTICE_JUDICIAL_REFORM (las otras 3 LRD
  // nacionales del juego). Reforma penitenciaria: inyección directa al
  // stock de `prison_capacity` (mismo mecanismo que ECONOMY_INDUSTRIAL_PARK_
  // CONSTRUCTION con industrial_output) — el stock ya se produce mes a mes
  // via calculatePrisonCapacityProduction (security.ts) y lo consume
  // Justicia (F3.5); el boost es adicional al flujo normal. 30 puntos es
  // significativo frente a PRISON_RIOT_CAPACITY_STOCK_THRESHOLD (20): puede
  // sacar de una vez al pais del umbral de motin carcelario.
  SECURITY_PRISON_REFORM_COST: 5_000_000,
  SECURITY_PRISON_REFORM_DURATION: 18,
  SECURITY_PRISON_REFORM_CAPACITY_BOOST: 30,

  /** Educación: universidad — sube infrastructureLevel de una región elegida. */
  EDUCATION_UNIVERSITY_COST: 6_000_000,
  EDUCATION_UNIVERSITY_DURATION: 24,
  EDUCATION_UNIVERSITY_INFRA_BOOST: 15,

  // ─── Educación — 2da LRD, nacional (racha final de 2das LRD, sept 2026) ────
  // A diferencia de Justicia/Economía/Seguridad/Defensa, Educación no tiene
  // un resourceStock propio a escala manejable (teachers/engineers se miden
  // en miles-cientos de miles — un boost del orden de las otras LRD de stock
  // sería negligible, mismo hallazgo que descartó soldiers para Defensa) ni
  // un campo de regimeMetrics propio (a diferencia de judicialIndependence/
  // militarySubordination). Tercer patrón de LRD nacional: en vez de un
  // stock o un regimeMetric, aplica el MISMO campo que su LRD regional
  // (infrastructureLevel) a TODAS las regiones a la vez, con un boost menor
  // por región (más barato por región, pero afecta a todo el país en vez de
  // una sola) — "programa amplio y caro" vs "proyecto puntual y barato".
  EDUCATION_NATIONAL_LITERACY_PROGRAM_COST: 12_000_000,
  EDUCATION_NATIONAL_LITERACY_PROGRAM_DURATION: 30,
  EDUCATION_NATIONAL_LITERACY_PROGRAM_INFRA_BOOST: 8,

  /** Defensa: base militar — reduce accessModifier de una región elegida (proyección de fuerza hacia territorio remoto). */
  DEFENSE_MILITARY_BASE_COST: 5_000_000,
  DEFENSE_MILITARY_BASE_DURATION: 18,
  DEFENSE_MILITARY_BASE_ACCESS_REDUCTION: 0.15,

  // ─── Defensa — 2da LRD, nacional (2da ronda de profundización, sept 2026) ──
  // A diferencia de la base militar (regional), esta LRD no toma parametros
  // de región — mismo espíritu que las otras LRD nacionales del juego.
  // Reforma de control civil: suma un bono UNICO y permanente a
  // regimeMetrics.militarySubordination — mismo argumento de seguridad que
  // JUSTICE_JUDICIAL_REFORM (calculateRegimeMetrics acumula deltas sobre el
  // valor existente, no lo recalcula desde cero). militarySubordination es
  // el equivalente de Defensa a judicialIndependence de Justicia: pesa en
  // COUP_MILITARY_SUBORDINATION_WEIGHT (game-over.ts) y en el umbral de
  // GENERAL_DEFECTION_SUBORDINATION_THRESHOLD (defense.ts). Boost de +8,
  // simetrico a GENERAL_DEFECTION_SUBORDINATION_PENALTY (-4) con el doble
  // de magnitud, igual criterio que JUSTICE_JUDICIAL_REFORM_INDEPENDENCE_
  // BOOST (+8) vs IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_PENALTY (-4).
  DEFENSE_CIVILIAN_CONTROL_REFORM_COST: 6_000_000,
  DEFENSE_CIVILIAN_CONTROL_REFORM_DURATION: 20,
  DEFENSE_CIVILIAN_CONTROL_REFORM_SUBORDINATION_BOOST: 8,

  /** Desarrollo Social: centro comunitario — reduce povertyModifier de una región elegida. */
  SOCIAL_COMMUNITY_CENTER_COST: 3_500_000,
  SOCIAL_COMMUNITY_CENTER_DURATION: 12,
  SOCIAL_COMMUNITY_CENTER_POVERTY_MODIFIER_REDUCTION: 0.2,

  // ─── Desarrollo Social — 2da LRD, nacional (racha final, sept 2026) ────────
  // Mismo criterio que Educación: sin resourceStock propio (no produce
  // ninguno) ni regimeMetric propio — tercer patrón de LRD nacional, mismo
  // campo que la LRD regional (povertyModifier) aplicado a TODAS las
  // regiones con una reducción menor por región.
  SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_COST: 8_000_000,
  SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_DURATION: 20,
  SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_POVERTY_MODIFIER_REDUCTION: 0.1,

  // ─── Desarrollo Social Capa A — regional (F4.11, Fase 4, sept 2026) ────────
  // calculateRegionalPovertyDispersionPenalty (infrastructure.ts) penaliza
  // la pobreza nacional segun la dispersion regional (desviacion estandar
  // ponderada por poblacion de calculateRegionalPovertyBreakdown, F5.1).
  // Aditivo en PUNTOS porcentuales (povertyRate ya es una escala 0-100,
  // igual que coupRisk) — no un factor multiplicativo como las otras Capas A
  // (PIB/crimen/educacion). Siempre >= 0 (dispersion alta nunca ayuda).
  REGIONAL_POVERTY_DISPERSION_FACTOR: 8,
  REGIONAL_POVERTY_DISPERSION_CAP: 5,

  // ─── Justicia Capa A — regional (F4.13, Fase 4, sept 2026) ─────────────────
  // calculateRegionalJusticeAccessPressure (justice-caseload.ts) resta
  // independencia judicial segun la dificultad de acceso estatal regional
  // promedio (accessModifier, mismo campo que Seguridad/Defensa). Aditivo
  // en PUNTOS sobre regimeMetrics.judicialIndependence (campo delta-
  // acumulante, 0-100) — mismo criterio de unidades que
  // REGIONAL_DEFENSE_ACCESS_FACTOR/CAP. Solo penaliza, nunca bonifica.
  JUSTICE_REGIONAL_ACCESS_FACTOR: 10,
  JUSTICE_REGIONAL_ACCESS_CAP: 5,

  /** Justicia: juzgado — reduce accessModifier de una región elegida (LRD propia, F4.13). */
  JUSTICE_COURTHOUSE_COST: 4_500_000,
  JUSTICE_COURTHOUSE_DURATION: 15,
  JUSTICE_COURTHOUSE_ACCESS_REDUCTION: 0.15,

  // ─── Justicia — 2da LRD, nacional (2da ronda de profundización, sept 2026) ─
  // Reforma judicial integral: a diferencia de COURTHOUSE_CONSTRUCTION
  // (regional), esta LRD no toma parametros de región — mismo espíritu que
  // ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION (Economía, F4.3) y MEDICAL_RESEARCH
  // (Salud), las otras 2 LRD nacionales del juego. Suma un bono ÚNICO y
  // permanente a regimeMetrics.judicialIndependence al completarse — seguro
  // de mutar directamente porque calculateRegimeMetrics (regime.ts) ACUMULA
  // deltas sobre el valor existente en vez de recalcularlo desde cero (no es
  // un campo de catálogo con drift como backlogRate/convictionRate).
  JUSTICE_JUDICIAL_REFORM_COST: 6_000_000,
  JUSTICE_JUDICIAL_REFORM_DURATION: 20,
  JUSTICE_JUDICIAL_REFORM_INDEPENDENCE_BOOST: 8,

  // ─── Agricultura Capa A — regional (F4.15, Fase 4, sept 2026) ──────────────
  // calculateRegionalFoodSecurityBonus (infrastructure.ts) bonifica/penaliza
  // la seguridad alimentaria segun la infraestructura promedio de las
  // regiones RURAL (unica Capa A que filtra por tipo de region, no promedia
  // todas). Multiplicativo (mismo criterio que Economia/Seguridad/Educacion),
  // acotado para no dominar el calculo.
  REGIONAL_FOOD_SECURITY_INFRA_FACTOR: 0.3,
  REGIONAL_FOOD_SECURITY_INFRA_CAP: 0.05,

  /** Agricultura: sistema de riego — sube infrastructureLevel de una región RURAL elegida (LRD propia, F4.15). */
  AGRICULTURE_IRRIGATION_COST: 4_000_000,
  AGRICULTURE_IRRIGATION_DURATION: 18,
  AGRICULTURE_IRRIGATION_INFRA_BOOST: 15,

  // ─── Agricultura — 2da LRD, nacional (racha final, sept 2026) ──────────────
  // Mismo criterio que Educación/Desarrollo Social: tercer patrón de LRD
  // nacional. Mismo campo que la LRD regional (infrastructureLevel) aplicado
  // a TODAS las regiones RURAL a la vez (mismo filtro por type que
  // calculateRegionalFoodSecurityBonus, Agricultura Capa A) con un boost
  // menor por región.
  AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_COST: 9_000_000,
  AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_DURATION: 26,
  AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_INFRA_BOOST: 8,
} as const;

export type BalanceConfig = typeof BALANCE;

// ─── Efectos de las sub-decisiones ───────────────────────────────────────────
// SPEC 4.1: "cada cambio en una sub-decisión modifica los indicadores
// correspondientes". Cada sub-decisión es un ajuste LINEAL respecto de su valor
// sembrado (neutral): con el valor inicial el efecto es exactamente 0, así que
// una partida nueva no cambia; solo cambia lo que el jugador mueve.
//
//   numéricas:  efecto = coeficiente × (valor acotado a `range` − neutral)
//   booleanas:  efecto = coeficiente (completo) si el valor ≠ neutral, 0 si no
//   `group`:    los valores del grupo se normalizan a suma 100 antes de calcular
//               (SPEC: las etapas de educación suman 100; así subir una exige bajar otra)
//
// `indicators` suma al indicador (puntos; `gdpPct` en % del PIB; `corruptionReduction`
// en puntos de corrupción por mes y funcionario), `approval` a la aprobación de cada
// clase (puntos) y `cost` al gasto mensual (USD a COST_REFERENCE_POPULATION, escalado
// por población; negativo = ahorro). Las decisiones de "más es mejor" llevan un costo y
// las de tipo "X vs Y" un efecto contrario en otro indicador o clase, para que ninguna
// domine. Los polos de los sliders son los de la UI (components/game/sub-decisions.tsx).
// Magnitudes: un extremo del slider mueve el indicador principal ~1-3 puntos (el
// crimen, la pobreza y el desempleo oscilan en decenas de puntos) y la aprobación 1-2.
// Son una PROPUESTA de balance: ajustar aquí y en BALANCE.md.

export type SubDecisionTarget =
  | "povertyRate" | "unemploymentRate" | "sickRate" | "foodSecurity" | "crimeRate"
  | "educationLevel" | "gini" | "inflation" | "gdpPct" | "corruptionReduction";

export type SubDecisionClass = "EXTREME_POVERTY" | "POVERTY" | "MIDDLE" | "ELITE";

export interface SubDecisionEffect {
  /** Valor sembrado: con él el efecto es 0 (para booleanas, el estado sin efecto) */
  neutral: number | boolean;
  /** Numéricas: intervalo en que actúa el efecto (el valor se acota antes de restar neutral) */
  range?: readonly [number, number];
  /** Grupo cuyos valores se normalizan a suma 100 */
  group?: string;
  indicators?: Partial<Record<SubDecisionTarget, number>>;
  approval?: Partial<Record<SubDecisionClass, number>>;
  cost?: number;
}

export const SUB_DECISION_EFFECTS: Record<string, Record<string, SubDecisionEffect>> = {
  HEALTH: {
    // 0 = 100% privado, 100 = 100% público: más acceso para los pobres, cuesta más, molesta a la élite
    hospitalesPublicos: { neutral: 50, range: [0, 100], indicators: { sickRate: -0.03 }, approval: { EXTREME_POVERTY: 0.03, POVERTY: 0.03, ELITE: -0.02 }, cost: 40_000 },
    // Apagar la vacunación general ahorra dinero y sube los enfermos (se solapa con las campañas de Salud-3A)
    vacunacion: { neutral: true, indicators: { sickRate: 1.5 }, approval: { POVERTY: -1, MIDDLE: -1 }, cost: -1_000_000 },
    saludMental: { neutral: false, indicators: { sickRate: -1 }, approval: { MIDDLE: 1, POVERTY: 0.5 }, cost: 1_000_000 },
  },
  EDUCATION: {
    // Etapas (suman 100): la primaria rinde más en educación y pobreza; la superior en PIB y desigualdad
    primaria: { neutral: 40, group: "etapas", indicators: { educationLevel: 0.05, povertyRate: -0.02 } },
    secundaria: { neutral: 35, group: "etapas", indicators: { educationLevel: 0.03, unemploymentRate: -0.03 } },
    superior: { neutral: 25, group: "etapas", indicators: { educationLevel: 0.02, gdpPct: 0.08, gini: 0.02 } },
    // 0 = humanidades, 100 = STEM: más PIB y empleo, menos formación general
    enfoqueSTEM: { neutral: 60, range: [0, 100], indicators: { gdpPct: 0.04, unemploymentRate: -0.012, educationLevel: -0.015 } },
    becas: { neutral: true, indicators: { educationLevel: -1 }, approval: { EXTREME_POVERTY: -1, POVERTY: -1.5, MIDDLE: -1 }, cost: -1_500_000 },
  },
  ECONOMY: {
    // Tasa alta: menos inflación (la inflación del motor es pequeña: ~0.2-0.5), más desempleo, menos PIB
    // Su efecto en la inflación lo calcula engine/monetary.ts (INFLATION_RATE_FACTOR), no esta tabla
    tasaInteres: { neutral: 4.5, range: [1, 20], indicators: { unemploymentRate: 0.1, gdpPct: -0.35 } },
    // Rango útil 100-1000 USD: menos pobreza y más aprobación de los pobres, más desempleo e inflación
    salarioMinimo: { neutral: 350, range: [100, 1000], indicators: { povertyRate: -0.005, unemploymentRate: 0.004, inflation: 0.0036 }, approval: { POVERTY: 0.004, EXTREME_POVERTY: 0.003, ELITE: -0.003 } },
    // 0 = proteccionismo, 100 = apertura total: más PIB y élite contenta, más desempleo y desigualdad
    politicaIndustrial: { neutral: 50, range: [0, 100], indicators: { gdpPct: 0.03, unemploymentRate: 0.02, gini: 0.03 }, approval: { POVERTY: -0.02, ELITE: 0.02 } },
    // Impuestos (tasas en %; su efecto en la recaudación lo calcula engine/fiscal.ts). Aquí, los efectos
    // secundarios: el IVA es regresivo (pobreza, aprobación de las clases bajas, algo de inflación); la renta
    // progresiva reduce la desigualdad y molesta a la élite; sociedades frena la inversión (PIB y empleo).
    iva: { neutral: 16, range: [0, 30], indicators: { povertyRate: 0.08, inflation: 0.06 }, approval: { EXTREME_POVERTY: -0.18, POVERTY: -0.18, MIDDLE: -0.09 } },
    impuestoRenta: { neutral: 25, range: [0, 50], indicators: { gini: -0.08, gdpPct: -0.03 }, approval: { ELITE: -0.12, MIDDLE: -0.04, POVERTY: 0.02 } },
    impuestoSociedades: { neutral: 25, range: [0, 45], indicators: { gdpPct: -0.08, unemploymentRate: 0.04 }, approval: { ELITE: -0.12 } },
    // Emisión monetaria (% de la recaudación por mes; su efecto en tesoro e inflación está en engine/monetary.ts).
    // Aquí: los ahorristas pierden poder adquisitivo (clase media y élite).
    emisionMonetaria: { neutral: 0, range: [0, 30], approval: { MIDDLE: -0.02, ELITE: -0.02 } },
    // Aranceles (%; su efecto en importaciones, exportaciones e ingreso lo calcula engine/foreign-trade.ts). Aquí, los
    // efectos secundarios: encarecen lo importado (inflación), protegen empleo industrial, y molestan al consumidor.
    aranceles: { neutral: 10, range: [0, 40], indicators: { inflation: 0.05, unemploymentRate: -0.03 }, approval: { POVERTY: -0.03, MIDDLE: -0.02, ELITE: 0.02 } },
    // Intervención cambiaria (0 = flotación libre, 100 = tipo de cambio fijo; su costo lo calcula foreign-trade.ts): estabilidad a quien ahorra
    intervencionCambiaria: { neutral: 0, range: [0, 100], approval: { MIDDLE: 0.005, ELITE: 0.01 } },
    // Aranceles a la exportación (retenciones, %; su ingreso y su efecto en las exportaciones los calcula foreign-trade.ts): abaratan lo
    // que se vende en el país (algo menos de inflación) pero molestan a los exportadores (élite). Entrega C de la Fase 4.
    arancelesExportacion: { neutral: 0, range: [0, 30], indicators: { inflation: -0.02 }, approval: { ELITE: -0.03 } },
    // Incentivos a la inversión extranjera (0-100: exenciones y zonas francas; su costo y su efecto en el clima los calcula foreign-investment.ts)
    incentivosInversion: { neutral: 0, range: [0, 100], approval: { POVERTY: -0.005, ELITE: 0.015 } },
  },
  DEFENSE: {
    // Cabezas de tropa (rango 10.000-200.000): absorben desempleo y crimen; cuestan 150 USD/soldado/mes
    tropasActivas: { neutral: 50_000, range: [10_000, 200_000], indicators: { unemploymentRate: -0.000008, crimeRate: -0.000005 }, approval: { ELITE: 0.000008 }, cost: 150 },
    gastoEquipamiento: { neutral: 40, range: [0, 100], indicators: { crimeRate: -0.01 }, approval: { ELITE: 0.02 }, cost: 50_000 },
    // Se solapa con la ley "servicio-militar-obligatorio"
    servicioMilitar: { neutral: false, indicators: { unemploymentRate: -0.8, crimeRate: -0.3 }, approval: { EXTREME_POVERTY: -1.5, POVERTY: -2, MIDDLE: -2, ELITE: 1 }, cost: 1_000_000 },
  },
  SECURITY: {
    // 0 = rural, 100 = urbano: menos crimen nacional (más gente en las ciudades), abandona al campo
    patrullajeUrbano: { neutral: 60, range: [0, 100], indicators: { crimeRate: -0.02 }, approval: { EXTREME_POVERTY: -0.02, ELITE: 0.02 } },
    // 0 = represiva, 100 = preventiva: menos enfermos (adicciones) y más apoyo popular, más crimen a corto plazo
    politicaDrogas: { neutral: 50, range: [0, 100], indicators: { crimeRate: 0.012, sickRate: -0.012 }, approval: { POVERTY: 0.02, EXTREME_POVERTY: 0.02, ELITE: -0.01, MIDDLE: -0.01 } },
    inversionCarceles: { neutral: 30, range: [0, 100], indicators: { crimeRate: -0.015 }, approval: { MIDDLE: 0.01 }, cost: 60_000 },
  },
  JUSTICE: {
    // Jueces y fiscales (rango 0-1000): menos crimen y más disuasión de la corrupción; 10.000 USD/mes cada uno
    juecesContratados: { neutral: 200, range: [0, 1000], indicators: { crimeRate: -0.002, corruptionReduction: 0.0005 }, cost: 10_000 },
    // 0 = crimen común, 100 = corrupción: más disuasión de la corrupción, menos atención al crimen común
    prioridadCorrupcion: { neutral: 60, range: [0, 100], indicators: { crimeRate: 0.015, corruptionReduction: 0.01 }, approval: { MIDDLE: 0.02 } },
    // 0 = garantista, 100 = punitiva máxima: disuade el crimen, castiga a los pobres, llena las cárceles
    durezaPenal: { neutral: 50, range: [0, 100], indicators: { crimeRate: -0.012 }, approval: { ELITE: 0.01, MIDDLE: 0.01, POVERTY: -0.02, EXTREME_POVERTY: -0.02 }, cost: 30_000 },
  },
  AGRICULTURE: {
    // 0 = grandes empresas, 100 = pequeño productor: más alimento local y menos desigualdad, algo menos de escala
    subsidioPequenoProductor: { neutral: 70, range: [0, 100], indicators: { foodSecurity: 0.02, gini: -0.02, gdpPct: -0.01 }, approval: { EXTREME_POVERTY: 0.02, POVERTY: 0.02, ELITE: -0.02 } },
    infraestructuraRural: { neutral: 40, range: [0, 100], indicators: { foodSecurity: 0.03, povertyRate: -0.01 }, cost: 40_000 },
  },
  SOCIAL_DEVELOPMENT: {
    // 0 = focalizado, 100 = universal: aprueba la clase media, cuesta más y es menos eficiente contra la pobreza
    focalizacion: { neutral: 60, range: [0, 100], indicators: { povertyRate: 0.015 }, approval: { MIDDLE: 0.03, ELITE: 0.01 }, cost: 50_000 },
    // Prioridades (suman 100)
    prioridadNinos: { neutral: 40, group: "prioridades", indicators: { educationLevel: 0.015, povertyRate: -0.01 }, approval: { MIDDLE: 0.01 } },
    prioridadAdultosMayores: { neutral: 35, group: "prioridades", indicators: { sickRate: -0.01 }, approval: { POVERTY: 0.02, EXTREME_POVERTY: 0.02 } },
    prioridadMujeres: { neutral: 25, group: "prioridades", indicators: { unemploymentRate: -0.01, gini: -0.015 }, approval: { MIDDLE: 0.015 } },
  },
  // ── Ministerios de la segunda ola (Fase 5) ───────────────────────────────
  // Sus módulos del motor (infrastructure.ts, geopolitics.ts, environment.ts, labor.ts, culture.ts, science-tech.ts) ya leen
  // estas sub-decisiones y mueven sus propios catálogos; aquí solo se registra lo que cuesta y lo que molesta o aprueba cada
  // extremo (mismas reglas que arriba: efecto 0 en el valor sembrado). Los indicadores nacionales los mueven esos módulos,
  // no esta tabla, para no contar dos veces. PROPUESTA de balance.
  INFRASTRUCTURE: {
    inversionMantenimiento: { neutral: 40, range: [0, 100], cost: 20_000 },
    // 0 = todo a lo rural, 100 = todo a lo urbano: la clase media urbana lo aprueba, la pobreza rural no
    priorizacionUrbanoRural: { neutral: 50, range: [0, 100], approval: { MIDDLE: 0.015, EXTREME_POVERTY: -0.015 } },
  },
  FOREIGN_AFFAIRS: {
    prioridadDiplomatica: { neutral: 50, range: [0, 100], approval: { ELITE: 0.01 }, cost: 10_000 },
    presupuestoEmbajadas: { neutral: 40, range: [0, 100], cost: 15_000 },
  },
  ENVIRONMENT: {
    // Más regulación: cuesta a la élite (empresas) y la clase media la aprueba
    regulacionAmbiental: { neutral: 40, range: [0, 100], approval: { ELITE: -0.02, MIDDLE: 0.01 } },
    inversionEnergiasLimpias: { neutral: 30, range: [0, 100], cost: 25_000 },
  },
  LABOR: {
    // Más regulación laboral: protege a los pobres y molesta a la élite
    regulacionLaboral: { neutral: 50, range: [0, 100], approval: { POVERTY: 0.01, ELITE: -0.02 } },
    inversionCapacitacion: { neutral: 40, range: [0, 100], cost: 20_000 },
  },
  CULTURE: {
    inversionCultural: { neutral: 30, range: [0, 100], approval: { MIDDLE: 0.01 }, cost: 15_000 },
    preservacionPatrimonio: { neutral: 40, range: [0, 100], cost: 10_000 },
  },
  SCIENCE_TECH: {
    inversionInvestigacion: { neutral: 40, range: [0, 100], cost: 25_000 },
    vinculacionUniversidades: { neutral: 40, range: [0, 100], cost: 10_000 },
    // 0 = ciencia básica, 100 = aplicada: la aplicada gusta a la élite empresarial
    enfoqueAplicado: { neutral: 50, range: [0, 100], approval: { ELITE: 0.015 } },
  },
};

// ─── Solapes de sub-decisiones con programas y leyes (Issue 12) ───────────────
// Algunas sub-decisiones del SPEC (4.1) modelan lo mismo que un programa de Salud-3A
// o una ley del catálogo. Sumar ambos contaba el efecto dos veces. Regla de diseño:
// "lo específico reemplaza a lo genérico": mientras el programa/ley equivalente esté
// activo, la sub-decisión deja de aplicar los canales indicados en `suppress`
// (`indicators`, `approval`, `cost`); el resto de sus canales sigue vigente.
// Es una PROPUESTA de balance: se ajusta aquí y en BALANCE.md.

export type SubDecisionChannel = "indicators" | "approval" | "cost";

export interface SubDecisionOverlap {
  /** Tipo de programa de Salud (MinistryProgramState.type) que lo reemplaza mientras esté ACTIVE */
  program?: "VACCINATION_CAMPAIGN" | "PREVENTION_EDUCATION" | "MENTAL_HEALTH_PROGRAM";
  /** Clave (ActiveLawState.lawKey) de la ley que lo reemplaza mientras esté vigente */
  law?: string;
  /** Canales de la sub-decisión que se anulan mientras el reemplazo esté activo */
  suppress: readonly SubDecisionChannel[];
  /** Aviso para el jugador (UI) mientras el reemplazo está activo */
  notice: string;
}

export const SUB_DECISION_OVERLAPS: Record<string, Record<string, SubDecisionOverlap>> = {
  HEALTH: {
    // Una campaña activa es la versión concreta (por enfermedad, con costo propio) de la vacunación general
    vacunacion: { program: "VACCINATION_CAMPAIGN", suppress: ["indicators", "approval", "cost"], notice: "Campañas de vacunación: sin efecto propio mientras haya una campaña de vacunación activa." },
    // El programa de salud mental ya baja la prevalencia, da su propio bonus de aprobación y cuesta más
    saludMental: { program: "MENTAL_HEALTH_PROGRAM", suppress: ["indicators", "approval", "cost"], notice: "Enfoque en salud mental: sin efecto propio mientras haya un programa de salud mental activo." },
  },
  EDUCATION: {
    // La ley de becas universales cubre (y amplía) las becas estudiantiles generales
    becas: { law: "becas-merito", suppress: ["indicators", "approval", "cost"], notice: "Becas estudiantiles: sin efecto propio mientras esté vigente la ley de Becas Universales por Mérito." },
  },
  DEFENSE: {
    // La ley ya carga el costo de aprobación del servicio obligatorio; el empleo y el crimen
    // (que la ley no modela) y el costo de cuarteles siguen viniendo de la sub-decisión
    servicioMilitar: { law: "servicio-militar-obligatorio", suppress: ["approval"], notice: "Servicio militar obligatorio: su efecto en la aprobación ya lo aplica la ley vigente (el empleo, el crimen y el costo siguen)." },
  },
};

// ─── Decisiones bloqueantes ante crisis (F2.1, SPEC §7.10) ───────────────────
// "Hay un brote de epidemia, ¿declarás cuarentena nacional?" — a diferencia
// de un Event pasivo (que se resuelve solo y solo se lee en notificaciones),
// una entrada aqui bloquea advanceMonth hasta que el jugador elige una
// opcion (ver PendingDecision en el schema y crisis-decisions.ts).
//
// Cualquier EventType puede tener una entrada, sin importar si lo genera
// health-crises.ts (CRISIS_DETECTORS) o events.ts (el sistema mas viejo de
// eventos generales) — turn.ts los revisa genericamente por `type` despues
// de recolectar los eventos del mes, sin conocer que sistema los produjo.

/** Efecto numerico de elegir una opcion. Todos los campos son opcionales. */
export interface DecisionOptionEffects {
  /** Deltas sobre las 7 metricas de regimen (ver RegimeMetricsState). */
  regimeMetrics?: Partial<{
    powerConcentration: number;
    pressFreedom: number;
    judicialIndependence: number;
    politicalPluralism: number;
    civilLiberties: number;
    transparency: number;
    militarySubordination: number;
  }>;
  /** Costo (negativo) o ingreso (positivo) inmediato en tesoreria. */
  treasuryDelta?: number;
}

export interface DecisionOption {
  key: string;
  label: string;
  description: string;
  effects: DecisionOptionEffects;
}

export interface CrisisDecisionSpec {
  decisionKey: string;
  title: string;
  options: DecisionOption[];
}

/**
 * Registro por EventType. Añadir una decision nueva (de cualquier
 * ministerio) es añadir una entrada aqui — turn.ts no necesita cambios.
 */
export const CRISIS_DECISIONS: Record<string, CrisisDecisionSpec> = {
  DISEASE_OUTBREAK: {
    decisionKey: "disease_outbreak_response",
    title: "Brote epidémico",
    options: [
      {
        key: "cuarentena_nacional",
        label: "Declarar cuarentena nacional",
        description: "Frena el contagio de forma agresiva restringiendo movimiento en todo el país, a costa de libertades civiles y actividad económica.",
        effects: { regimeMetrics: { civilLiberties: -8 }, treasuryDelta: -80_000_000 },
      },
      {
        key: "medidas_focalizadas",
        label: "Medidas focalizadas en la región afectada",
        description: "Respuesta moderada: aísla solo la zona afectada, con menor costo político y económico pero más lenta.",
        effects: { treasuryDelta: -30_000_000 },
      },
      {
        key: "no_intervenir",
        label: "No intervenir",
        description: "Confía en que el sistema de salud existente contendrá el brote por su cuenta. Sin costo inmediato, pero el riesgo queda sin mitigar.",
        effects: {},
      },
    ],
  },

  HOSPITAL_COLLAPSE: {
    decisionKey: "hospital_collapse_response",
    title: "Colapso hospitalario",
    options: [
      {
        key: "hospitales_militares",
        label: "Habilitar hospitales de campaña militares",
        description: "El ejército instala capacidad temporal. Alivio rápido, pero normaliza el uso de fuerzas armadas en asuntos civiles.",
        effects: { regimeMetrics: { militarySubordination: -3 }, treasuryDelta: -40_000_000 },
      },
      {
        key: "triage_emergencia",
        label: "Protocolo de triage de emergencia",
        description: "Prioriza casos críticos con los recursos existentes. Sin costo adicional, pero la calidad de atención general se resiente.",
        effects: {},
      },
      {
        key: "transferir_pacientes",
        label: "Transferir pacientes a regiones vecinas",
        description: "Redistribuye la carga a costa de tiempo de traslado y coordinación logística.",
        effects: { treasuryDelta: -15_000_000 },
      },
    ],
  },
};

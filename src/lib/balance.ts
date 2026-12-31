// ─── Constantes de balanceo del motor de simulación ──────────────────────────
// Centralizar aquí TODAS las constantes numéricas para facilitar ajustes.
// Cada sección está documentada con la justificación de las fórmulas.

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

  /** Ciclo electoral en años */
  SENATE_ELECTION_CYCLE_YEARS: 4,

  /** Peso de la afinidad ideológica en el voto */
  SENATE_IDEOLOGY_WEIGHT: 0.6,

  /** Peso de la lealtad al partido en el voto */
  SENATE_PARTY_LOYALTY_WEIGHT: 0.25,

  /** Peso de la aprobación del gobierno en el voto */
  SENATE_APPROVAL_WEIGHT: 0.15,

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
  //              + FDI_W_OPENNESS × (politicaIndustrial − 50)/50 + FDI_W_TAX × (25 − impuestoSociedades)/100 + FDI_W_INCENTIVE × incentivos/100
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
  // Calibrado para que, con los presupuestos iniciales, Economía al 55 % y política industrial 50, la razón valga ≈ 1,05: dentro de la
  // banda neutral [INDUSTRY_BAND_LOW, INDUSTRY_BAND_HIGH], donde ni los consumidores ni las exportaciones cambian (equilibrio inicial intacto).
  INDUSTRY_SUPPLY_FACTOR: 0.142,
  /** Demanda industrial por cada punto de presupuesto del ministerio consumidor */
  INDUSTRY_DEMAND_SHARE: { HEALTH: 0.25, DEFENSE: 0.6, AGRICULTURE: 0.5 } as Record<string, number>,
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

"use client";

import { useMemo } from "react";
import { useGameStore } from "@/lib/store/game-store";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { numberRange } from "@/lib/engine/sub-decisions";
import { subDecisionDeltas, describeSubDecisionEffects, suppressedSubDecisions } from "@/lib/engine/sub-decision-effects";
import { centralBank, isCentralBankAutonomous } from "@/lib/engine/monetary";

interface SubDecisionsProps {
  ministryKey: string;
  subDecisions: Record<string, number | boolean>;
  onSubDecisionChange: (ministryKey: string, key: string, value: number | boolean) => void;
}

function ToggleControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <Label className="text-sm text-foreground">{label}</Label>
      <Button
        variant={value ? "default" : "outline"}
        size="xs"
        onClick={() => onChange(!value)}
      >
        {value ? "Activado" : "Desactivado"}
      </Button>
    </div>
  );
}

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  leftLabel,
  rightLabel,
  disabled,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  leftLabel?: string;
  rightLabel?: string;
  /** Bloqueado (p. ej. lo decide el Banco Central) */
  disabled?: boolean;
  /** Nota bajo el control */
  hint?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-sm text-foreground">{label}</Label>
        <span className="text-sm font-medium tabular-nums text-muted-foreground">
          {value.toFixed(step && step < 1 ? 1 : 0)}{unit ?? ""}
        </span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step ?? 1}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
        disabled={disabled}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {(leftLabel || rightLabel) && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{leftLabel ?? ""}</span>
          <span>{rightLabel ?? ""}</span>
        </div>
      )}
    </div>
  );
}

function NumberInputControl({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-sm text-foreground">{label}</Label>
      <Input
        type="number"
        min={min}
        max={max}
        step={step ?? 1}
        value={value}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          // Lo escrito a mano puede salirse del rango: se acota igual que en el motor
          if (!isNaN(parsed)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, parsed)));
        }}
      />
    </div>
  );
}

function HealthDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <SliderControl
        label="Balance hospitales públicos/privados"
        value={(subDecisions.hospitalesPublicos as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("hospitalesPublicos", v)}
        leftLabel="100% Privado"
        rightLabel="100% Público"
      />
      <ToggleControl
        label="Campañas de vacunación"
        value={(subDecisions.vacunacion as boolean) ?? false}
        onChange={(v) => onChange("vacunacion", v)}
      />
      <ToggleControl
        label="Enfoque en salud mental"
        value={(subDecisions.saludMental as boolean) ?? false}
        onChange={(v) => onChange("saludMental", v)}
      />
    </div>
  );
}

const LEVEL_LABEL: Record<string, string> = {
  PRIMARY: "Primaria",
  SECONDARY: "Secundaria",
  TERTIARY: "Superior",
};

/** F3.1: programas reales de Educación — reemplazan en la práctica al toggle
 *  legacy "becas" (que se mantiene sin efecto, por compatibilidad con
 *  partidas existentes, igual que vacunacion/saludMental en Salud). */
const EDUCATION_PROGRAM_TYPES = [
  { type: "SCHOLARSHIP_PROGRAM", label: "Becas estudiantiles" },
  { type: "LITERACY_CAMPAIGN", label: "Campaña de alfabetización" },
  { type: "TEACHER_TRAINING", label: "Formación docente" },
] as const;

const SECTOR_LABEL: Record<string, string> = {
  PRIMARY: "Primario",
  INDUSTRIAL: "Industrial",
  SERVICES: "Servicios",
};

/** F3.2: programas reales de Economía, uno por sector (mismo patrón de
 *  Educación) — cada uno sube la productividad de su sector en el catálogo
 *  persistente `economicSectors`, nunca campos transitorios recalculados. */
const ECONOMY_PROGRAM_TYPES = [
  { type: "EMPLOYMENT_PLAN", label: "Plan de empleo (sector primario)" },
  { type: "SME_CREDIT", label: "Crédito a PyMEs (sector industrial)" },
  { type: "EXPORT_PROMOTION", label: "Promoción de exportaciones (servicios)" },
] as const;

const DEFENSE_BRANCH_LABEL: Record<string, string> = {
  ARMY: "Ejército",
  NAVY: "Marina",
  AIR_FORCE: "Fuerza Aérea",
};

/** F3.4: programas reales de Defensa, mismo patrón de Educación/Economía/
 *  Seguridad — tocan el catálogo persistente `defenseBranches`. */
const DEFENSE_PROGRAM_TYPES = [
  { type: "MILITARY_MODERNIZATION", label: "Modernización militar" },
  { type: "OFFICER_LOYALTY_PROGRAM", label: "Programa de lealtad de oficiales" },
  { type: "CIVIC_ACTION_PROGRAM", label: "Acción cívica militar" },
] as const;

const JUSTICE_CASE_TYPE_LABEL: Record<string, string> = {
  CORRUPTION: "Corrupción",
  CRIMINAL: "Crimen común",
  CIVIL: "Civil",
};

/** F3.5: programas reales de Justicia, mismo patrón de Educación/Economía/
 *  Seguridad/Defensa — tocan el catálogo persistente `justiceCaseloads`. */
const JUSTICE_PROGRAM_TYPES = [
  { type: "ANTI_CORRUPTION_TASKFORCE", label: "Fuerza de tarea anticorrupción" },
  { type: "FAST_TRACK_COURTS", label: "Tribunales de vía rápida" },
  { type: "JUDICIAL_TRAINING_PROGRAM", label: "Programa de formación judicial" },
] as const;

const AGRICULTURE_SECTOR_LABEL: Record<string, string> = {
  SMALLHOLDER: "Pequeño productor",
  AGROINDUSTRY: "Agronegocio",
};

/** F3.6: programas reales de Agricultura, mismo patrón de Educación/Economía/
 *  Seguridad/Defensa/Justicia — tocan el catálogo persistente `agricultureSectors`. */
const AGRICULTURE_PROGRAM_TYPES = [
  { type: "SMALLHOLDER_SUPPORT_PROGRAM", label: "Apoyo al pequeño productor" },
  { type: "AGRIBUSINESS_MODERNIZATION", label: "Modernización del agronegocio" },
  { type: "RURAL_INFRASTRUCTURE_PROGRAM", label: "Infraestructura rural acelerada" },
] as const;

const SOCIAL_GROUP_LABEL: Record<string, string> = {
  CHILDREN: "Niñez",
  ELDERLY: "Adultos mayores",
  WOMEN: "Mujeres",
};

/** F3.7: programas reales de Desarrollo Social, mismo patrón de Educación/
 *  Economía/Seguridad/Defensa/Justicia/Agricultura — tocan el catálogo
 *  persistente `socialProgramCoverages`. */
const SOCIAL_PROGRAM_TYPES = [
  { type: "CHILD_WELFARE_PROGRAM", label: "Programa de bienestar infantil" },
  { type: "ELDERLY_PENSION_PROGRAM", label: "Programa de pensiones para adultos mayores" },
  { type: "WOMEN_EMPOWERMENT_PROGRAM", label: "Programa de empoderamiento de mujeres" },
] as const;

const INFRASTRUCTURE_TYPE_LABEL: Record<string, string> = {
  ENERGY: "Energía",
  WATER: "Agua",
  ROADS: "Caminos",
  RAIL: "Ferrocarril",
  INTERNET: "Internet",
  HOUSING: "Vivienda",
};

/** F5.1: programas reales de Infraestructura, mismo patrón de los 7
 *  ministerios de la Fase 3 — tocan el catálogo persistente `infrastructures`. */
const INFRASTRUCTURE_PROGRAM_TYPES = [
  { type: "RURAL_ELECTRIFICATION_PROGRAM", label: "Electrificación rural" },
  { type: "BROADBAND_EXPANSION_PROGRAM", label: "Expansión de banda ancha" },
  { type: "INFRASTRUCTURE_MAINTENANCE_PROGRAM", label: "Mantenimiento acelerado" },
] as const;

const LABOR_SEGMENT_LABEL: Record<string, string> = {
  FORMAL: "Formal",
  INFORMAL: "Informal",
};

/** Núcleo común de Trabajo (profundización de F5.3, sept 2026): mismo
 *  patrón de los 7 ministerios de la Fase 3 — tocan el catálogo persistente
 *  `laborSegments`. */
const LABOR_PROGRAM_TYPES = [
  { type: "FORMALIZATION_INCENTIVE_PROGRAM", label: "Incentivos a la formalización" },
  { type: "UNEMPLOYMENT_INSURANCE_PROGRAM", label: "Seguro de desempleo" },
  { type: "VOCATIONAL_TRAINING_PROGRAM", label: "Formación vocacional" },
] as const;

const SCIENCE_FIELD_LABEL: Record<string, string> = {
  BASIC: "Básica",
  APPLIED: "Aplicada",
};

/** Núcleo común de Ciencia y Tecnología (profundización de F5.3, sept 2026):
 *  mismo patrón de los 7 ministerios de la Fase 3 — tocan el catálogo
 *  persistente `scienceFields`. */
const SCIENCE_TECH_PROGRAM_TYPES = [
  { type: "RESEARCH_GRANTS_PROGRAM", label: "Subsidios a investigación básica" },
  { type: "TECH_TRANSFER_OFFICE_PROGRAM", label: "Oficina de transferencia tecnológica" },
  { type: "INTERNATIONAL_COLLABORATION_PROGRAM", label: "Colaboración internacional" },
] as const;

const SECURITY_CATEGORY_LABEL: Record<string, string> = {
  VIOLENT: "Crimen violento",
  PROPERTY: "Crimen contra la propiedad",
  DRUG_TRAFFICKING: "Narcotráfico",
};

/** F3.3: programas reales de Seguridad, mismo patrón de Educación/Economía —
 *  tocan el catálogo persistente `securityCategories`, nunca `crimeRate`
 *  directamente (se recalcula agregado a partir del catálogo cada turno). */
const SECURITY_PROGRAM_TYPES = [
  { type: "COMMUNITY_POLICING", label: "Patrullaje comunitario" },
  { type: "ANTI_TRAFFICKING_TASKFORCE", label: "Fuerza especial antinarcóticos" },
  { type: "PRISON_REFORM", label: "Reforma carcelaria" },
] as const;

function EducationDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const primaria = (subDecisions.primaria as number) ?? 33;
  const secundaria = (subDecisions.secundaria as number) ?? 33;
  const superior = (subDecisions.superior as number) ?? 34;
  const total = primaria + secundaria + superior;
  const balanced = Math.abs(total - 100) < 0.5;

  const educationLevels = gameState?.educationLevels ?? [];
  const educationPrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "EDUCATION",
  );

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium text-foreground">Inversión por etapa educativa</Label>
          <span className={`text-xs font-medium tabular-nums ${balanced ? "text-accent" : "text-destructive"}`}>
            Total: {total.toFixed(0)}% {!balanced && "(debe ser 100%)"}
          </span>
        </div>
        <SliderControl
          label="Primaria"
          value={primaria}
          min={0}
          max={100}
          onChange={(v) => onChange("primaria", v)}
        />
        <SliderControl
          label="Secundaria"
          value={secundaria}
          min={0}
          max={100}
          onChange={(v) => onChange("secundaria", v)}
        />
        <SliderControl
          label="Superior"
          value={superior}
          min={0}
          max={100}
          onChange={(v) => onChange("superior", v)}
        />
      </div>
      <SliderControl
        label="Enfoque curricular STEM vs Humanidades"
        value={(subDecisions.enfoqueSTEM as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("enfoqueSTEM", v)}
        leftLabel="Humanidades"
        rightLabel="STEM"
      />

      {educationLevels.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por nivel</Label>
          {educationLevels.map((lvl) => (
            <div key={lvl.level} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{LEVEL_LABEL[lvl.level] ?? lvl.level}</span>
              <span className="tabular-nums">
                Matrícula {lvl.enrollmentRate.toFixed(0)}% · Deserción {lvl.dropoutRate.toFixed(0)}% ·
                {" "}Calidad {lvl.qualityIndex.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {EDUCATION_PROGRAM_TYPES.map(({ type, label }) => {
          const active = educationPrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>

      <ToggleControl
        label="Becas estudiantiles (legacy, sin efecto — ver programa real arriba)"
        value={(subDecisions.becas as boolean) ?? false}
        onChange={(v) => onChange("becas", v)}
      />
    </div>
  );
}

function EconomyDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  // Un Banco Central autónomo decide la tasa y no emite: los controles quedan bloqueados
  const organisms = useGameStore((s) => s.gameState?.organisms);
  const bankName = useMemo(
    () => (organisms && isCentralBankAutonomous(organisms) ? centralBank(organisms)?.name : undefined),
    [organisms],
  );
  const lockedHint = bankName ? `Lo decide ${bankName} (autónomo).` : undefined;
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const economicSectors = gameState?.economicSectors ?? [];
  const economyPrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "ECONOMY",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Tasa de interés referencial"
        value={(subDecisions.tasaInteres as number) ?? 5}
        min={1}
        max={20}
        step={0.5}
        unit="%"
        onChange={(v) => onChange("tasaInteres", v)}
        disabled={!!bankName}
        hint={lockedHint}
      />
      <NumberInputControl
        label="Salario mínimo (USD)"
        value={(subDecisions.salarioMinimo as number) ?? 300}
        {...numberRange("ECONOMY", "salarioMinimo")}
        onChange={(v) => onChange("salarioMinimo", v)}
      />
      <SliderControl
        label="Política industrial"
        value={(subDecisions.politicaIndustrial as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("politicaIndustrial", v)}
        leftLabel="Proteccionismo"
        rightLabel="Apertura total"
      />
      <SliderControl
        label="IVA"
        value={(subDecisions.iva as number) ?? 16}
        min={0}
        max={30}
        step={0.5}
        unit="%"
        onChange={(v) => onChange("iva", v)}
      />
      <SliderControl
        label="Impuesto a la renta (tasa máxima)"
        value={(subDecisions.impuestoRenta as number) ?? 25}
        min={0}
        max={50}
        unit="%"
        onChange={(v) => onChange("impuestoRenta", v)}
      />
      <SliderControl
        label="Impuesto a las sociedades"
        value={(subDecisions.impuestoSociedades as number) ?? 25}
        min={0}
        max={45}
        unit="%"
        onChange={(v) => onChange("impuestoSociedades", v)}
      />
      <SliderControl
        label="Emisión monetaria (% de la recaudación por mes)"
        value={(subDecisions.emisionMonetaria as number) ?? 0}
        min={0}
        max={30}
        unit="%"
        onChange={(v) => onChange("emisionMonetaria", v)}
        disabled={!!bankName}
        hint={lockedHint ?? "Financia al Estado imprimiendo dinero: sube la inflación de los meses siguientes."}
      />
      <SliderControl
        label="Aranceles a la importación"
        value={(subDecisions.aranceles as number) ?? 10}
        min={0}
        max={40}
        unit="%"
        onChange={(v) => onChange("aranceles", v)}
        hint="Más aranceles: más ingreso y protección industrial, pero encarecen las importaciones y los socios responden bajando tus exportaciones."
      />
      <SliderControl
        label="Aranceles a la exportación (retenciones)"
        value={(subDecisions.arancelesExportacion as number) ?? 0}
        min={0}
        max={30}
        unit="%"
        onChange={(v) => onChange("arancelesExportacion", v)}
        hint="Dan ingreso al Estado y abaratan lo que se vende dentro del país, pero restan competitividad a tus exportaciones."
      />
      <SliderControl
        label="Incentivos a la inversión extranjera"
        value={(subDecisions.incentivosInversion as number) ?? 0}
        min={0}
        max={100}
        step={5}
        unit="%"
        onChange={(v) => onChange("incentivosInversion", v)}
        leftLabel="Sin incentivos"
        rightLabel="Exenciones máximas"
        hint="Atraen capital extranjero (más PIB y empleo, pero salen remesas de utilidades) y cuestan tesoro cada mes."
      />
      <SliderControl
        label="Intervención cambiaria"
        value={(subDecisions.intervencionCambiaria as number) ?? 0}
        min={0}
        max={100}
        step={5}
        unit="%"
        onChange={(v) => onChange("intervencionCambiaria", v)}
        leftLabel="Flotación libre"
        rightLabel="Tipo de cambio fijo"
        hint="Frena los movimientos de la moneda, pero cada mes cuesta tesoro."
      />

      {economicSectors.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por sector</Label>
          {economicSectors.map((sec) => (
            <div key={sec.sector} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{SECTOR_LABEL[sec.sector] ?? sec.sector}</span>
              <span className="tabular-nums">
                Productividad {sec.productivity.toFixed(0)} · Participación PIB {sec.outputShare.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {ECONOMY_PROGRAM_TYPES.map(({ type, label }) => {
          const active = economyPrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function DefenseDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const defenseBranches = gameState?.defenseBranches ?? [];
  const defensePrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "DEFENSE",
  );

  return (
    <div className="space-y-5">
      <NumberInputControl
        label="Tropas activas"
        value={(subDecisions.tropasActivas as number) ?? 50000}
        {...numberRange("DEFENSE", "tropasActivas")}
        onChange={(v) => onChange("tropasActivas", v)}
      />
      <SliderControl
        label="Gasto en equipamiento"
        value={(subDecisions.gastoEquipamiento as number) ?? 50}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("gastoEquipamiento", v)}
      />
      <ToggleControl
        label="Servicio militar obligatorio"
        value={(subDecisions.servicioMilitar as boolean) ?? false}
        onChange={(v) => onChange("servicioMilitar", v)}
      />

      {defenseBranches.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por rama</Label>
          {defenseBranches.map((b) => (
            <div key={b.branch} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{DEFENSE_BRANCH_LABEL[b.branch] ?? b.branch}</span>
              <span className="tabular-nums">
                Listeza {b.readiness.toFixed(0)} · Lealtad {b.loyalty.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {DEFENSE_PROGRAM_TYPES.map(({ type, label }) => {
          const active = defensePrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function SecurityDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const securityCategories = gameState?.securityCategories ?? [];
  const securityPrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "SECURITY",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Patrullaje urbano vs rural"
        value={(subDecisions.patrullajeUrbano as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("patrullajeUrbano", v)}
        leftLabel="Rural"
        rightLabel="Urbano"
      />
      <SliderControl
        label="Política antidrogas"
        value={(subDecisions.politicaDrogas as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("politicaDrogas", v)}
        leftLabel="Represiva"
        rightLabel="Preventiva"
      />
      <SliderControl
        label="Inversión en sistema carcelario"
        value={(subDecisions.inversionCarceles as number) ?? 50}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("inversionCarceles", v)}
      />

      {securityCategories.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por categoría</Label>
          {securityCategories.map((cat) => (
            <div key={cat.category} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{SECURITY_CATEGORY_LABEL[cat.category] ?? cat.category}</span>
              <span className="tabular-nums">
                Incidencia {cat.incidenceRate.toFixed(0)} · Esclarecimiento {cat.clearanceRate.toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {SECURITY_PROGRAM_TYPES.map(({ type, label }) => {
          const active = securityPrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function JusticeDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const justiceCaseloads = gameState?.justiceCaseloads ?? [];
  const justicePrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "JUSTICE",
  );

  return (
    <div className="space-y-5">
      <NumberInputControl
        label="Jueces y fiscales contratados"
        value={(subDecisions.juecesContratados as number) ?? 500}
        {...numberRange("JUSTICE", "juecesContratados")}
        onChange={(v) => onChange("juecesContratados", v)}
      />
      <SliderControl
        label="Prioridad corrupción vs crimen común"
        value={(subDecisions.prioridadCorrupcion as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("prioridadCorrupcion", v)}
        leftLabel="Crimen común"
        rightLabel="Corrupción"
      />
      <SliderControl
        label="Dureza penal"
        value={(subDecisions.durezaPenal as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("durezaPenal", v)}
        leftLabel="Garantista"
        rightLabel="Punitiva máxima"
      />

      {justiceCaseloads.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por tipo de caso</Label>
          {justiceCaseloads.map((c) => (
            <div key={c.caseType} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{JUSTICE_CASE_TYPE_LABEL[c.caseType] ?? c.caseType}</span>
              <span className="tabular-nums">
                Mora {c.backlogRate.toFixed(0)} · Condena {c.convictionRate.toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {JUSTICE_PROGRAM_TYPES.map(({ type, label }) => {
          const active = justicePrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function AgricultureDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const agricultureSectors = gameState?.agricultureSectors ?? [];
  const agriculturePrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "AGRICULTURE",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Subsidios al pequeño productor vs grandes empresas"
        value={(subDecisions.subsidioPequenoProductor as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("subsidioPequenoProductor", v)}
        leftLabel="Grandes empresas"
        rightLabel="Pequeño productor"
      />
      <SliderControl
        label="Inversión en infraestructura rural"
        value={(subDecisions.infraestructuraRural as number) ?? 50}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("infraestructuraRural", v)}
      />

      {agricultureSectors.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por sector</Label>
          {agricultureSectors.map((s) => (
            <div key={s.sector} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{AGRICULTURE_SECTOR_LABEL[s.sector] ?? s.sector}</span>
              <span className="tabular-nums">
                Rendimiento {s.yield.toFixed(0)} · Participación {s.landShare.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {AGRICULTURE_PROGRAM_TYPES.map(({ type, label }) => {
          const active = agriculturePrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function SocialDevelopmentDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const socialProgramCoverages = gameState?.socialProgramCoverages ?? [];
  const socialPrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "SOCIAL_DEVELOPMENT",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Focalización vs universalidad de programas"
        value={(subDecisions.focalizacion as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("focalizacion", v)}
        leftLabel="Focalizado"
        rightLabel="Universal"
      />
      <SliderControl
        label="Prioridad: Niñez"
        value={(subDecisions.prioridadNinos as number) ?? 25}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("prioridadNinos", v)}
      />
      <SliderControl
        label="Prioridad: Adultos mayores"
        value={(subDecisions.prioridadAdultosMayores as number) ?? 25}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("prioridadAdultosMayores", v)}
      />
      <SliderControl
        label="Prioridad: Mujeres"
        value={(subDecisions.prioridadMujeres as number) ?? 25}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("prioridadMujeres", v)}
      />

      {socialProgramCoverages.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por grupo</Label>
          {socialProgramCoverages.map((c) => (
            <div key={c.group} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{SOCIAL_GROUP_LABEL[c.group] ?? c.group}</span>
              <span className="tabular-nums">
                Cobertura {c.coverageRate.toFixed(0)}% · Efectividad {c.effectivenessRate.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {SOCIAL_PROGRAM_TYPES.map(({ type, label }) => {
          const active = socialPrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function InfrastructureDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const infrastructures = gameState?.infrastructures ?? [];
  const infrastructurePrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "INFRASTRUCTURE",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Mantenimiento vs obra nueva"
        value={(subDecisions.inversionMantenimiento as number) ?? 40}
        min={0}
        max={100}
        onChange={(v) => onChange("inversionMantenimiento", v)}
        leftLabel="Obra nueva"
        rightLabel="Mantenimiento"
      />
      <SliderControl
        label="Priorización urbano vs rural"
        value={(subDecisions.priorizacionUrbanoRural as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("priorizacionUrbanoRural", v)}
        leftLabel="Rural"
        rightLabel="Urbano"
      />

      {infrastructures.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por tipo</Label>
          {infrastructures.map((i) => (
            <div key={i.type} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{INFRASTRUCTURE_TYPE_LABEL[i.type] ?? i.type}</span>
              <span className="tabular-nums">
                Cobertura {i.coveragePercent.toFixed(0)}% · Estado {i.condition.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {INFRASTRUCTURE_PROGRAM_TYPES.map(({ type, label }) => {
          const active = infrastructurePrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

// ─── F5.3: 5 ministerios de integración ligera (ver BALANCE.md § "Resto de
// Fase 2") — sin catálogo ni programas propios, solo sub-decisiones que
// conectan a un indicador existente vía una función wrapper. ──────────────

function ForeignAffairsDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <SliderControl
        label="Prioridad diplomática"
        value={(subDecisions.prioridadDiplomatica as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("prioridadDiplomatica", v)}
        leftLabel="Aislacionismo"
        rightLabel="Multilateralismo"
      />
      <NumberInputControl
        label="Presupuesto de embajadas"
        value={(subDecisions.presupuestoEmbajadas as number) ?? 40}
        min={0}
        max={100}
        step={5}
        onChange={(v) => onChange("presupuestoEmbajadas", v)}
      />
      <p className="text-xs text-muted-foreground">
        Un cuerpo diplomático eficiente acelera el avance hacia relaciones de alianza con los países vecinos (ver panel de Geopolítica).
      </p>
    </div>
  );
}

function EnvironmentDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <SliderControl
        label="Regulación ambiental"
        value={(subDecisions.regulacionAmbiental as number) ?? 40}
        min={0}
        max={100}
        onChange={(v) => onChange("regulacionAmbiental", v)}
        leftLabel="Laxa"
        rightLabel="Estricta"
      />
      <SliderControl
        label="Inversión en energías limpias"
        value={(subDecisions.inversionEnergiasLimpias as number) ?? 30}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("inversionEnergiasLimpias", v)}
      />
      <p className="text-xs text-muted-foreground">
        La calidad ambiental afecta directamente la seguridad alimentaria nacional.
      </p>
    </div>
  );
}

function LaborDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const laborSegments = gameState?.laborSegments ?? [];
  const laborPrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "LABOR",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Regulación laboral"
        value={(subDecisions.regulacionLaboral as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("regulacionLaboral", v)}
        leftLabel="Flexible"
        rightLabel="Protector"
      />
      <SliderControl
        label="Inversión en capacitación"
        value={(subDecisions.inversionCapacitacion as number) ?? 40}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("inversionCapacitacion", v)}
      />
      <p className="text-xs text-muted-foreground">
        La capacitación baja el desempleo real; una regulación muy protectora lo sube un poco
        (rigidez del mercado) y empuja actividad hacia el segmento informal.
      </p>

      {laborSegments.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por segmento</Label>
          {laborSegments.map((seg) => (
            <div key={seg.segment} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{LABOR_SEGMENT_LABEL[seg.segment] ?? seg.segment}</span>
              <span className="tabular-nums">
                Fuerza laboral {seg.share.toFixed(0)}% · Protección {seg.protectionCoverage.toFixed(0)} ·
                {" "}Productividad {seg.productivity.toFixed(0)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {LABOR_PROGRAM_TYPES.map(({ type, label }) => {
          const active = laborPrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function CultureDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <SliderControl
        label="Inversión cultural"
        value={(subDecisions.inversionCultural as number) ?? 30}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("inversionCultural", v)}
      />
      <SliderControl
        label="Preservación del patrimonio"
        value={(subDecisions.preservacionPatrimonio as number) ?? 40}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("preservacionPatrimonio", v)}
      />
      <p className="text-xs text-muted-foreground">
        Inversión cultural sostenida fomenta el pluralismo político (poder blando).
      </p>
    </div>
  );
}

function ScienceTechDecisions({
  subDecisions,
  onChange,
}: {
  subDecisions: Record<string, number | boolean>;
  onChange: (key: string, value: number | boolean) => void;
}) {
  const gameState = useGameStore((s) => s.gameState);
  const startProgram = useGameStore((s) => s.startProgram);
  const cancelProgram = useGameStore((s) => s.cancelProgram);

  const scienceFields = gameState?.scienceFields ?? [];
  const scienceTechPrograms = (gameState?.programs ?? []).filter(
    (p) => p.status === "ACTIVE" && p.ministryKey === "SCIENCE_TECH",
  );

  return (
    <div className="space-y-5">
      <SliderControl
        label="Inversión en investigación"
        value={(subDecisions.inversionInvestigacion as number) ?? 40}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("inversionInvestigacion", v)}
      />
      <SliderControl
        label="Vinculación con universidades"
        value={(subDecisions.vinculacionUniversidades as number) ?? 40}
        min={0}
        max={100}
        unit="%"
        onChange={(v) => onChange("vinculacionUniversidades", v)}
      />
      <SliderControl
        label="Enfoque de investigación"
        value={(subDecisions.enfoqueAplicado as number) ?? 50}
        min={0}
        max={100}
        onChange={(v) => onChange("enfoqueAplicado", v)}
        leftLabel="Básica"
        rightLabel="Aplicada"
      />
      <p className="text-xs text-muted-foreground">
        Forma ingenieros junto a Educación — mayor vinculación universitaria, mayor producción
        efectiva. La investigación básica alimenta el techo de la aplicada: descuidarla mucho
        tiempo termina limitando también lo aplicado.
      </p>

      {scienceFields.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-sm font-medium text-foreground">Catálogo por campo</Label>
          {scienceFields.map((f) => (
            <div key={f.field} className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{SCIENCE_FIELD_LABEL[f.field] ?? f.field}</span>
              <span className="tabular-nums">
                Rendimiento {f.outputIndex.toFixed(0)} · Comercialización {f.commercializationRate.toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label className="text-sm font-medium text-foreground">Programas operativos</Label>
        {SCIENCE_TECH_PROGRAM_TYPES.map(({ type, label }) => {
          const active = scienceTechPrograms.find((p) => p.type === type);
          return (
            <ToggleControl
              key={type}
              label={label}
              value={!!active}
              onChange={(v) => {
                if (v) startProgram(type);
                else if (active) cancelProgram(active.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function SubDecisions({ ministryKey, subDecisions, onSubDecisionChange }: SubDecisionsProps) {
  const pendingInput = useGameStore((s) => s.pendingInput);

  // Fusionar valores pendientes sobre los del estado del juego.
  // El slider de Radix es controlado: necesita ver el valor pendiente
  // para que el thumb no rebote a la posición original al soltar.
  const effectiveSubDecisions = useMemo(() => {
    const pending = pendingInput.subDecisionChanges?.[ministryKey] ?? {};
    return { ...subDecisions, ...pending };
  }, [subDecisions, pendingInput.subDecisionChanges, ministryKey]);

  const handleChange = (key: string, value: number | boolean) => {
    onSubDecisionChange(ministryKey, key, value);
  };

  // Efecto de la configuración actual de este ministerio respecto del punto de partida
  const population = useGameStore((s) => s.gameState?.population);
  const programs = useGameStore((s) => s.gameState?.programs);
  const activeLaws = useGameStore((s) => s.gameState?.activeLaws);
  const context = useMemo(() => ({ programs, activeLaws }), [programs, activeLaws]);
  const effects = useMemo(
    () =>
      population
        ? describeSubDecisionEffects(subDecisionDeltas([{ key: ministryKey, subDecisions: effectiveSubDecisions }], population, context))
        : [],
    [ministryKey, effectiveSubDecisions, population, context],
  );
  // Sub-decisiones cuyo efecto reemplaza hoy un programa o una ley (se avisa para no engañar)
  const suppressed = useMemo(
    () => suppressedSubDecisions({ key: ministryKey, subDecisions: effectiveSubDecisions }, context),
    [ministryKey, effectiveSubDecisions, context],
  );
  const fmtEffect = (e: { value: number; kind: string }) =>
    e.kind === "cost"
      ? `${e.value > 0 ? "+" : "−"}M$ ${(Math.abs(e.value) / 1_000_000).toFixed(1)}/mes`
      : `${e.value > 0 ? "+" : "−"}${Math.abs(e.value).toFixed(e.kind === "indicator" && Math.abs(e.value) < 0.1 ? 3 : 1)}`;

  const renderDecisions = () => {
    switch (ministryKey) {
      case "HEALTH":
        return <HealthDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "EDUCATION":
        return <EducationDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "ECONOMY":
        return <EconomyDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "DEFENSE":
        return <DefenseDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "SECURITY":
        return <SecurityDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "JUSTICE":
        return <JusticeDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "AGRICULTURE":
        return <AgricultureDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "SOCIAL_DEVELOPMENT":
        return <SocialDevelopmentDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "INFRASTRUCTURE":
        return <InfrastructureDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "FOREIGN_AFFAIRS":
        return <ForeignAffairsDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "ENVIRONMENT":
        return <EnvironmentDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "LABOR":
        return <LaborDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "CULTURE":
        return <CultureDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      case "SCIENCE_TECH":
        return <ScienceTechDecisions subDecisions={effectiveSubDecisions} onChange={handleChange} />;
      default:
        return <p className="text-sm text-muted-foreground">Sin decisiones configuradas para este ministerio.</p>;
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <h3 className="text-sm font-heading font-medium text-foreground">Decisiones de política</h3>
      {renderDecisions()}
      <div className="border-t border-border pt-3 space-y-1">
        <p className="text-xs font-medium text-muted-foreground">
          Efecto de esta configuración (respecto del punto de partida)
        </p>
        {suppressed.length > 0 && (
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {suppressed.map((s) => (
              <li key={s.key}>{s.notice}</li>
            ))}
          </ul>
        )}
        {effects.length === 0 ? (
          <p className="text-xs text-muted-foreground">Sin cambios: los indicadores no se alteran.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
            {effects.map((e) => (
              <li key={e.label} className="flex justify-between gap-2">
                <span>{e.label}</span>
                <span className="font-mono tabular-nums">{fmtEffect(e)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

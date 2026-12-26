/** Listas cerradas que comparten el formulario, la validación y la analítica. */
export const NEEDS = {
  agua: "Agua",
  comida: "Comida",
  medicinas: "Medicinas",
  salud: "Atención médica",
  albergue: "Albergue",
  ropa: "Ropa y cobijas",
  higiene: "Higiene y pañales",
  limpieza: "Limpieza de lodo",
  transporte: "Transporte",
  construccion: "Techo y materiales",
  mascotas: "Animales",
  otra: "Otra ayuda",
} as const;
export type Need = keyof typeof NEEDS;
export const NEED_KEYS = Object.keys(NEEDS) as [Need, ...Need[]];

export const URGENCY = { hoy: "Hoy mismo", semana: "Esta semana", puede_esperar: "Puede esperar" } as const;
export type Urgency = keyof typeof URGENCY;

export const GROUPS = {
  ninos: "Niñas o niños",
  mayores: "Adultos mayores",
  embarazo: "Embarazo",
  discapacidad: "Discapacidad",
} as const;
export type Group = keyof typeof GROUPS;

export const STATUS = {
  abierta: "Necesita ayuda",
  en_camino: "Ayuda en camino",
  resuelta: "Resuelta",
  cancelada: "Cancelada",
  vencida: "Sin novedades",
} as const;
export type Status = keyof typeof STATUS;

export const KINDS = {
  gad: "Municipio o prefectura",
  estado: "Institución del Estado",
  ong: "Fundación u ONG",
  iglesia: "Iglesia",
  empresa: "Empresa",
  barrial: "Organización barrial",
  educativa: "Institución educativa",
  otra: "Otra",
} as const;
export type InstitutionKind = keyof typeof KINDS;

export const FLAG_REASONS = {
  falsa: "Parece falsa",
  repetida: "Está repetida",
  datos: "Expone datos personales",
  ofensiva: "Contenido ofensivo",
} as const;
export type FlagReason = keyof typeof FLAG_REASONS;

export const keysOf = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

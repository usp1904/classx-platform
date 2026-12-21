declare module '*/personas.js' {
  export const PERSONAS: Record<string, { id: string; label: string; description: string; defaultLevel: string }>;
  export const PERSONA_IDS: string[];
  export function resolvePersona(value?: string): string;
  export function applyPersonaToAids(aids: any[], persona?: string, ctx?: any): any[];
}

declare module '*/topics.js' {
  export function resolveTopic(opts?: any): any;
}

declare module '*/aid-compose.js' {
  export function composeAidAnswer(opts?: any): any;
  export function makeHydePassage(opts?: any): string;
}

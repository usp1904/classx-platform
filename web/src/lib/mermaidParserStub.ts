export class MermaidParseError extends Error {}

export async function parse() {
  throw new MermaidParseError('This Mermaid diagram parser is not included in the ClassX bundle.');
}

export function isEmResetFrame() {
  return false;
}

export function createRailroadAbnfServices() {
  throw new MermaidParseError('Railroad ABNF diagrams are not supported in the ClassX bundle.');
}

export function createRailroadEbnfServices() {
  throw new MermaidParseError('Railroad EBNF diagrams are not supported in the ClassX bundle.');
}

export function createRailroadPegServices() {
  throw new MermaidParseError('Railroad PEG diagrams are not supported in the ClassX bundle.');
}

export function createRailroadServices() {
  throw new MermaidParseError('Railroad diagrams are not supported in the ClassX bundle.');
}

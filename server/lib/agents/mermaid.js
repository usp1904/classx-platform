// Deterministic Mermaid source builders for the visual agents. Labels come
// from authored lesson data, so every label is stripped of Mermaid syntax.

export function cleanLabel(value, fallback = 'Step') {
  let cleaned = String(value ?? '')
    .replace(/[\[\]{}()";]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length > 60) {
    const cut = cleaned.slice(0, 60);
    const space = cut.lastIndexOf(' ');
    cleaned = (space > 30 ? cut.slice(0, space) : cut).trim();
  }
  return cleaned || fallback;
}

export function mindmapSource(title, branches = []) {
  const lines = ['mindmap', `  root((${cleanLabel(title, 'Chapter')}))`];
  for (const branch of branches) {
    lines.push(`    ${cleanLabel(branch.name || branch.title, 'Concept')}`);
    for (const sub of branch.subtopics || branch.children || []) {
      lines.push(`      ${cleanLabel(typeof sub === 'string' ? sub : sub.name || sub.title, 'Detail')}`);
    }
  }
  return lines.join('\n');
}

function stepLabel(step) {
  if (typeof step === 'string') return step;
  return step?.label || step?.name || step?.title || step?.step || step?.description || '';
}

export function flowchartSource(title, steps = []) {
  const labels = steps.map(stepLabel).filter(Boolean);
  const nodes = labels.length > 1 ? ['Start', ...labels, 'Result'] : labels;
  const lines = ['flowchart TD'];
  nodes.forEach((label, i) => {
    lines.push(`  S${i}["${cleanLabel(label)}"]`);
    if (i > 0) lines.push(`  S${i - 1} --> S${i}`);
  });
  if (!nodes.length) lines.push('  S0["Start"] --> S1["Result"]');
  return lines.join('\n');
}

export function conceptRelations(nodes = [], edges = []) {
  const nodeOf = new Map(nodes.map((n) => [n.id, n]));
  const labelOf = new Map(nodes.map((n) => [n.id, n.label || n.name || n.id]));
  return edges.map((edge) => {
    const from = Array.isArray(edge) ? edge[0] : edge.from;
    const to = Array.isArray(edge) ? edge[1] : edge.to;
    const explicit = Array.isArray(edge) ? null : edge.label || edge.relation;
    const fromLabel = labelOf.get(from) || String(from || '');
    const toLabel = labelOf.get(to) || String(to || '');
    let label = explicit;
    if (!explicit) {
      const fromGroup = String(nodeOf.get(from)?.group || '').toLowerCase();
      const toGroup = String(nodeOf.get(to)?.group || '').toLowerCase();
      if (/goal/.test(toGroup)) label = 'applies-to';
      else if (/proof/.test(toGroup)) label = 'supports-proof';
      else if (/technique/.test(toGroup)) label = 'solved-by';
      else if (/algorithm/.test(toGroup)) label = 'computed-by';
      else if (/application/.test(toGroup) || /application/.test(fromGroup)) label = 'used-in';
      else if (/cause|reason|leads|because/i.test(fromLabel) || /effect|result/i.test(toLabel)) label = 'causes';
      else if (/depend|require|prereq/i.test(toLabel)) label = 'depends-on';
      else label = 'builds-on';
    }
    return { from, to, label, fromLabel, toLabel };
  });
}

export function diagramSource(title, props = {}) {
  const rawNodes = props?.nodes || props?.points || props?.steps || [];
  const labels = rawNodes.map((n) => (typeof n === 'string' ? n : n?.label || n?.name || n?.title)).filter(Boolean);
  const nodes = labels.length > 1 ? labels.slice(0, 6) : [title || 'Diagram', ...labels];
  const lines = ['flowchart LR'];
  nodes.forEach((label, i) => {
    lines.push(`  D${i}["${cleanLabel(label)}"]`);
    if (i > 0) lines.push(`  D${i - 1} --> D${i}`);
  });
  return lines.join('\n');
}

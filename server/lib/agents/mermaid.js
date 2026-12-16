// Deterministic Mermaid source builders for the visual agents. Labels come
// from authored lesson data, so every label is stripped of Mermaid syntax.

export function cleanLabel(value, fallback = 'Step') {
  let cleaned = String(value ?? '')
    .replace(/[\[\]{}()";|]/g, ' ')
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
  const rawNodes = props?.nodes || props?.points || props?.steps || props?.labels || [];
  let labels = rawNodes
    .map((n) => (typeof n === 'string' ? n : n?.label || n?.name || n?.title || n?.text || n?.description))
    .filter(Boolean);
  if (!labels.length && Array.isArray(props?.markers)) {
    labels = props.markers
      .slice()
      .sort((a, b) => Number(a?.position) - Number(b?.position))
      .map((m) => (typeof m === 'string' ? m : m?.label || m?.name || (m?.position != null ? String(m.position) : '')))
      .filter(Boolean);
  }
  if (!labels.length) {
    const measures = [];
    if (Array.isArray(props?.points)) {
      labels.push(...props.points.map((point, i) => (Array.isArray(point) ? `Point ${i + 1} (${point.join(', ')})` : String(point))));
    }
    if (Array.isArray(props?.angles)) labels.push(...props.angles.map((a) => `Angle ${a}°`));
    if (Array.isArray(props?.sides)) labels.push(...props.sides.map((s, i) => `Side ${i + 1} = ${s}`));
    if (props?.objectHeight != null) measures.push(`Object height: ${props.objectHeight} ${props.unit || ''}`.trim());
    if (props?.observerDistance != null) measures.push(`Observer distance: ${props.observerDistance} ${props.unit || ''}`.trim());
    if (props?.angle != null) measures.push(`Angle of elevation: ${props.angle}°`);
    labels.push(...measures);
  }
  const nodes = [title || 'Diagram', ...labels.filter((label) => label !== title).slice(0, 6)];
  const lines = ['flowchart LR'];
  nodes.forEach((label, i) => {
    lines.push(`  D${i}["${cleanLabel(label)}"]`);
    if (i > 0) lines.push(`  D${i - 1} --> D${i}`);
  });
  return lines.join('\n');
}

// Concept map with labelled edges: every connector carries the authored
// relation verb, so the graph is readable without hovering.
export function conceptMapSource(title, nodes = [], relations = []) {
  const lines = ['flowchart LR'];
  const declared = new Set();
  const nodeId = (id, label) => {
    const safe = String(id || label || 'node').replace(/[^A-Za-z0-9_]/g, '_');
    if (!declared.has(safe)) {
      declared.add(safe);
      lines.push(`  ${safe}["${cleanLabel(label, 'Concept')}"]`);
    }
    return safe;
  };
  for (const relation of relations) {
    const from = nodeId(relation.from, relation.fromLabel);
    const to = nodeId(relation.to, relation.toLabel);
    const label = relation.label ? `|${cleanLabel(relation.label, 'relates-to')}|` : '';
    lines.push(`  ${from} -->${label} ${to}`);
  }
  if (relations.length === 0 && nodes.length) {
    const ids = nodes.map((n, i) => nodeId(n.id || `n-${i}`, n.label || n.name || `Concept ${i + 1}`));
    ids.forEach((id, i) => { if (i > 0) lines.push(`  ${ids[i - 1]} --> ${id}`); });
  }
  return lines.join('\n');
}

// Structured flowchart: decision nodes are diamonds, process nodes are
// rectangles, and every branch carries a Yes/No or next label.
export function structuredFlowchartSource(title, nodes = []) {
  const lines = ['flowchart TD'];
  const idOf = (order) => `F${order}`;
  for (const node of nodes) {
    const label = cleanLabel(node.label || node.action || `Step ${node.order}`, 'Step');
    if (node.kind === 'decision') lines.push(`  ${idOf(node.order)}{"${label}"}`);
    else if (node.kind === 'end') lines.push(`  ${idOf(node.order)}(["${label}"])`);
    else lines.push(`  ${idOf(node.order)}["${label}"]`);
  }
  for (const node of nodes) {
    if (node.kind === 'decision') {
      if (node.yes) lines.push(`  ${idOf(node.order)} -->|Yes| ${idOf(node.yes)}`);
      if (node.no) lines.push(`  ${idOf(node.order)} -->|No| ${idOf(node.no)}`);
    } else if (node.next) {
      lines.push(`  ${idOf(node.order)} --> ${idOf(node.next)}`);
    }
  }
  if (nodes.length === 0) lines.push('  S0["Start"] --> S1["Result"]');
  return lines.join('\n');
}


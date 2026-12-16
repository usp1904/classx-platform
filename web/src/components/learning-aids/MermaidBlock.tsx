import React, { useEffect, useId, useState } from 'react';

let mermaidPromise: Promise<any> | null = null;

function loadMermaid() {
  mermaidPromise ??= import('mermaid').then((mod) => {
    const mermaid = (mod as any).default ?? mod;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: 'base',
      flowchart: { htmlLabels: false, useMaxWidth: true, curve: 'basis' },
      themeVariables: {
        primaryColor: '#DCE9E2',
        primaryBorderColor: '#1B4332',
        primaryTextColor: '#18181B',
        lineColor: '#1B4332',
        textColor: '#18181B',
      },
    });
    return mermaid;
  });
  return mermaidPromise;
}

function sanitizeSvg(svg: string): string {
  if (typeof DOMParser === 'undefined') {
    return svg
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '')
      .replace(/(href|src)\s*=\s*"(?:javascript:|data:text\/html)[^"]*"/gi, '');
  }
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  doc.querySelectorAll('script, iframe, object, embed, link, meta, base, form, input, textarea, button').forEach((node) => node.remove());
  doc.querySelectorAll('*').forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
      else if (/^(href|src|xlink:href)$/i.test(attr.name) && /^\s*(javascript:|data:text\/html)/i.test(attr.value)) node.removeAttribute(attr.name);
    }
  });
  return new XMLSerializer().serializeToString(doc.documentElement);
}

export function MermaidBlock({ source, fallback }: { source?: string; fallback?: React.ReactNode }) {
  const rawId = useId().replace(/[^A-Za-z0-9]/g, '');
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!source) return;
    let active = true;
    loadMermaid()
      .then(async (mermaid) => {
        if (!active) return;
        const result = await mermaid.render(`mm-${rawId}`, source);
        if (!active) return;
        setSvg(sanitizeSvg(result.svg || ''));
      })
      .catch((err) => { if (active) { console.error('Mermaid render failed', err); setFailed(true); } });
    return () => { active = false; };
  }, [source, rawId]);

  if (!source) return <>{fallback ?? null}</>;
  if (failed || !svg) {
    return (
      <div className="mermaid-fallback">
        {fallback ?? <pre className="text-[11px] whitespace-pre-wrap">{source}</pre>}
      </div>
    );
  }
  return (
    <div
      className="mermaid-block overflow-x-auto"
      role="img"
      aria-label="Diagram"
      // SVG comes from Mermaid with strict security level + sanitization above.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

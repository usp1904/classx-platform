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
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '');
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
      .catch(() => { if (active) setFailed(true); });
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

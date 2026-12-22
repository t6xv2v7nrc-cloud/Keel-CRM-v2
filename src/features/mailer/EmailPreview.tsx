import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** The email exactly as it is sent, in a frame of its own (no scripts), as on a computer or on a phone. The tables never
 *  go narrower than `min`, so a phone's mail app shrinks the email to fit: the phone view does the same. */
export function EmailPreview({ html, view, min }: { html: string; view: 'computer' | 'phone'; min: number }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [room, setRoom] = useState(0);
  const [height, setHeight] = useState(600);
  const phone = view === 'phone';
  const width = phone ? min + 32 : Math.max(min + 32, room);
  const shown = phone ? Math.min(390, room) : room;
  const scale = room ? Math.min(1, shown / width) : 1;

  useLayoutEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(() => setRoom(box.current?.clientWidth ?? 0));
    ro.observe(box.current);
    setRoom(box.current.clientWidth);
    return () => ro.disconnect();
  }, []);

  const measure = () => {
    const body = frame.current?.contentDocument?.body;
    if (body) setHeight(Math.ceil(body.scrollHeight) + 2);
  };
  useEffect(() => { const t = setTimeout(measure, 60); return () => clearTimeout(t); }, [html, width]);

  const doc = `<!doctype html><html><head><meta charset="utf-8"><base href="${window.location.origin}/"><style>html,body{margin:0;background:#fff}body{padding:16px;overflow:hidden}</style></head><body>${html}</body></html>`;
  return (
    <div ref={box} className="w-full overflow-hidden">
      <div className="mx-auto overflow-hidden bg-white" style={{ width: width * scale || '100%', height: height * scale }}>
        <iframe ref={frame} title="The email as it will arrive" sandbox="allow-same-origin" srcDoc={doc} onLoad={measure} tabIndex={-1} scrolling="no"
          className="pointer-events-none block border-0 bg-white" style={{ width, height, transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: '0 0' }} />
      </div>
    </div>
  );
}

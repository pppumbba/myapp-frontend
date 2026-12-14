import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshCw01 } from '@untitledui/icons';
import { ApiError } from '../../lib/api';
import { metaApi, type Meta } from '../../lib/metaApi';
import { pageApi, type Widget } from '../../lib/pageApi';
import { Alert } from '../../components/ui';
import { Button } from '@/components/base/buttons/button';
import { t } from '@/i18n';
import { DrawingEditor, type DrawingEmbed } from '../drawing/DrawingEditorPage';

/**
 * A widget meta in a project tab. In a project a widget is a drawing: one with no library widget
 * yet gets a drawn one at once (named after it, tied to it by widget_id) and opens in the drawing
 * editor, as does one whose library widget is drawn. Any other widget shows as before (fallback).
 */
export function WidgetDrawingTab({ metaId, embed, fallback }: { metaId: number; embed: DrawingEmbed; fallback: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [widget, setWidget] = useState<Widget | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    metaApi.get(metaId).then(
      async (m) => {
        const list = m.widget_id ? await pageApi.widgets() : [];
        if (!live) return;
        setMeta(m);
        setWidget(list.find((w) => w.id === m.widget_id) ?? null);
      },
      (err) => live && setError(err instanceof ApiError ? err.message : t('It could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, [metaId]);

  const drawn = widget?.renderer === 'drawing' && widget.template_meta_id ? widget.template_meta_id : null;
  const { onDrawing } = embed;
  useEffect(() => {
    if (widget !== undefined && !drawn) onDrawing?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page's callback changes every render
  }, [widget, drawn]);

  // A widget with no library widget becomes a drawing as soon as it's opened (once, even when
  // React runs effects twice).
  const started = useRef(false);
  useEffect(() => {
    if (widget !== null || !meta || started.current) return;
    started.current = true;
    void drawIt();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when loaded without a widget
  }, [widget, meta]);

  async function drawIt() {
    if (!meta) return;
    setBusy(true);
    setError(null);
    const base = meta.code.toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 80) || 'drawing';
    const input = { name: meta.name, renderer: 'drawing', category: 'Drawings', props: [] };
    try {
      // The meta's code names the library widget too, unless a widget has it already.
      const made = await pageApi.createWidget({ ...input, code: base }).catch(() => pageApi.createWidget({ ...input, code: `${base}_${meta.id}` }));
      await metaApi.update(meta.id, { widget_id: made.id });
      setWidget(made);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('It could not be made.'));
    } finally {
      setBusy(false);
    }
  }

  if (drawn) return <DrawingEditor templateId={drawn} embed={embed} />;
  if (widget) return <>{fallback}</>;
  if (!error) return <div className="m-6 h-48 animate-pulse rounded-xl bg-secondary motion-reduce:animate-none" aria-busy="true" />;

  // Only when making its drawing failed: why, and another go.
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <Alert>{error}</Alert>
      {meta && (
        <Button size="sm" color="secondary" iconLeading={RefreshCw01} isLoading={busy} showTextWhileLoading onPress={drawIt}>
          {t('Try again')}
        </Button>
      )}
    </div>
  );
}

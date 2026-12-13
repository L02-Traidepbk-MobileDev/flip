import { createElement, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { InteractiveMapProps, MapStatePayload } from './InteractiveMap.types';
import { buildInteractiveMapHtml } from './mapHtml';

export function InteractiveMap({
  userLocation = null,
  markers = [],
  selectedMarkerId = null,
  onSelectMarker,
  interactive = true,
}: InteractiveMapProps) {
  const iframeRef = useRef<{ contentWindow?: { postMessage: (msg: string, target: string) => void } | null } | null>(null);
  const initialHtmlRef = useRef<string | null>(null);

  const statePayload: MapStatePayload = useMemo(
    () => ({
      userLocation,
      markers,
      selectedMarkerId,
      interactive,
    }),
    [userLocation, markers, selectedMarkerId, interactive],
  );

  if (initialHtmlRef.current === null) {
    initialHtmlRef.current = buildInteractiveMapHtml(statePayload);
  }

  useEffect(() => {
    const win = typeof window !== 'undefined' ? window : null;
    if (!win) return;

    function handleMessage(event: { data?: unknown }) {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data || typeof data !== 'object') return;
        const msg = data as { type?: string; id?: string };
        if (msg.type === 'selectMarker' && msg.id && onSelectMarker) {
          onSelectMarker(msg.id);
        } else if (msg.type === 'ready') {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ type: 'setState', payload: statePayload }),
            '*',
          );
        }
      } catch {
        // Ignore unrelated window messages on web (e.g. devtools).
      }
    }

    win.addEventListener('message', handleMessage as never);
    return () => win.removeEventListener('message', handleMessage as never);
  }, [onSelectMarker, statePayload]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ type: 'setState', payload: statePayload }),
      '*',
    );
  }, [statePayload]);

  return (
    <View style={styles.container}>
      {createElement('iframe', {
        ref: iframeRef,
        srcDoc: initialHtmlRef.current,
        title: 'Bản đồ Flip',
        style: {
          border: 'none',
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: interactive ? 'auto' : 'none',
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});

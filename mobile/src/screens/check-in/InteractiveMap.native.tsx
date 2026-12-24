import { type ComponentType, type RefObject, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView, { type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import type { InteractiveMapProps, MapStatePayload } from './InteractiveMap.types';
import { buildInteractiveMapHtml } from './mapHtml';

type WebViewHandle = {
  postMessage: (data: string) => void;
};

const NativeWebView = WebView as unknown as ComponentType<
  WebViewProps & { ref?: RefObject<WebViewHandle | null> }
>;

export function InteractiveMap({
  userLocation = null,
  markers = [],
  selectedMarkerId = null,
  onSelectMarker,
  interactive = true,
}: InteractiveMapProps) {
  const webViewRef = useRef<WebViewHandle | null>(null);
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
    webViewRef.current?.postMessage(
      JSON.stringify({ type: 'setState', payload: statePayload }),
    );
  }, [statePayload]);

  function handleMessage(event: WebViewMessageEvent) {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as { type?: string; id?: string };
      if (msg.type === 'selectMarker' && msg.id && onSelectMarker) {
        onSelectMarker(msg.id);
      } else if (msg.type === 'ready') {
        webViewRef.current?.postMessage(
          JSON.stringify({ type: 'setState', payload: statePayload }),
        );
      }
    } catch {
      // Ignore malformed messages from embedded page.
    }
  }

  return (
    <View pointerEvents={interactive ? 'auto' : 'none'} style={styles.container}>
      <NativeWebView
        ref={webViewRef}
        domStorageEnabled
        javaScriptEnabled
        nestedScrollEnabled
        onMessage={handleMessage}
        originWhitelist={['*']}
        scrollEnabled={false}
        source={{ html: initialHtmlRef.current }}
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

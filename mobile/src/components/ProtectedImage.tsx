import { useEffect, useState, type ReactNode } from 'react';
import { Image, type ImageProps, type ImageSourcePropType, Platform } from 'react-native';
import { resolveApiUrl } from '../services/api';

type ProtectedImageProps = Omit<ImageProps, 'source'> & {
  uri?: string | null;
  fallbackSource?: ImageSourcePropType;
  fallbackElement?: ReactNode;
  token?: string | null;
};

/**
 * Renders either a local bundled asset (`fallbackSource`) or a protected API image URL.
 * `onLoad` fires only for the real photo, not for the fallback.
 * On web, `<img>` cannot send `Authorization` headers directly, so we fetch a Blob first.
 */
export function ProtectedImage({
  uri,
  fallbackSource,
  fallbackElement,
  token,
  ...rest
}: ProtectedImageProps) {
  const [webBlobUrl, setWebBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const resolvedUrl = uri ? resolveApiUrl(uri) : null;
  const isLocalUri = Boolean(
    resolvedUrl && /^(file:|content:|data:|blob:|ph:|assets-library:)/i.test(resolvedUrl),
  );

  useEffect(() => {
    setFailed(false);

    if (Platform.OS !== 'web' || !resolvedUrl) {
      setWebBlobUrl(null);
      return;
    }

    // Local/data/blob URLs or unauthenticated URLs can be rendered directly without custom headers.
    if (isLocalUri || !token) {
      setWebBlobUrl(resolvedUrl);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    fetch(resolvedUrl, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error('Image fetch failed');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setWebBlobUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [resolvedUrl, token]);

  if (failed || !resolvedUrl) {
    if (fallbackElement !== undefined) return <>{fallbackElement}</>;
    return fallbackSource ? <Image {...rest} onLoad={undefined} source={fallbackSource} /> : null;
  }

  if (Platform.OS === 'web') {
    const src = webBlobUrl;
    if (!src) {
      if (fallbackElement !== undefined) return <>{fallbackElement}</>;
      return fallbackSource ? <Image {...rest} onLoad={undefined} source={fallbackSource} /> : null;
    }
    return <Image {...rest} onError={() => setFailed(true)} source={{ uri: src }} />;
  }

  return (
    <Image
      {...rest}
      onError={() => setFailed(true)}
      source={
        isLocalUri
          ? { uri: resolvedUrl }
          : {
              uri: resolvedUrl,
              headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            }
      }
    />
  );
}

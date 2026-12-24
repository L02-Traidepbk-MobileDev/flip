import type { MapStatePayload } from './InteractiveMap.types';

export const DEFAULT_MAP_CENTER = {
  latitude: 10.7731,
  longitude: 106.6596,
};

/**
 * Builds an interactive Leaflet + OpenStreetMap HTML page with bidirectional postMessage sync.
 */
export function buildInteractiveMapHtml(initialState: MapStatePayload): string {
  const initialJson = JSON.stringify(initialState).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    * { box-sizing: border-box; }
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #F4EFEF;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      background: rgba(255,255,255,0.72) !important;
      padding: 1px 4px !important;
    }
    .user-dot-wrap {
      position: relative;
      width: 22px;
      height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .user-dot-pulse {
      position: absolute;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: rgba(37, 99, 235, 0.28);
      animation: pulse 2s ease-out infinite;
    }
    .user-dot-core {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #2563EB;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      z-index: 2;
    }
    @keyframes pulse {
      0% { transform: scale(0.8); opacity: 0.9; }
      100% { transform: scale(2.1); opacity: 0; }
    }
    .venue-pin {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #FFFFFF;
      color: #372332;
      border: 1px solid #EADFE3;
      border-radius: 12px;
      padding: 5px 9px;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.25;
      white-space: nowrap;
      box-shadow: 0 3px 10px rgba(43, 31, 36, 0.16);
      transform: translate(-50%, calc(-100% - 6px));
      transition: transform 0.15s ease, background-color 0.15s ease;
    }
    .venue-pin::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: -5px;
      transform: translateX(-50%);
      border-left: 5px solid transparent;
      border-right: 5px solid transparent;
      border-top: 6px solid #FFFFFF;
    }
    .venue-pin.selected {
      background: #D91E5B;
      color: #FFFFFF;
      border-color: #D91E5B;
      transform: translate(-50%, calc(-100% - 7px)) scale(1.04);
      z-index: 1000;
    }
    .venue-pin.selected::after {
      border-top-color: #D91E5B;
    }
    .venue-pin-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: #D91E5B;
    }
    .venue-pin.selected .venue-pin-icon {
      color: #FFFFFF;
    }
    .moment-pin-wrap {
      position: relative;
      width: 42px;
      height: 54px;
      transform: translate(-50%, -85%);
      cursor: pointer;
    }
    .moment-pin-back {
      position: absolute;
      inset: 0;
      border-radius: 9px;
      background: #FFDDE4;
      border: 1.5px solid #D91E5B;
      transform: rotate(-12deg) translate(-5px, 2px);
      box-shadow: 0 3px 8px rgba(43, 31, 36, 0.16);
    }
    .moment-pin-card {
      position: absolute;
      inset: 0;
      border-radius: 9px;
      background: #FFFCF8;
      border: 1.5px solid #D91E5B;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 10px rgba(217, 30, 91, 0.22);
    }
    .moment-pin-heart {
      color: #D91E5B;
      font-size: 18px;
      line-height: 1;
    }
    .moment-pin-badge {
      position: absolute;
      top: -6px;
      right: -6px;
      min-width: 19px;
      height: 19px;
      padding: 0 4px;
      border-radius: 999px;
      background: #D91E5B;
      color: #FFFFFF;
      font-size: 10.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1.5px solid #FFFFFF;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2);
    }
    .map-controls {
      position: absolute;
      right: 10px;
      bottom: 22px;
      z-index: 900;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ctrl-btn {
      width: 32px;
      height: 32px;
      border-radius: 999px;
      border: 1px solid rgba(43, 31, 36, 0.12);
      background: rgba(255, 255, 255, 0.95);
      color: #2B1F24;
      font-size: 16px;
      font-weight: 700;
      line-height: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
      padding: 0;
    }
    .ctrl-btn:active {
      transform: scale(0.94);
    }
    .ctrl-btn.gps {
      color: #E31B6D;
      font-size: 15px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="map-controls" id="controls">
    <button class="ctrl-btn" id="zoomIn" title="Phóng to">+</button>
    <button class="ctrl-btn" id="zoomOut" title="Thu nhỏ">−</button>
    <button class="ctrl-btn gps" id="recenter" title="Về vị trí hiện tại">◎</button>
  </div>

  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function () {
      var initial = ${initialJson};
      var fallbackCenter = [${DEFAULT_MAP_CENTER.latitude}, ${DEFAULT_MAP_CENTER.longitude}];
      var firstCenter = initial.userLocation
        ? [initial.userLocation.latitude, initial.userLocation.longitude]
        : (initial.markers && initial.markers.length > 0
            ? [initial.markers[0].latitude, initial.markers[0].longitude]
            : fallbackCenter);

      function postToHost(payload) {
        var json = JSON.stringify(payload);
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(json);
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage(json, '*');
        }
      }

      if (typeof L === 'undefined') {
        document.getElementById('map').innerHTML =
          '<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:16px;text-align:center;color:#6E5C64;font-size:13px;">Không tải được lớp bản đồ. Hãy kiểm tra kết nối mạng.</div>';
        return;
      }

      var map = L.map('map', {
        center: firstCenter,
        zoom: 17,
        zoomControl: false,
        dragging: initial.interactive !== false,
        touchZoom: initial.interactive !== false,
        scrollWheelZoom: initial.interactive !== false,
        doubleClickZoom: initial.interactive !== false,
        boxZoom: initial.interactive !== false,
      });

      var primaryTiles = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        }
      );

      var fallbackTilesAdded = false;
      primaryTiles.on('tileerror', function () {
        if (fallbackTilesAdded) return;
        fallbackTilesAdded = true;
        L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          subdomains: 'abc',
          maxZoom: 19,
        }).addTo(map);
      });
      primaryTiles.addTo(map);

      var userLayer = L.layerGroup().addTo(map);
      var markerLayer = L.layerGroup().addTo(map);
      var currentState = initial;
      var lastFocusedKey = '';

      function escapeHtml(text) {
        var div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
      }

      function renderState(nextState) {
        currentState = nextState || currentState;
        var controlsEl = document.getElementById('controls');
        if (controlsEl) {
          controlsEl.style.display = currentState.interactive === false ? 'none' : 'flex';
        }

        if (currentState.interactive === false) {
          map.dragging.disable();
          map.touchZoom.disable();
          map.scrollWheelZoom.disable();
        } else {
          map.dragging.enable();
          map.touchZoom.enable();
          map.scrollWheelZoom.enable();
        }

        userLayer.clearLayers();
        if (currentState.userLocation) {
          var u = currentState.userLocation;
          L.circle([u.latitude, u.longitude], {
            radius: 150,
            color: '#E31B6D',
            weight: 1.2,
            dashArray: '5, 5',
            fillColor: '#E31B6D',
            fillOpacity: 0.07,
          }).addTo(userLayer);

          if (typeof u.accuracy === 'number' && u.accuracy > 0) {
            L.circle([u.latitude, u.longitude], {
              radius: Math.min(u.accuracy, 80),
              color: '#2563EB',
              weight: 1,
              fillColor: '#3B82F6',
              fillOpacity: 0.14,
            }).addTo(userLayer);
          }

          var userIcon = L.divIcon({
            className: '',
            html: '<div class="user-dot-wrap"><div class="user-dot-pulse"></div><div class="user-dot-core"></div></div>',
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          });
          L.marker([u.latitude, u.longitude], { icon: userIcon, interactive: false }).addTo(userLayer);
        }

        markerLayer.clearLayers();
        var markers = currentState.markers || [];
        var selectedMarker = null;

        for (var i = 0; i < markers.length; i++) {
          (function (item) {
            var isSelected = item.id === currentState.selectedMarkerId;
            if (isSelected) selectedMarker = item;

            var pinIcon;
            if (item.kind === 'moment') {
              var tilt = typeof item.tiltDeg === 'number' ? item.tiltDeg : 6;
              var badge =
                typeof item.badgeCount === 'number' && item.badgeCount > 0
                  ? '<span class="moment-pin-badge">' + item.badgeCount + '</span>'
                  : '';
              pinIcon = L.divIcon({
                className: '',
                html:
                  '<div class="moment-pin-wrap" title="' +
                  escapeHtml(item.name) +
                  '">' +
                  '<div class="moment-pin-back"></div>' +
                  '<div class="moment-pin-card" style="transform: rotate(' +
                  tilt +
                  'deg);">' +
                  '<span class="moment-pin-heart">&#9829;</span>' +
                  '</div>' +
                  badge +
                  '</div>',
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              });
            } else {
              pinIcon = L.divIcon({
                className: '',
                html:
                  '<div class="venue-pin ' +
                  (isSelected ? 'selected' : '') +
                  '"><span class="venue-pin-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z"/></svg></span><span>' +
                  escapeHtml(item.name) +
                  '</span></div>',
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              });
            }

            var m = L.marker([item.latitude, item.longitude], {
              icon: pinIcon,
              zIndexOffset: isSelected ? 500 : 0,
            }).addTo(markerLayer);

            m.on('click', function () {
              postToHost({ type: 'selectMarker', id: item.id });
            });
          })(markers[i]);
        }

        var focusTarget = selectedMarker
          ? [selectedMarker.latitude, selectedMarker.longitude]
          : currentState.userLocation
            ? [currentState.userLocation.latitude, currentState.userLocation.longitude]
            : (markers.length > 0 ? [markers[0].latitude, markers[0].longitude] : null);

        var focusKey = focusTarget
          ? focusTarget[0].toFixed(5) + ',' + focusTarget[1].toFixed(5) + ':' + (currentState.selectedMarkerId || '')
          : '';

        if (focusTarget && focusKey !== lastFocusedKey) {
          lastFocusedKey = focusKey;
          map.setView(focusTarget, Math.max(map.getZoom(), 17), { animate: true });
        }
      }

      document.getElementById('zoomIn').addEventListener('click', function () {
        map.zoomIn();
      });
      document.getElementById('zoomOut').addEventListener('click', function () {
        map.zoomOut();
      });
      document.getElementById('recenter').addEventListener('click', function () {
        var u = currentState.userLocation;
        var target = u
          ? [u.latitude, u.longitude]
          : (currentState.markers && currentState.markers.length > 0
              ? [currentState.markers[0].latitude, currentState.markers[0].longitude]
              : fallbackCenter);
        map.setView(target, 17, { animate: true });
      });

      function handleIncoming(raw) {
        try {
          var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (parsed && parsed.type === 'setState') {
            renderState(parsed.payload);
          }
        } catch (e) {}
      }

      window.addEventListener('message', function (ev) {
        handleIncoming(ev.data);
      });
      document.addEventListener('message', function (ev) {
        handleIncoming(ev.data);
      });

      renderState(initial);
      postToHost({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
}

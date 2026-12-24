export type MapCoord = {
  latitude: number;
  longitude: number;
  accuracy?: number;
};

export type MapVenueMarker = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  subtitle?: string;
  isCurrent?: boolean;
  kind?: 'venue' | 'moment';
  badgeCount?: number;
  tiltDeg?: number;
};

export type MapStatePayload = {
  userLocation: MapCoord | null;
  markers: MapVenueMarker[];
  selectedMarkerId?: string | null;
  interactive: boolean;
};

export type InteractiveMapProps = {
  userLocation?: MapCoord | null;
  markers?: MapVenueMarker[];
  selectedMarkerId?: string | null;
  onSelectMarker?: (id: string) => void;
  interactive?: boolean;
};

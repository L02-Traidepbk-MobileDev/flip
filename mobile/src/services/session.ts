import { createContext, useContext } from 'react';
import type { Session } from './api';

export type ActiveCheckinVenue = {
  id: string;
  name: string;
  fullName: string;
  subtitle: string;
  category?: string;
  latitude: number;
  longitude: number;
  venueLatitude?: number;
  venueLongitude?: number;
  accuracy?: number;
  capturedAt?: string;
  distanceMeters?: number;
  isCurrent?: boolean;
  eligible: boolean;
};

export type ActiveCheckinState = {
  venue: ActiveCheckinVenue;
  momentCount: number;
};

export const SessionContext = createContext<{
  session: Session | null;
  setSession: (session: Session | null) => void;
  activeCheckin: ActiveCheckinState | null;
  setActiveCheckin: (checkin: ActiveCheckinState | null) => void;
}>({
  session: null,
  setSession: () => {},
  activeCheckin: null,
  setActiveCheckin: () => {},
});

export function useSession() {
  return useContext(SessionContext);
}

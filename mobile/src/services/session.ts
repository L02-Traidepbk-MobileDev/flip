import { createContext, useContext } from 'react';
import type { Session } from './api';

export const SessionContext = createContext<{
  session: Session | null;
  setSession: (session: Session | null) => void;
}>({ session: null, setSession: () => {} });

export function useSession() {
  return useContext(SessionContext);
}

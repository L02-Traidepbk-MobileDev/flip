export type MainTabKey = 'check-in' | 'discovery' | 'chat' | 'notifications';

const TAB_ORDER: Record<MainTabKey, number> = {
  'check-in': 0,
  discovery: 1,
  chat: 2,
  notifications: 3,
};

/** +1 when moving to a tab on the right, -1 when moving to a tab on the left, 0 otherwise. */
let pendingDirection: -1 | 0 | 1 = 0;

/** Records horizontal slide direction based on navbar tab order. */
export function setTabTransition(from: MainTabKey, to: MainTabKey) {
  const fromIdx = TAB_ORDER[from];
  const toIdx = TAB_ORDER[to];
  if (toIdx > fromIdx) {
    pendingDirection = 1;
  } else if (toIdx < fromIdx) {
    pendingDirection = -1;
  } else {
    pendingDirection = 0;
  }
}

/** Reads and consumes the pending slide direction once on entering the target tab. */
export function consumeTabTransitionDirection(): -1 | 0 | 1 {
  const dir = pendingDirection;
  pendingDirection = 0;
  return dir;
}

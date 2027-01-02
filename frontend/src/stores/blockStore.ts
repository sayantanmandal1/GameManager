import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface BlockState {
  blocked: Record<string, string>;
  block: (userId: string, username: string) => void;
  unblockAll: () => void;
}

export const useBlockStore = create<BlockState>()(
  persist(
    (set) => ({
      blocked: {},
      block: (userId, username) =>
        set((state) => ({ blocked: { ...state.blocked, [userId]: username.slice(0, 64) } })),
      unblockAll: () => set({ blocked: {} }),
    }),
    { name: 'blocked-users' },
  ),
);

export function isBlocked(userId: string | undefined): boolean {
  return !!userId && userId in useBlockStore.getState().blocked;
}

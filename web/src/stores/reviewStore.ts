import { create } from 'zustand';

interface ReviewState {
  pendingCount: number;
  setPendingCount: (count: number) => void;
}

export const useReviewStore = create<ReviewState>()((set) => ({
  pendingCount: 0,
  setPendingCount: (count) => set({ pendingCount: Math.max(0, count) }),
}));

import { create } from 'zustand';
import type { ExecutionStep, ExecutionStatus } from '../types/execution';

interface ExecutionState {
  status: ExecutionStatus;
  steps: ExecutionStep[];
  currentStep: number;

  setStatus: (status: ExecutionStatus) => void;
  setSteps: (steps: ExecutionStep[]) => void;
  nextStep: () => void;
  previousStep: () => void;
  goToStep: (index: number) => void;
  resetExecution: () => void;
}

export const useExecutionStore = create<ExecutionState>((set) => ({
  status: 'idle',
  steps: [],
  currentStep: 0,

  setStatus: (status) => set({ status }),

  setSteps: (steps) =>
    set({
      steps,
      currentStep: 0,
      status: steps.length > 0 ? 'paused' : 'idle',
    }),

  nextStep: () =>
    set((state) => ({
      currentStep: Math.min(state.currentStep + 1, Math.max(state.steps.length - 1, 0)),
    })),

  previousStep: () =>
    set((state) => ({
      currentStep: Math.max(state.currentStep - 1, 0),
    })),

  goToStep: (index) =>
    set((state) => ({
      currentStep: Math.min(Math.max(index, 0), Math.max(state.steps.length - 1, 0)),
    })),

  resetExecution: () =>
    set({
      status: 'idle',
      steps: [],
      currentStep: 0,
    }),
}));

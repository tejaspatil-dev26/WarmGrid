import type { ForecastStatus } from './useShelterWeather'
import { createContext, useContext } from 'react'
import type {
  AllocationPlan,
  DashboardSummary,
  DeliveryStatus,
  PriorityScore,
  User,
  WarmGridState,
} from '../types'
import type {
  CreateDonationInput,
  CreateRequestInput,
  CreateShelterInput,
} from '../services/mockApi'

export interface WarmGridContextValue {
  state: WarmGridState | null
  forecast: ForecastStatus
  loading: boolean
  error: string | null
  currentUser: User | null
  demoUsers: User[]
  isMockMode: boolean
  priorityScores: PriorityScore[]
  summary: DashboardSummary
  loginAsDemoUser: (userId: string) => void
  logout: () => void
  refresh: () => Promise<void>
  resetDemoData: () => Promise<void>
  createShelter: (input: CreateShelterInput) => Promise<void>
  updateShelter: (shelterId: string, patch: Partial<CreateShelterInput>) => Promise<void>
  createRequest: (input: CreateRequestInput) => Promise<void>
  updateRequest: (
    requestId: string,
    patch: { requiredQuantity: number; currentlyAvailableQuantity: number; notes: string },
  ) => Promise<void>
  addDonation: (input: CreateDonationInput) => Promise<void>
  generateAllocationDraft: () => Promise<AllocationPlan>
  approveAllocationPlan: (plan: AllocationPlan) => Promise<void>
  cancelApprovedAllocation: (planId: string) => Promise<void>
  claimDeliveryTask: (taskId: string, expectedVersion?: number) => Promise<void>
  updateDeliveryStatus: (
    taskId: string,
    nextStatus: DeliveryStatus,
    expectedVersion?: number,
  ) => Promise<void>
}

export const WarmGridContext = createContext<WarmGridContextValue | null>(null)

export function useWarmGrid(): WarmGridContextValue {
  const ctx = useContext(WarmGridContext)
  if (!ctx) {
    throw new Error('useWarmGrid must be used within a WarmGridProvider')
  }
  return ctx
}

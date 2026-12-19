import type {
  AllocationPlan,
  DashboardSummary,
  DeliveryStatus,
  User,
  WarmGridState,
  WeatherData,
} from '../types'
import { api } from './api'
import {
  mockApi,
  type CreateDonationInput,
  type CreateRequestInput,
  type CreateShelterInput,
} from './mockApi'

export function isDemoMockMode(): boolean {
  const flag = import.meta.env.VITE_USE_MOCK_DATA
  if (flag === 'false' && import.meta.env.VITE_API_BASE_URL) {
    return false
  }
  return true
}

export const warmGridService = {
  isMockMode: isDemoMockMode,

  async loadAllState(): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.getState()
    }
    const [shelters, requests, inventory, weather, deliveries, activity] = await Promise.all([
      api.get('/shelters').then(r => r.data),
      api.get('/requests').then(r => r.data),
      api.get('/inventory').then(r => r.data),
      api.get('/weather').then(r => r.data),
      api.get('/deliveries').then(r => r.data),
      api.get('/activity').then(r => r.data),
    ])
    return {
      shelters,
      requests,
      donations: [],
      inventory,
      collectionCentres: [],
      weather,
      allocations: [],
      deliveries,
      activity,
      volunteers: [],
    }
  },

  async resetDemoData(actor?: User | null): Promise<WarmGridState> {
    return mockApi.resetDemoData(actor)
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    if (isDemoMockMode()) {
      return mockApi.getDashboardSummary()
    }
    const res = await api.get<DashboardSummary>('/dashboard')
    return res.data
  },

  async createShelter(input: CreateShelterInput, actor: User): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.createShelter(input, actor)
    }
    await api.post('/shelters', input)
    return this.loadAllState()
  },

  async updateShelter(
    shelterId: string,
    patch: Partial<CreateShelterInput>,
    actor: User,
  ): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.updateShelter(shelterId, patch, actor)
    }
    await api.patch(`/shelters/${shelterId}`, patch)
    return this.loadAllState()
  },

  async createRequest(input: CreateRequestInput, actor: User): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.createRequest(input, actor)
    }
    await api.post('/requests', input)
    return this.loadAllState()
  },

  async updateRequest(
    requestId: string,
    patch: { requiredQuantity: number; currentlyAvailableQuantity: number; notes: string },
    actor: User,
  ): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.updateRequest(requestId, patch, actor)
    }
    await api.patch(`/requests/${requestId}`, patch)
    return this.loadAllState()
  },

  async addDonation(input: CreateDonationInput, actor: User): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.addDonation(input, actor)
    }
    await api.post('/inventory', input)
    return this.loadAllState()
  },

  async generateAllocationDraft(weather?: WeatherData[]): Promise<AllocationPlan> {
    if (isDemoMockMode()) {
      return mockApi.generateAllocationDraft(weather)
    }
    const res = await api.post<AllocationPlan>('/allocate')
    return res.data
  },

  async approveAllocationPlan(plan: AllocationPlan, actor: User, weather?: WeatherData[]): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.approveAllocationPlan(plan, actor, weather)
    }
    await api.post('/allocations/approve', plan)
    return this.loadAllState()
  },

  async cancelApprovedAllocation(planId: string, actor: User): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.cancelApprovedAllocation(planId, actor)
    }
    await api.patch(`/allocations/${planId}`, { status: 'Cancelled' })
    return this.loadAllState()
  },

  async claimDeliveryTask(
    taskId: string,
    volunteer: User,
    expectedVersion?: number,
  ): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.claimDeliveryTask(taskId, volunteer, expectedVersion)
    }
    await api.post('/deliveries/claim', { taskId, expectedVersion })
    return this.loadAllState()
  },

  async updateDeliveryStatus(
    taskId: string,
    nextStatus: DeliveryStatus,
    volunteer: User,
    expectedVersion?: number,
  ): Promise<WarmGridState> {
    if (isDemoMockMode()) {
      return mockApi.updateDeliveryStatus(taskId, nextStatus, volunteer, expectedVersion)
    }
    await api.patch(`/deliveries/${taskId}`, { status: nextStatus, expectedVersion })
    return this.loadAllState()
  },
}


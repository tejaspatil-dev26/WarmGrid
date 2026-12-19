import { weatherSnapshot } from './shelterWeather.ts'
import { createInitialMockState } from '../data/mockData.ts'
import type {
  ActivityLog,
  AllocationPlan,
  CollectionCentre,
  DashboardSummary,
  DeliveryStatus,
  DeliveryTask,
  Donation,
  InventoryItem,
  PriorityScore,
  RequestStatus,
  Shelter,
  SupplyCategory,
  SupplyRequest,
  User,
  WarmGridState,
  WeatherData,
} from '../types'
import {
  createDraftAllocationPlan,
  validateAllocationPlanForApproval,
} from '../utils/allocationEngine.ts'
import {
  getRequestOutstandingShortage,
  getRequestUnallocatedDemand,
  rankSheltersByPriority,
} from '../utils/priorityCalculator.ts'

const STORAGE_KEY = 'warmgrid_demo_state_v1'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function getDefaultStorage(): StorageLike {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage
  }
  const memory = new Map<string, string>()
  return {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value)
    },
    removeItem: key => {
      memory.delete(key)
    },
  }
}

export interface CreateShelterInput {
  name: string
  managerName: string
  contactNumber: string
  address: string
  city: string
  state: string
  latitude: number
  longitude: number
  totalOccupants: number
  vulnerableOccupants: number
  capacity: number
}

export interface CreateRequestInput {
  shelterId: string
  category: SupplyCategory
  requiredQuantity: number
  currentlyAvailableQuantity: number
  notes: string
}

export interface CreateDonationInput {
  category: SupplyCategory
  quantity: number
  donor: string
  collectionCentreId: string
}

const VALID_DELIVERY_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus | null> = {
  Available: 'Claimed',
  Claimed: 'Picked up',
  'Picked up': 'In transit',
  'In transit': 'Delivered',
  Delivered: null,
}

function deriveRequestStatus(req: SupplyRequest): RequestStatus {
  const outstanding = getRequestOutstandingShortage(req)
  if (outstanding <= 0) return 'Fulfilled'
  const unallocated = getRequestUnallocatedDemand(req)
  if (unallocated <= 0) return 'Allocated'
  if (req.allocatedQuantity > 0 || req.deliveredQuantity > 0) return 'Partially Allocated'
  return 'Pending'
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export class MockWarmGridApi {
  private storage: StorageLike

  constructor(storage: StorageLike = getDefaultStorage()) {
    this.storage = storage
  }

  private loadState(): WarmGridState {
    const raw = this.storage.getItem(STORAGE_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as WarmGridState
        if (parsed && Array.isArray(parsed.shelters) && Array.isArray(parsed.inventory)) {
          return parsed
        }
      } catch {
        // Fall through to re-seed if corrupted
      }
    }
    const initial = createInitialMockState()
    this.saveState(initial)
    return initial
  }

  private saveState(state: WarmGridState): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(state))
  }

  private appendActivity(
    state: WarmGridState,
    entry: Omit<ActivityLog, 'id' | 'timestamp'>,
  ): ActivityLog[] {
    const next: ActivityLog = {
      ...entry,
      id: makeId('act'),
      timestamp: new Date().toISOString(),
    }
    return [next, ...state.activity].slice(0, 60)
  }

  async getState(): Promise<WarmGridState> {
    return this.loadState()
  }

  async resetDemoData(actor?: User | null): Promise<WarmGridState> {
    const fresh = createInitialMockState()
    if (actor) {
      fresh.activity = this.appendActivity(fresh, {
        type: 'demo_reset',
        message: 'Demonstration data was reset to initial defaults.',
        actorName: actor.name,
        actorRole: actor.role,
      })
    }
    this.saveState(fresh)
    return fresh
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const state = this.loadState()
    const blankets = state.inventory.find(i => i.category === 'Blankets')
    const pendingRequests = state.requests.filter(
      r => getRequestOutstandingShortage(r) > 0,
    ).length
    return {
      availableBlankets: blankets?.availableQuantity ?? 0,
      registeredShelters: state.shelters.length,
      pendingRequests,
      activeVolunteers: state.volunteers.length,
    }
  }

  async getShelters(): Promise<Shelter[]> {
    return this.loadState().shelters
  }

  async createShelter(input: CreateShelterInput, actor: User): Promise<WarmGridState> {
    const name = input.name.trim()
    const managerName = input.managerName.trim()
    const contactNumber = input.contactNumber.trim()
    const address = input.address.trim()
    const city = input.city.trim()
    const stateName = input.state.trim()

    if (!name || !managerName || !contactNumber || !address || !city || !stateName) {
      throw new Error('All shelter contact and address fields are required.')
    }
    if (
      !Number.isFinite(input.latitude) ||
      input.latitude < -90 ||
      input.latitude > 90 ||
      !Number.isFinite(input.longitude) ||
      input.longitude < -180 ||
      input.longitude > 180
    ) {
      throw new Error('Latitude must be between -90 and 90, and longitude between -180 and 180.')
    }
    if (
      !Number.isInteger(input.totalOccupants) ||
      input.totalOccupants < 0 ||
      !Number.isInteger(input.vulnerableOccupants) ||
      input.vulnerableOccupants < 0 ||
      !Number.isInteger(input.capacity) ||
      input.capacity < 1
    ) {
      throw new Error('Occupant counts must be non-negative integers and capacity must be at least 1.')
    }
    if (input.vulnerableOccupants > input.totalOccupants) {
      throw new Error('Vulnerable occupants cannot exceed total occupants.')
    }

    const state = this.loadState()
    const duplicate = state.shelters.some(
      s =>
        s.name.toLowerCase() === name.toLowerCase() &&
        s.city.toLowerCase() === city.toLowerCase(),
    )
    if (duplicate) {
      throw new Error(`A shelter named "${name}" in ${city} already exists.`)
    }

    const nowIso = new Date().toISOString()
    const newShelter: Shelter = {
      id: makeId('shelter'),
      name,
      managerName,
      contactNumber,
      address,
      city,
      state: stateName,
      latitude: input.latitude,
      longitude: input.longitude,
      totalOccupants: input.totalOccupants,
      vulnerableOccupants: input.vulnerableOccupants,
      capacity: input.capacity,
      createdAt: nowIso,
      updatedAt: nowIso,
    }

    const nextState: WarmGridState = {
      ...state,
      shelters: [newShelter, ...state.shelters],
      activity: this.appendActivity(state, {
        type: 'shelter_added',
        message: `Registered shelter "${newShelter.name}" in ${newShelter.city}, ${newShelter.state}.`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async updateShelter(
    shelterId: string,
    patch: Partial<CreateShelterInput>,
    actor: User,
  ): Promise<WarmGridState> {
    const state = this.loadState()
    const existing = state.shelters.find(s => s.id === shelterId)
    if (!existing) throw new Error('Shelter not found.')

    const merged: Shelter = {
      ...existing,
      ...patch,
      name: (patch.name ?? existing.name).trim(),
      managerName: (patch.managerName ?? existing.managerName).trim(),
      contactNumber: (patch.contactNumber ?? existing.contactNumber).trim(),
      address: (patch.address ?? existing.address).trim(),
      city: (patch.city ?? existing.city).trim(),
      state: (patch.state ?? existing.state).trim(),
      updatedAt: new Date().toISOString(),
    }

    if (
      !merged.name ||
      !merged.managerName ||
      !merged.contactNumber ||
      !merged.address ||
      !merged.city ||
      !merged.state
    ) {
      throw new Error('All shelter contact and address fields are required.')
    }
    if (
      !Number.isFinite(merged.latitude) ||
      merged.latitude < -90 ||
      merged.latitude > 90 ||
      !Number.isFinite(merged.longitude) ||
      merged.longitude < -180 ||
      merged.longitude > 180
    ) {
      throw new Error('Coordinates must be valid latitude (-90..90) and longitude (-180..180).')
    }
    if (merged.totalOccupants < 0 || merged.vulnerableOccupants < 0 || merged.capacity < 1) {
      throw new Error('Occupant counts cannot be negative and capacity must be at least 1.')
    }
    if (merged.vulnerableOccupants > merged.totalOccupants) {
      throw new Error('Vulnerable occupants cannot exceed total occupants.')
    }

    const nextState: WarmGridState = {
      ...state,
      shelters: state.shelters.map(s => (s.id === shelterId ? merged : s)),
      activity: this.appendActivity(state, {
        type: 'shelter_updated',
        message: `Updated shelter details for "${merged.name}".`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async getRequests(): Promise<SupplyRequest[]> {
    return this.loadState().requests
  }

  async createRequest(input: CreateRequestInput, actor: User): Promise<WarmGridState> {
    if (!Number.isInteger(input.requiredQuantity) || input.requiredQuantity <= 0) {
      throw new Error('Required quantity must be a positive whole number.')
    }
    if (
      !Number.isInteger(input.currentlyAvailableQuantity) ||
      input.currentlyAvailableQuantity < 0
    ) {
      throw new Error('Currently available quantity must be 0 or greater.')
    }

    const state = this.loadState()
    const shelter = state.shelters.find(s => s.id === input.shelterId)
    if (!shelter) throw new Error('Selected shelter was not found.')

    const initialShortage = Math.max(
      0,
      input.requiredQuantity - input.currentlyAvailableQuantity,
    )
    const nowIso = new Date().toISOString()

    const newRequest: SupplyRequest = {
      id: makeId('req'),
      shelterId: input.shelterId,
      category: input.category,
      requiredQuantity: input.requiredQuantity,
      currentlyAvailableQuantity: input.currentlyAvailableQuantity,
      initialShortage,
      allocatedQuantity: 0,
      deliveredQuantity: 0,
      notes: input.notes.trim(),
      status: initialShortage > 0 ? 'Pending' : 'Fulfilled',
      createdAt: nowIso,
      updatedAt: nowIso,
    }

    const nextState: WarmGridState = {
      ...state,
      requests: [newRequest, ...state.requests],
      activity: this.appendActivity(state, {
        type: 'request_created',
        message: `${shelter.name} requested ${initialShortage} ${input.category} (net shortage).`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async updateRequest(
    requestId: string,
    patch: { requiredQuantity: number; currentlyAvailableQuantity: number; notes: string },
    actor: User,
  ): Promise<WarmGridState> {
    if (!Number.isInteger(patch.requiredQuantity) || patch.requiredQuantity <= 0) {
      throw new Error('Required quantity must be a positive whole number.')
    }
    if (
      !Number.isInteger(patch.currentlyAvailableQuantity) ||
      patch.currentlyAvailableQuantity < 0
    ) {
      throw new Error('Currently available quantity must be 0 or greater.')
    }

    const state = this.loadState()
    const existing = state.requests.find(r => r.id === requestId)
    if (!existing) throw new Error('Supply request not found.')

    const newInitialShortage = Math.max(
      0,
      patch.requiredQuantity - patch.currentlyAvailableQuantity,
    )
    if (newInitialShortage < existing.allocatedQuantity + existing.deliveredQuantity) {
      throw new Error(
        `Net shortage (${newInitialShortage}) cannot be less than already allocated and delivered units (${existing.allocatedQuantity + existing.deliveredQuantity}).`,
      )
    }

    const updated: SupplyRequest = {
      ...existing,
      requiredQuantity: patch.requiredQuantity,
      currentlyAvailableQuantity: patch.currentlyAvailableQuantity,
      initialShortage: newInitialShortage,
      notes: patch.notes.trim(),
      updatedAt: new Date().toISOString(),
    }
    updated.status = deriveRequestStatus(updated)

    const shelter = state.shelters.find(s => s.id === existing.shelterId)
    const nextState: WarmGridState = {
      ...state,
      requests: state.requests.map(r => (r.id === requestId ? updated : r)),
      activity: this.appendActivity(state, {
        type: 'request_updated',
        message: `Updated ${existing.category} request for ${shelter?.name ?? 'shelter'} (net shortage: ${newInitialShortage}).`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async getInventory(): Promise<InventoryItem[]> {
    return this.loadState().inventory
  }

  async addDonation(input: CreateDonationInput, actor: User): Promise<WarmGridState> {
    const donor = input.donor.trim()
    if (!donor) {
      throw new Error('Donor or source name is required.')
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error('Donation quantity must be a positive whole number.')
    }

    const state = this.loadState()
    const centre = state.collectionCentres.find(c => c.id === input.collectionCentreId)
    if (!centre) {
      throw new Error('Selected collection centre not found.')
    }

    const nowIso = new Date().toISOString()
    const newDonation: Donation = {
      id: makeId('don'),
      category: input.category,
      quantity: input.quantity,
      donor,
      collectionCentreId: input.collectionCentreId,
      createdAt: nowIso,
    }

    const nextInventory = state.inventory.map(item =>
      item.category === input.category
        ? {
            ...item,
            availableQuantity: item.availableQuantity + input.quantity,
            updatedAt: nowIso,
          }
        : item,
    )

    const nextState: WarmGridState = {
      ...state,
      donations: [newDonation, ...state.donations],
      inventory: nextInventory,
      activity: this.appendActivity(state, {
        type: 'donation_added',
        message: `Added donation of ${input.quantity} ${input.category} from ${donor} at ${centre.name}.`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async getWeather(): Promise<WeatherData[]> {
    return this.loadState().weather
  }

  async getCollectionCentres(): Promise<CollectionCentre[]> {
    return this.loadState().collectionCentres
  }

  async generateAllocationDraft(weather?: WeatherData[]): Promise<AllocationPlan> {
    const state = this.loadState()
    const readings = weather ?? state.weather
    const scores = rankSheltersByPriority(state.shelters, state.requests, readings)
    const defaultCentreId = state.collectionCentres[0]?.id ?? 'centre-1'
    const draft = createDraftAllocationPlan(
      state.shelters,
      state.requests,
      state.inventory,
      scores,
      defaultCentreId,
    )
    return {...draft, weatherSnapshot:weatherSnapshot(state.shelters,readings)}
  }

  async approveAllocationPlan(plan: AllocationPlan, actor: User, weather?: WeatherData[]): Promise<WarmGridState> {
    if (actor.role !== 'NGO Admin') {
      throw new Error('Only an NGO Admin can approve an allocation plan.')
    }

    const state = this.loadState()
    if (state.allocations.some(existing => existing.id === plan.id)) {
      throw new Error('This allocation plan has already been submitted.')
    }

    if (plan.weatherSnapshot !== weatherSnapshot(state.shelters,weather ?? state.weather)) {
      throw new Error('Weather or shelter details changed. Recalculate before approval.')
    }
    const check = validateAllocationPlanForApproval(plan, state.inventory, state.requests)
    if (!check.valid) {
      throw new Error(check.error ?? 'Allocation plan validation failed.')
    }

    const nowIso = new Date().toISOString()
    const centre =
      state.collectionCentres.find(c => c.id === plan.collectionCentreId) ??
      state.collectionCentres[0]

    // Reserve inventory per category
    const reservedByCategory = new Map<SupplyCategory, number>()
    const allocatedByRequest = new Map<string, number>()

    for (const item of plan.items) {
      if (item.proposedQuantity <= 0) continue
      reservedByCategory.set(
        item.category,
        (reservedByCategory.get(item.category) ?? 0) + item.proposedQuantity,
      )
      allocatedByRequest.set(
        item.requestId,
        (allocatedByRequest.get(item.requestId) ?? 0) + item.proposedQuantity,
      )
    }

    const nextInventory = state.inventory.map(inv => {
      const reserve = reservedByCategory.get(inv.category) ?? 0
      if (reserve === 0) return inv
      if (inv.availableQuantity - reserve < 0) {
        throw new Error(`Insufficient available stock for ${inv.category}.`)
      }
      return {
        ...inv,
        availableQuantity: inv.availableQuantity - reserve,
        reservedQuantity: inv.reservedQuantity + reserve,
        updatedAt: nowIso,
      }
    })

    const nextRequests = state.requests.map(req => {
      const add = allocatedByRequest.get(req.id) ?? 0
      if (add === 0) return req
      const updated: SupplyRequest = {
        ...req,
        allocatedQuantity: req.allocatedQuantity + add,
        updatedAt: nowIso,
      }
      updated.status = deriveRequestStatus(updated)
      return updated
    })

    const newTasks: DeliveryTask[] = plan.items
      .filter(item => item.proposedQuantity > 0)
      .map(item => ({
        id: makeId('task'),
        allocationPlanId: plan.id,
        requestId: item.requestId,
        shelterId: item.shelterId,
        shelterName: item.shelterName,
        collectionCentreId: centre?.id ?? plan.collectionCentreId,
        collectionCentreName: centre?.name ?? 'Central Relief Depot',
        category: item.category,
        quantity: item.proposedQuantity,
        priorityLevel: item.priorityLevel,
        priorityScore: item.priorityScore,
        status: 'Available',
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      }))

    const approvedPlan: AllocationPlan = {
      ...plan,
      status: 'Approved',
      approvedAt: nowIso,
      approvedBy: actor.name,
    }

    const totalUnits = newTasks.reduce((sum, t) => sum + t.quantity, 0)
    const nextState: WarmGridState = {
      ...state,
      inventory: nextInventory,
      requests: nextRequests,
      allocations: [approvedPlan, ...state.allocations],
      deliveries: [...newTasks, ...state.deliveries],
      activity: this.appendActivity(state, {
        type: 'allocation_approved',
        message: `Approved allocation of ${totalUnits} units across ${newTasks.length} delivery task(s).`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async cancelApprovedAllocation(planId: string, actor: User): Promise<WarmGridState> {
    if (actor.role !== 'NGO Admin') {
      throw new Error('Only an NGO Admin can cancel an allocation plan.')
    }

    const state = this.loadState()
    const plan = state.allocations.find(p => p.id === planId)
    if (!plan) throw new Error('Allocation plan not found.')
    if (plan.status !== 'Approved') {
      throw new Error('Only approved allocation plans can be cancelled.')
    }

    const planTasks = state.deliveries.filter(t => t.allocationPlanId === planId)
    const anyClaimed = planTasks.some(t => t.status !== 'Available')
    if (anyClaimed) {
      throw new Error(
        'Cannot cancel allocation because one or more delivery tasks have already been claimed by volunteers.',
      )
    }

    const nowIso = new Date().toISOString()
    const releaseByCategory = new Map<SupplyCategory, number>()
    const releaseByRequest = new Map<string, number>()

    for (const task of planTasks) {
      releaseByCategory.set(
        task.category,
        (releaseByCategory.get(task.category) ?? 0) + task.quantity,
      )
      releaseByRequest.set(
        task.requestId,
        (releaseByRequest.get(task.requestId) ?? 0) + task.quantity,
      )
    }

    const nextInventory = state.inventory.map(inv => {
      const release = releaseByCategory.get(inv.category) ?? 0
      if (release === 0) return inv
      const safeRelease = Math.min(inv.reservedQuantity, release)
      return {
        ...inv,
        availableQuantity: inv.availableQuantity + safeRelease,
        reservedQuantity: Math.max(0, inv.reservedQuantity - safeRelease),
        updatedAt: nowIso,
      }
    })

    const nextRequests = state.requests.map(req => {
      const release = releaseByRequest.get(req.id) ?? 0
      if (release === 0) return req
      const updated: SupplyRequest = {
        ...req,
        allocatedQuantity: Math.max(0, req.allocatedQuantity - release),
        updatedAt: nowIso,
      }
      updated.status = deriveRequestStatus(updated)
      return updated
    })

    const nextState: WarmGridState = {
      ...state,
      inventory: nextInventory,
      requests: nextRequests,
      allocations: state.allocations.map(p =>
        p.id === planId ? { ...p, status: 'Cancelled' } : p,
      ),
      deliveries: state.deliveries.filter(t => t.allocationPlanId !== planId),
      activity: this.appendActivity(state, {
        type: 'allocation_cancelled',
        message: `Cancelled allocation ${planId} and released reserved stock back to available inventory.`,
        actorName: actor.name,
        actorRole: actor.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async claimDeliveryTask(
    taskId: string,
    volunteer: User,
    expectedVersion?: number,
  ): Promise<WarmGridState> {
    if (volunteer.role !== 'Volunteer') {
      throw new Error('Only volunteers can claim delivery tasks.')
    }

    const state = this.loadState()
    const task = state.deliveries.find(t => t.id === taskId)
    if (!task) throw new Error('Delivery task not found.')

    if (expectedVersion !== undefined && task.version !== expectedVersion) {
      throw new Error('Task state changed (version conflict). Please refresh and try again.')
    }
    if (task.status !== 'Available' || task.assignedVolunteerId) {
      throw new Error(
        `Already claimed by ${task.assignedVolunteerName ?? 'another volunteer'}.`,
      )
    }

    const nowIso = new Date().toISOString()
    const updated: DeliveryTask = {
      ...task,
      status: 'Claimed',
      assignedVolunteerId: volunteer.id,
      assignedVolunteerName: volunteer.name,
      claimedAt: nowIso,
      updatedAt: nowIso,
      version: task.version + 1,
    }

    const nextState: WarmGridState = {
      ...state,
      deliveries: state.deliveries.map(t => (t.id === taskId ? updated : t)),
      activity: this.appendActivity(state, {
        type: 'delivery_claimed',
        message: `${volunteer.name} claimed delivery of ${task.quantity} ${task.category} for ${task.shelterName}.`,
        actorName: volunteer.name,
        actorRole: volunteer.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  async updateDeliveryStatus(
    taskId: string,
    nextStatus: DeliveryStatus,
    volunteer: User,
    expectedVersion?: number,
  ): Promise<WarmGridState> {
    const state = this.loadState()
    const task = state.deliveries.find(t => t.id === taskId)
    if (!task) throw new Error('Delivery task not found.')

    if (expectedVersion !== undefined && task.version !== expectedVersion) {
      throw new Error('Task state changed (version conflict). Please refresh and try again.')
    }

    if (task.assignedVolunteerId !== volunteer.id) {
      throw new Error('Only the assigned volunteer can update this active delivery.')
    }

    const allowedNext = VALID_DELIVERY_TRANSITIONS[task.status]
    if (allowedNext !== nextStatus) {
      throw new Error(`Invalid status transition from "${task.status}" to "${nextStatus}".`)
    }

    const nowIso = new Date().toISOString()
    const updatedTask: DeliveryTask = {
      ...task,
      status: nextStatus,
      updatedAt: nowIso,
      version: task.version + 1,
      pickedUpAt: nextStatus === 'Picked up' ? nowIso : task.pickedUpAt,
      inTransitAt: nextStatus === 'In transit' ? nowIso : task.inTransitAt,
      deliveredAt: nextStatus === 'Delivered' ? nowIso : task.deliveredAt,
    }

    let nextInventory = state.inventory
    let nextRequests = state.requests
    let activityType: ActivityLog['type'] = 'delivery_picked_up'
    let activityMsg = `${volunteer.name} marked ${task.quantity} ${task.category} for ${task.shelterName} as ${nextStatus}.`

    if (nextStatus === 'Picked up') {
      activityType = 'delivery_picked_up'
    } else if (nextStatus === 'In transit') {
      activityType = 'delivery_in_transit'
    } else if (nextStatus === 'Delivered') {
      activityType = 'delivery_completed'
      activityMsg = `${volunteer.name} delivered ${task.quantity} ${task.category} to ${task.shelterName}.`

      nextInventory = state.inventory.map(inv => {
        if (inv.category !== task.category) return inv
        const moved = Math.min(inv.reservedQuantity, task.quantity)
        return {
          ...inv,
          reservedQuantity: Math.max(0, inv.reservedQuantity - moved),
          deliveredQuantity: inv.deliveredQuantity + moved,
          updatedAt: nowIso,
        }
      })

      nextRequests = state.requests.map(req => {
        if (req.id !== task.requestId) return req
        const updatedReq: SupplyRequest = {
          ...req,
          allocatedQuantity: Math.max(0, req.allocatedQuantity - task.quantity),
          deliveredQuantity: req.deliveredQuantity + task.quantity,
          updatedAt: nowIso,
        }
        updatedReq.status = deriveRequestStatus(updatedReq)
        return updatedReq
      })
    }

    const nextState: WarmGridState = {
      ...state,
      inventory: nextInventory,
      requests: nextRequests,
      deliveries: state.deliveries.map(t => (t.id === taskId ? updatedTask : t)),
      activity: this.appendActivity(state, {
        type: activityType,
        message: activityMsg,
        actorName: volunteer.name,
        actorRole: volunteer.role,
      }),
    }
    this.saveState(nextState)
    return nextState
  }

  getPriorityScores(): PriorityScore[] {
    const state = this.loadState()
    return rankSheltersByPriority(state.shelters, state.requests, state.weather)
  }
}

export const mockApi = new MockWarmGridApi()


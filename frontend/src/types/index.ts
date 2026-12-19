export type UserRole = 'NGO Admin' | 'Shelter Manager' | 'Volunteer'

export type SupplyCategory = 'Blankets' | 'Winter jackets' | 'Warm clothing'

export type RequestStatus = 'Pending' | 'Partially Allocated' | 'Allocated' | 'Fulfilled'

export type PriorityLevel = 'High' | 'Moderate' | 'Low'

export type DeliveryStatus = 'Available' | 'Claimed' | 'Picked up' | 'In transit' | 'Delivered'

export type AllocationStatus = 'Draft' | 'Approved' | 'Cancelled'

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  organization: string
  shelterId?: string
}

export interface Shelter {
  id: string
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
  createdAt: string
  updatedAt: string
}

export interface SupplyRequest {
  id: string
  shelterId: string
  category: SupplyCategory
  requiredQuantity: number
  currentlyAvailableQuantity: number
  initialShortage: number
  allocatedQuantity: number
  deliveredQuantity: number
  notes: string
  status: RequestStatus
  createdAt: string
  updatedAt: string
}

export interface Donation {
  id: string
  category: SupplyCategory
  quantity: number
  donor: string
  collectionCentreId: string
  createdAt: string
}

export interface InventoryItem {
  category: SupplyCategory
  availableQuantity: number
  reservedQuantity: number
  deliveredQuantity: number
  updatedAt: string
}

export interface CollectionCentre {
  id: string
  name: string
  address: string
  city: string
  state: string
  latitude: number
  longitude: number
  contactNumber: string
}

export interface WeatherData {
  shelterId: string
  temperatureCelsius: number
  overnightFeelsLikeCelsius: number
  condition: string
  feelsLikeCelsius?: number
  source?: 'open-meteo' | 'demo' | 'backend'
  overnightWindow?: string
  windKph: number | null
  updatedAt: string
}

export interface PriorityScore {
  shelterId: string
  shelterName: string
  wpiScore: number
  level: PriorityLevel
  coldExposureScore: number
  supplyShortageScore: number
  vulnerabilityScore: number
  waitingTimeScore: number
  hasWeatherData: boolean
  explanation: string
  calculatedAt: string
}

export interface AllocationItem {
  id: string
  requestId: string
  shelterId: string
  shelterName: string
  category: SupplyCategory
  priorityScore: number
  priorityLevel: PriorityLevel
  requiredQuantity: number
  outstandingDemand: number
  proposedQuantity: number
  remainingShortage: number
}

export interface AllocationPlan {
  id: string
  status: AllocationStatus
  items: AllocationItem[]
  collectionCentreId: string
  inventorySnapshotHash: string
  requestsSnapshotHash: string
  weatherSnapshot?: string
  createdAt: string
  approvedAt?: string
  approvedBy?: string
  notes: string
}

export interface DeliveryTask {
  id: string
  allocationPlanId: string
  requestId: string
  shelterId: string
  shelterName: string
  collectionCentreId: string
  collectionCentreName: string
  category: SupplyCategory
  quantity: number
  priorityLevel: PriorityLevel
  priorityScore: number
  assignedVolunteerId?: string
  assignedVolunteerName?: string
  status: DeliveryStatus
  version: number
  createdAt: string
  updatedAt: string
  claimedAt?: string
  pickedUpAt?: string
  inTransitAt?: string
  deliveredAt?: string
}

export interface ActivityLog {
  id: string
  type:
    | 'shelter_added'
    | 'shelter_updated'
    | 'request_created'
    | 'request_updated'
    | 'donation_added'
    | 'allocation_approved'
    | 'allocation_cancelled'
    | 'delivery_claimed'
    | 'delivery_picked_up'
    | 'delivery_in_transit'
    | 'delivery_completed'
    | 'demo_reset'
  message: string
  actorName: string
  actorRole: UserRole | 'System'
  timestamp: string
}

export interface DashboardSummary {
  availableBlankets: number
  registeredShelters: number
  pendingRequests: number
  activeVolunteers: number
}

export interface WarmGridState {
  shelters: Shelter[]
  requests: SupplyRequest[]
  donations: Donation[]
  inventory: InventoryItem[]
  collectionCentres: CollectionCentre[]
  weather: WeatherData[]
  allocations: AllocationPlan[]
  deliveries: DeliveryTask[]
  activity: ActivityLog[]
  volunteers: User[]
}


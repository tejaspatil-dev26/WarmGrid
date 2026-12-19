import axios from 'axios'

/**
 * Axios client preserved for future AWS API Gateway / Lambda backend integration.
 * Set VITE_API_BASE_URL and VITE_USE_MOCK_DATA=false when connecting to live endpoints.
 */
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || undefined,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.response.use(
  response => response,
  error => Promise.reject(error),
)

/**
 * Proposed AWS backend endpoint contract (Phase 11).
 * Components remain decoupled from these paths via warmGridService.ts.
 */
export const API_ENDPOINTS = {
  dashboard: 'GET /dashboard',
  sheltersList: 'GET /shelters',
  sheltersCreate: 'POST /shelters',
  sheltersUpdate: 'PATCH /shelters/{id}',
  requestsList: 'GET /requests',
  requestsCreate: 'POST /requests',
  requestsUpdate: 'PATCH /requests/{id}',
  inventoryList: 'GET /inventory',
  inventoryDonate: 'POST /inventory',
  weatherList: 'GET /weather',
  allocateGenerate: 'POST /allocate',
  allocationsApprove: 'POST /allocations/approve',
  deliveriesList: 'GET /deliveries',
  deliveriesClaim: 'POST /deliveries/claim',
  deliveriesUpdate: 'PATCH /deliveries/{id}',
  activityList: 'GET /activity',
} as const

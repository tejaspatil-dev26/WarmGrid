import type {
  AllocationItem,
  AllocationPlan,
  InventoryItem,
  PriorityScore,
  Shelter,
  SupplyCategory,
  SupplyRequest,
} from '../types'
import { getRequestUnallocatedDemand } from './priorityCalculator.ts'

export const ALLOCATION_RULES_SUMMARY =
  'When available stock covers total eligible demand, every request is fulfilled in full. When stock is insufficient, 50% of available stock is distributed proportionally as a baseline across all active requests, and the remaining stock is allocated in descending Winter Priority Index (WPI) order. All quantities are non-negative integers capped by available stock and unallocated demand.'

export function computeInventoryHash(inventory: InventoryItem[]): string {
  return [...inventory]
    .sort((a, b) => a.category.localeCompare(b.category))
    .map(item => `${item.category}:${item.availableQuantity}:${item.reservedQuantity}:${item.deliveredQuantity}`)
    .join('|')
}

export function computeRequestsHash(requests: SupplyRequest[]): string {
  return [...requests]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(
      r =>
        `${r.id}:${r.shelterId}:${r.category}:${r.initialShortage}:${r.allocatedQuantity}:${r.deliveredQuantity}:${r.status}`,
    )
    .join('|')
}

export function generateAllocationItems(
  shelters: Shelter[],
  requests: SupplyRequest[],
  inventory: InventoryItem[],
  priorityScores: PriorityScore[],
): AllocationItem[] {
  const shelterMap = new Map(shelters.map(s => [s.id, s]))
  const priorityMap = new Map(priorityScores.map(p => [p.shelterId, p]))
  const inventoryMap = new Map(inventory.map(i => [i.category, Math.max(0, Math.floor(i.availableQuantity))]))

  const categories: SupplyCategory[] = ['Blankets', 'Winter jackets', 'Warm clothing']
  const result: AllocationItem[] = []

  for (const category of categories) {
    const available = inventoryMap.get(category) ?? 0
    const eligible = requests
      .filter(r => r.category === category && getRequestUnallocatedDemand(r) > 0)
      .map(r => {
        const priority = priorityMap.get(r.shelterId)
        const shelter = shelterMap.get(r.shelterId)
        return {
          request: r,
          shelterName: shelter?.name ?? 'Unknown shelter',
          priorityScore: priority?.wpiScore ?? 0,
          priorityLevel: priority?.level ?? 'Low',
          demand: getRequestUnallocatedDemand(r),
        }
      })
      .sort(
        (a, b) =>
          b.priorityScore - a.priorityScore ||
          a.request.createdAt.localeCompare(b.request.createdAt) ||
          a.request.id.localeCompare(b.request.id),
      )

    if (eligible.length === 0) continue

    const totalDemand = eligible.reduce((sum, entry) => sum + entry.demand, 0)
    const allocatedByReq = new Map<string, number>()

    if (available <= 0) {
      for (const entry of eligible) allocatedByReq.set(entry.request.id, 0)
    } else if (available >= totalDemand) {
      for (const entry of eligible) allocatedByReq.set(entry.request.id, entry.demand)
    } else {
      let remaining = available
      const baselinePool = Math.floor(available * 0.5)

      // Step 1: Baseline proportional distribution
      for (const entry of eligible) {
        const share = Math.min(
          entry.demand,
          remaining,
          Math.floor((entry.demand / totalDemand) * baselinePool),
        )
        allocatedByReq.set(entry.request.id, share)
        remaining -= share
      }

      // Step 2: Priority-weighted distribution of remaining stock
      for (const entry of eligible) {
        if (remaining <= 0) break
        const current = allocatedByReq.get(entry.request.id) ?? 0
        const need = entry.demand - current
        if (need <= 0) continue
        const add = Math.min(need, remaining)
        allocatedByReq.set(entry.request.id, current + add)
        remaining -= add
      }
    }

    for (const entry of eligible) {
      const proposedQuantity = allocatedByReq.get(entry.request.id) ?? 0
      result.push({
        id: `alloc-item-${entry.request.id}`,
        requestId: entry.request.id,
        shelterId: entry.request.shelterId,
        shelterName: entry.shelterName,
        category,
        priorityScore: entry.priorityScore,
        priorityLevel: entry.priorityLevel,
        requiredQuantity: entry.request.requiredQuantity,
        outstandingDemand: entry.demand,
        proposedQuantity,
        remainingShortage: Math.max(0, entry.demand - proposedQuantity),
      })
    }
  }

  return result.sort(
    (a, b) => b.priorityScore - a.priorityScore || a.shelterName.localeCompare(b.shelterName),
  )
}

export function createDraftAllocationPlan(
  shelters: Shelter[],
  requests: SupplyRequest[],
  inventory: InventoryItem[],
  priorityScores: PriorityScore[],
  collectionCentreId: string,
  nowIso: string = new Date().toISOString(),
): AllocationPlan {
  const items = generateAllocationItems(shelters, requests, inventory, priorityScores)
  return {
    id: `plan-${Date.now()}`,
    status: 'Draft',
    items,
    collectionCentreId,
    inventorySnapshotHash: computeInventoryHash(inventory),
    requestsSnapshotHash: computeRequestsHash(requests),
    createdAt: nowIso,
    notes: 'Draft generated using baseline + WPI priority allocation rules. Pending NGO Admin review.',
  }
}

export function validateAllocationPlanForApproval(
  plan: AllocationPlan,
  currentInventory: InventoryItem[],
  currentRequests: SupplyRequest[],
): { valid: boolean; error?: string; stale?: boolean } {
  if (plan.status !== 'Draft') {
    return { valid: false, error: `Allocation plan is already ${plan.status.toLowerCase()}.` }
  }

  const currentInvHash = computeInventoryHash(currentInventory)
  const currentReqHash = computeRequestsHash(currentRequests)
  if (currentInvHash !== plan.inventorySnapshotHash || currentReqHash !== plan.requestsSnapshotHash) {
    return {
      valid: false,
      stale: true,
      error: 'Inventory or supply requests changed since this proposal was generated. Recalculate before approving.',
    }
  }

  const totalProposed = plan.items.reduce((sum, item) => sum + item.proposedQuantity, 0)
  if (totalProposed <= 0) {
    return { valid: false, error: 'Cannot approve an allocation with 0 total proposed units.' }
  }

  const invMap = new Map(currentInventory.map(i => [i.category, i.availableQuantity]))
  const reqMap = new Map(currentRequests.map(r => [r.id, r]))
  const sumByCategory = new Map<SupplyCategory, number>()

  for (const item of plan.items) {
    if (!Number.isInteger(item.proposedQuantity) || item.proposedQuantity < 0) {
      return { valid: false, error: `Invalid proposed quantity for ${item.shelterName}.` }
    }
    const req = reqMap.get(item.requestId)
    if (!req) {
      return { valid: false, error: `Supply request for ${item.shelterName} no longer exists.`, stale: true }
    }
    const eligibleDemand = getRequestUnallocatedDemand(req)
    if (item.proposedQuantity > eligibleDemand) {
      return {
        valid: false,
        error: `Proposed quantity (${item.proposedQuantity}) exceeds remaining demand (${eligibleDemand}) for ${item.shelterName}.`,
      }
    }
    sumByCategory.set(item.category, (sumByCategory.get(item.category) ?? 0) + item.proposedQuantity)
  }

  for (const [category, needed] of sumByCategory.entries()) {
    const available = invMap.get(category) ?? 0
    if (needed > available) {
      return {
        valid: false,
        error: `Total proposed ${category} (${needed}) exceeds available stock (${available}).`,
      }
    }
  }

  return { valid: true }
}


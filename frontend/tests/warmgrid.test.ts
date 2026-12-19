import assert from 'node:assert/strict'
import test from 'node:test'
import { createInitialMockState, DEMO_USERS } from '../src/data/mockData.ts'
import { MockWarmGridApi } from '../src/services/mockApi.ts'
import {
  createDraftAllocationPlan,
  validateAllocationPlanForApproval,
} from '../src/utils/allocationEngine.ts'
import {
  calculateShelterWpi,
  getRequestOutstandingShortage,
  rankSheltersByPriority,
} from '../src/utils/priorityCalculator.ts'

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

test('WPI handles zero denominators and missing weather without treating missing weather as zero risk', () => {
  const now = Date.now()
  const state = createInitialMockState(now)
  const shelter = {
    ...state.shelters[0],
    totalOccupants: 0,
    vulnerableOccupants: 0,
  }
  const score = calculateShelterWpi(shelter, [], undefined, now)
  assert.equal(score.hasWeatherData, false)
  assert.equal(score.coldExposureScore, 50)
  assert.equal(score.supplyShortageScore, 0)
  assert.equal(score.vulnerabilityScore, 0)
  assert.equal(score.waitingTimeScore, 0)
  assert.equal(score.wpiScore, 20)
  assert.equal(score.level, 'Low')
})

test('Allocation engine distributes insufficient stock deterministically without exceeding stock or demand', () => {
  const state = createInitialMockState()
  const scores = rankSheltersByPriority(state.shelters, state.requests, state.weather)
  const planA = createDraftAllocationPlan(
    state.shelters,
    state.requests,
    state.inventory,
    scores,
    'centre-1',
  )
  const planB = createDraftAllocationPlan(
    state.shelters,
    state.requests,
    state.inventory,
    scores,
    'centre-1',
  )

  assert.deepEqual(
    planA.items.map(i => i.proposedQuantity),
    planB.items.map(i => i.proposedQuantity),
  )

  const totalProposed = planA.items.reduce((sum, i) => sum + i.proposedQuantity, 0)
  assert.equal(totalProposed, 200)
  for (const item of planA.items) {
    assert.ok(item.proposedQuantity >= 0)
    assert.ok(Number.isInteger(item.proposedQuantity))
    assert.ok(item.proposedQuantity <= item.outstandingDemand)
  }
})

test('Allocation engine handles zero available stock', () => {
  const state = createInitialMockState()
  const zeroInventory = state.inventory.map(i => ({ ...i, availableQuantity: 0 }))
  const scores = rankSheltersByPriority(state.shelters, state.requests, state.weather)
  const plan = createDraftAllocationPlan(
    state.shelters,
    state.requests,
    zeroInventory,
    scores,
    'centre-1',
  )
  const totalProposed = plan.items.reduce((sum, i) => sum + i.proposedQuantity, 0)
  assert.equal(totalProposed, 0)
  const validation = validateAllocationPlanForApproval(plan, zeroInventory, state.requests)
  assert.equal(validation.valid, false)
})

test('End-to-end mock API enforces inventory accounting, duplicate prevention, and delivery lifecycle', async () => {
  const api = new MockWarmGridApi(createMemoryStorage())
  const admin = DEMO_USERS.find(u => u.role === 'NGO Admin')!
  const volunteer = DEMO_USERS.find(u => u.role === 'Volunteer')!
  const otherVolunteer = DEMO_USERS.filter(u => u.role === 'Volunteer')[1]!

  const initial = await api.getState()
  assert.equal(initial.shelters.length, 3)
  assert.equal(initial.collectionCentres.length, 1)
  assert.equal(initial.volunteers.length, 3)
  assert.equal(
    initial.requests.reduce((s, r) => s + r.requiredQuantity, 0),
    300,
  )
  assert.equal(
    initial.inventory.find(i => i.category === 'Blankets')?.availableQuantity,
    200,
  )

  // Reject invalid shelter (vulnerable > total)
  await assert.rejects(() =>
    api.createShelter(
      {
        name: 'Invalid Shelter',
        managerName: 'Test',
        contactNumber: '+91-98000-00000',
        address: '1 Road',
        city: 'Delhi',
        state: 'Delhi',
        latitude: 28.6,
        longitude: 77.2,
        totalOccupants: 10,
        vulnerableOccupants: 15,
        capacity: 20,
      },
      admin,
    ),
  )

  // Add donation (+50 blankets -> 250 available)
  const afterDonation = await api.addDonation(
    {
      category: 'Blankets',
      quantity: 50,
      donor: 'Test Donor',
      collectionCentreId: 'centre-1',
    },
    admin,
  )
  assert.equal(
    afterDonation.inventory.find(i => i.category === 'Blankets')?.availableQuantity,
    250,
  )

  // Generate & approve allocation
  const draft = await api.generateAllocationDraft()
  const afterApprove = await api.approveAllocationPlan(draft, admin)
  const invAfterApprove = afterApprove.inventory.find(i => i.category === 'Blankets')!
  assert.equal(invAfterApprove.availableQuantity, 0)
  assert.equal(invAfterApprove.reservedQuantity, 250)
  assert.equal(invAfterApprove.deliveredQuantity, 0)
  assert.ok(afterApprove.deliveries.length > 0)

  // Prevent duplicate approval
  await assert.rejects(() => api.approveAllocationPlan(draft, admin))

  // Claim delivery task & prevent duplicate claim
  const task = afterApprove.deliveries[0]
  const afterClaim = await api.claimDeliveryTask(task.id, volunteer, task.version)
  await assert.rejects(() => api.claimDeliveryTask(task.id, otherVolunteer))

  // Inventory must NOT be deducted again on claim
  assert.equal(
    afterClaim.inventory.find(i => i.category === 'Blankets')?.reservedQuantity,
    250,
  )

  // Invalid transition (Claimed -> Delivered directly) must fail
  await assert.rejects(() =>
    api.updateDeliveryStatus(task.id, 'Delivered', volunteer),
  )

  // Valid lifecycle: Claimed -> Picked up -> In transit -> Delivered
  await api.updateDeliveryStatus(task.id, 'Picked up', volunteer)
  await api.updateDeliveryStatus(task.id, 'In transit', volunteer)
  const afterDelivered = await api.updateDeliveryStatus(task.id, 'Delivered', volunteer)

  const invFinal = afterDelivered.inventory.find(i => i.category === 'Blankets')!
  assert.equal(invFinal.reservedQuantity, 250 - task.quantity)
  assert.equal(invFinal.deliveredQuantity, task.quantity)

  const updatedReq = afterDelivered.requests.find(r => r.id === task.requestId)!
  assert.equal(
    getRequestOutstandingShortage(updatedReq),
    updatedReq.initialShortage - task.quantity,
  )

  // Reset restores initial state
  const afterReset = await api.resetDemoData(admin)
  assert.equal(afterReset.deliveries.length, 0)
  assert.equal(
    afterReset.inventory.find(i => i.category === 'Blankets')?.availableQuantity,
    200,
  )
})


test('the exact forecast used by the dashboard also drives allocation and stale-plan checks', async () => {
  const api = new MockWarmGridApi(createMemoryStorage())
  const original = await api.getState()
  const admin = DEMO_USERS.find(u => u.role === 'NGO Admin')!
  // Make the third shelter the coldest to distinguish the override from the seed.
  const live = original.weather.map((w,i) => ({
    ...w, source:'open-meteo' as const, overnightFeelsLikeCelsius: i === 2 ? -4 : 22,
  }))
  const scores = rankSheltersByPriority(original.shelters, original.requests, live)
  const proposal = await api.generateAllocationDraft(live)
  assert.equal(scores[0].shelterId,original.shelters[2].id)
  assert.equal(proposal.items[0].shelterId,original.shelters[2].id)
  assert.equal(proposal.items[0].priorityScore,scores[0].wpiScore)
  const revised = live.map(w => ({...w,overnightFeelsLikeCelsius:5}))
  await assert.rejects(api.approveAllocationPlan(proposal,admin,revised),/Recalculate/)
  assert.deepEqual((await api.getState()).inventory,original.inventory)
  const next = await api.approveAllocationPlan(proposal,admin,live)
  assert.equal(next.inventory[0].reservedQuantity,200)
  assert.deepEqual(next.weather,original.weather)
})

test('failed forecasts do not silently reuse demo temperatures',async () => {
  const api = new MockWarmGridApi(createMemoryStorage())
  const original = await api.getState()
  const plan = await api.generateAllocationDraft([])
  const fallback = rankSheltersByPriority(original.shelters,original.requests,[])
  for (const score of fallback) {
    assert.equal(score.coldExposureScore,50)
    assert.equal(score.hasWeatherData,false)
    assert.equal(plan.items.find(item => item.shelterId===score.shelterId)?.priorityScore,score.wpiScore)
  }
  await assert.rejects(api.approveAllocationPlan(plan,DEMO_USERS[0],original.weather), /Recalculate/)
})

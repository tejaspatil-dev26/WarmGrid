import { useShelterWeather } from './useShelterWeather'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { DEMO_USERS } from '../data/mockData'
import type {
  AllocationPlan,
  DashboardSummary,
  DeliveryStatus,
  User,
  WarmGridState,
} from '../types'
import type {
  CreateDonationInput,
  CreateRequestInput,
  CreateShelterInput,
} from '../services/mockApi'
import { isDemoMockMode, warmGridService } from '../services/warmGridService'
import {
  getRequestOutstandingShortage,
  rankSheltersByPriority,
} from '../utils/priorityCalculator'
import { WarmGridContext, type WarmGridContextValue } from './useWarmGrid'

const DEMO_USER_STORAGE_KEY = 'warmgrid_demo_user_id'

function restoreDemoUser(): User | null {
  try {
    const savedId = window.localStorage.getItem(DEMO_USER_STORAGE_KEY)
    if (!savedId) return null
    return DEMO_USERS.find(u => u.id === savedId) ?? null
  } catch {
    return null
  }
}

export function WarmGridProvider({ children }: { children: ReactNode }) {
  const [baseState, setState] = useState<WarmGridState | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [currentUser, setCurrentUser] = useState<User | null>(() => restoreDemoUser())

  const {state,forecast} = useShelterWeather(baseState, !!currentUser, isDemoMockMode())

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const next = await warmGridService.loadAllState()
      setState(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load WarmGrid data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    warmGridService
      .loadAllState()
      .then(next => {
        if (!active) return
        setState(next)
        setError(null)
      })
      .catch(err => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Unable to load WarmGrid data.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const loginAsDemoUser = useCallback((userId: string) => {
    const found = DEMO_USERS.find(u => u.id === userId)
    if (!found) return
    setCurrentUser(found)
    try {
      window.localStorage.setItem(DEMO_USER_STORAGE_KEY, found.id)
    } catch {
      // Ignore storage failures
    }
  }, [])

  const logout = useCallback(() => {
    setCurrentUser(null)
    try {
      window.localStorage.removeItem(DEMO_USER_STORAGE_KEY)
    } catch {
      // Ignore storage failures
    }
  }, [])

  const requireUser = useCallback((): User => {
    if (!currentUser) {
      throw new Error('Please sign in with a demo account first.')
    }
    return currentUser
  }, [currentUser])

  const resetDemoData = useCallback(async () => {
    const next = await warmGridService.resetDemoData(currentUser)
    setState(next)
    setError(null)
  }, [currentUser])

  const createShelter = useCallback(
    async (input: CreateShelterInput) => {
      const next = await warmGridService.createShelter(input, requireUser())
      setState(next)
    },
    [requireUser],
  )

  const updateShelter = useCallback(
    async (shelterId: string, patch: Partial<CreateShelterInput>) => {
      const next = await warmGridService.updateShelter(shelterId, patch, requireUser())
      setState(next)
    },
    [requireUser],
  )

  const createRequest = useCallback(
    async (input: CreateRequestInput) => {
      const next = await warmGridService.createRequest(input, requireUser())
      setState(next)
    },
    [requireUser],
  )

  const updateRequest = useCallback(
    async (
      requestId: string,
      patch: { requiredQuantity: number; currentlyAvailableQuantity: number; notes: string },
    ) => {
      const next = await warmGridService.updateRequest(requestId, patch, requireUser())
      setState(next)
    },
    [requireUser],
  )

  const addDonation = useCallback(
    async (input: CreateDonationInput) => {
      const next = await warmGridService.addDonation(input, requireUser())
      setState(next)
    },
    [requireUser],
  )

  const generateAllocationDraft = useCallback(async () => {
    if (!state || forecast.loading) throw new Error('Wait for the forecast check to finish.')
    return warmGridService.generateAllocationDraft(state.weather)
  }, [state,forecast.loading])

  const approveAllocationPlan = useCallback(
    async (plan: AllocationPlan) => {
      if (!state || forecast.loading) throw new Error('Wait for the forecast check to finish.')
      const next = await warmGridService.approveAllocationPlan(plan, requireUser(), state.weather)
      setState(next)
    },
    [requireUser,state,forecast.loading],
  )

  const cancelApprovedAllocation = useCallback(
    async (planId: string) => {
      const next = await warmGridService.cancelApprovedAllocation(planId, requireUser())
      setState(next)
    },
    [requireUser],
  )

  const claimDeliveryTask = useCallback(
    async (taskId: string, expectedVersion?: number) => {
      const next = await warmGridService.claimDeliveryTask(taskId, requireUser(), expectedVersion)
      setState(next)
    },
    [requireUser],
  )

  const updateDeliveryStatus = useCallback(
    async (taskId: string, nextStatus: DeliveryStatus, expectedVersion?: number) => {
      const next = await warmGridService.updateDeliveryStatus(
        taskId,
        nextStatus,
        requireUser(),
        expectedVersion,
      )
      setState(next)
    },
    [requireUser],
  )

  const priorityScores = useMemo(() => {
    if (!state) return []
    return rankSheltersByPriority(state.shelters, state.requests, state.weather)
  }, [state])

  const summary = useMemo<DashboardSummary>(() => {
    if (!state) {
      return {
        availableBlankets: 0,
        registeredShelters: 0,
        pendingRequests: 0,
        activeVolunteers: 0,
      }
    }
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
  }, [state])

  const value = useMemo<WarmGridContextValue>(
    () => ({
      state,
      forecast,
      loading,
      error,
      currentUser,
      demoUsers: DEMO_USERS,
      isMockMode: isDemoMockMode(),
      priorityScores,
      summary,
      loginAsDemoUser,
      logout,
      refresh,
      resetDemoData,
      createShelter,
      updateShelter,
      createRequest,
      updateRequest,
      addDonation,
      generateAllocationDraft,
      approveAllocationPlan,
      cancelApprovedAllocation,
      claimDeliveryTask,
      updateDeliveryStatus,
    }),
    [
      state,
      forecast,
      loading,
      error,
      currentUser,
      priorityScores,
      summary,
      loginAsDemoUser,
      logout,
      refresh,
      resetDemoData,
      createShelter,
      updateShelter,
      createRequest,
      updateRequest,
      addDonation,
      generateAllocationDraft,
      approveAllocationPlan,
      cancelApprovedAllocation,
      claimDeliveryTask,
      updateDeliveryStatus,
    ],
  )

  return <WarmGridContext.Provider value={value}>{children}</WarmGridContext.Provider>
}

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/render'
import { appointmentFixture } from '@/test/fixtures/appointment'
import { RescheduleModal } from './RescheduleModal'
import { appointmentService } from '../services/appointmentService'
import { staffService } from '@/features/staff/services/staffService'

vi.mock('../services/appointmentService', async (orig) => ({
  ...(await orig<typeof import('../services/appointmentService')>()),
  appointmentService: { reschedule: vi.fn() },
}))
vi.mock('@/features/staff/services/staffService', () => ({ staffService: { list: vi.fn() } }))

describe('RescheduleModal', () => {
  beforeEach(() => {
    vi.mocked(appointmentService.reschedule).mockReset().mockResolvedValue({} as Awaited<ReturnType<typeof appointmentService.reschedule>>)
    vi.mocked(staffService.list).mockResolvedValue({
      items: [
        { id: 'prov-1', fullName: 'Dr One', isBookable: true, isActive: true, colorHex: '#3B82F6' },
        { id: 'prov-2', fullName: 'Dr Two', isBookable: true, isActive: true, colorHex: '#8B5CF6' },
        { id: 'desk', fullName: 'Desk Person', isBookable: false, isActive: true },
      ],
      totalCount: 3, page: 1, pageSize: 100,
    } as never)
  })

  // Same stale-calendar bug as booking: a moved visit stayed in its old slot on the calendar
  it('refreshes the calendar week after moving a visit', async () => {
    const { queryClient } = renderWithProviders(<RescheduleModal appointment={appointmentFixture()} onClose={() => {}} />)
    queryClient.setQueryData(['appointments-week', '2026-10-19'], { items: [] })

    await userEvent.click(screen.getByRole('button', { name: 'Reschedule' }))

    await vi.waitFor(() => expect(appointmentService.reschedule).toHaveBeenCalled())
    await vi.waitFor(() => expect(queryClient.getQueryState(['appointments-week', '2026-10-19'])?.isInvalidated).toBe(true))
  })

  // User request 2026-12-04: the doctor could only be changed by dragging in the day view
  it('hands the visit to another doctor, the time unchanged', async () => {
    renderWithProviders(<RescheduleModal appointment={appointmentFixture()} onClose={() => {}} />)

    const doctors = await screen.findByRole('radiogroup', { name: 'Doctor' })
    expect(within(doctors).getByRole('radio', { name: 'Dr One' })).toHaveAttribute('aria-checked', 'true')
    expect(within(doctors).queryByRole('radio', { name: 'Desk Person' })).not.toBeInTheDocument()
    await userEvent.click(within(doctors).getByRole('radio', { name: 'Dr Two' }))
    await userEvent.click(screen.getByRole('button', { name: 'Reschedule' }))

    await vi.waitFor(() => expect(appointmentService.reschedule).toHaveBeenCalledWith('appt-1', expect.objectContaining({
      newProviderId: 'prov-2',
      newStartAt: new Date(appointmentFixture().startAt).toISOString(),
    })))
  })

  it('leaves the doctor alone when it is not changed', async () => {
    renderWithProviders(<RescheduleModal appointment={appointmentFixture()} onClose={() => {}} />)
    await screen.findByRole('radiogroup', { name: 'Doctor' })

    await userEvent.click(screen.getByRole('button', { name: 'Reschedule' }))

    await vi.waitFor(() => expect(appointmentService.reschedule).toHaveBeenCalled())
    expect(vi.mocked(appointmentService.reschedule).mock.calls[0][1]).not.toHaveProperty('newProviderId')
  })
})

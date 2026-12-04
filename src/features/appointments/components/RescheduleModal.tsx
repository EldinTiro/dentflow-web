import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { appointmentService, type AppointmentResponse } from '../services/appointmentService';
import { invalidateAppointmentQueries } from '../services/appointmentQueries';
import { staffService } from '@/features/staff/services/staffService';
import { getApiErrorMessage } from '@/shared/utils/apiError';
import { CHIP, CHIP_OFF, CHIP_ON } from '@/shared/components/FilterChips';
import { FIELD_INPUT, FIELD_LABEL, FIELD_ERROR } from '@/shared/components/FormParts';

interface Props {
  appointment: AppointmentResponse;
  onClose: () => void;
}

interface FormData {
  newStartAt: string;
  durationMinutes: number;
}

/**
 * Move a visit: a new time, a new length, or another doctor (user request 2026-12-04: the
 * doctor could only be changed by dragging the visit across the day view's columns).
 */
export function RescheduleModal({ appointment, onClose }: Props) {
  const { t } = useTranslation('appointments');
  const { t: tc } = useTranslation('common');
  const queryClient = useQueryClient();
  const [providerId, setProviderId] = useState(appointment.providerId);

  const { data: staff } = useQuery({
    queryKey: ['staff', 'all-for-names'],
    queryFn: () => staffService.list({ pageSize: 100, isActive: 'all' }),
  });
  // Who takes appointments, plus the current doctor even if no longer bookable
  const doctors = (staff?.items ?? []).filter((s) => (s.isActive && s.isBookable) || s.id === appointment.providerId);

  const defaultStart = (() => {
    const d = new Date(appointment.startAt);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  })();

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    defaultValues: {
      newStartAt: defaultStart,
      durationMinutes: appointment.durationMinutes,
    },
  });

  const mutation = useMutation({
    mutationFn: (data: FormData) => {
      const start = new Date(data.newStartAt);
      const end = new Date(start.getTime() + data.durationMinutes * 60_000);
      return appointmentService.reschedule(appointment.id, {
        newStartAt: start.toISOString(),
        newEndAt: end.toISOString(),
        ...(providerId !== appointment.providerId ? { newProviderId: providerId } : {}),
      });
    },
    onSuccess: () => {
      invalidateAppointmentQueries(queryClient);
      toast.success(t('calendar.moved'));
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, t('calendar.moveFailed')));
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div role="dialog" aria-modal="true" aria-labelledby="reschedule-title" className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md mx-4 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 id="reschedule-title" className="text-base font-semibold text-gray-900 dark:text-white">{t('reschedule.title')}</h2>
          <button onClick={onClose} aria-label={tc('aria.close')} className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200 text-lg leading-none dark:text-gray-400">×</button>
        </div>

        <form noValidate onSubmit={handleSubmit((d) => mutation.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <div>
              <label htmlFor="reschedule-start" className={FIELD_LABEL}>
                {t('reschedule.start')} <span className="text-red-500">*</span>
              </label>
              <input id="reschedule-start" type="datetime-local" {...register('newStartAt', { required: tc('validation.required') })} className={FIELD_INPUT} />
              {errors.newStartAt && <p className={FIELD_ERROR}>{errors.newStartAt.message}</p>}
            </div>
            <div>
              <label htmlFor="reschedule-duration" className={FIELD_LABEL}>{t('reschedule.duration')}</label>
              <input id="reschedule-duration" type="number" min={5} step={5}
                {...register('durationMinutes', { required: true, min: 5, valueAsNumber: true })} className={FIELD_INPUT} />
            </div>
          </div>

          {doctors.length > 0 && (
            <div>
              <p className={FIELD_LABEL}>{t('reschedule.doctor')}</p>
              <div role="radiogroup" aria-label={t('reschedule.doctor')} className="flex flex-wrap gap-1.5">
                {doctors.map((d) => {
                  const on = d.id === providerId;
                  return (
                    <button key={d.id} type="button" role="radio" aria-checked={on} onClick={() => setProviderId(d.id)}
                      className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
                      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: d.colorHex ?? '#6366F1' }} />
                      {d.fullName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-700 border border-control dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-600">
              {tc('button.cancel')}
            </button>
            <button type="submit" disabled={mutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 disabled:opacity-50">
              {mutation.isPending ? t('reschedule.saving') : t('reschedule.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

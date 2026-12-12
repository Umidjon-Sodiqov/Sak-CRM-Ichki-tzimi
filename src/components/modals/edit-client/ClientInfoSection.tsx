import React from 'react'
import { User, Phone, LayoutGrid, RefreshCw, ChevronDown } from 'lucide-react'
import { formatUzbekCurrency, SERVICES_LIST } from '../../../lib/services'

type ServiceOption = (typeof SERVICES_LIST)[number]

interface ClientInfoSectionProps {
  sectionRef: React.RefObject<HTMLElement>
  firstName: string
  lastName: string
  phone: string
  serviceType: string
  servicesList: ServiceOption[]
  matchedService: ServiceOption | undefined
  disabled?: boolean
  onFirstNameChange: (value: string) => void
  onLastNameChange: (value: string) => void
  onPhoneChange: (value: string) => void
  onServiceSelect: (e: React.ChangeEvent<HTMLSelectElement>) => void
  onApplyDefaultRates: () => void
}

export default function ClientInfoSection({
  sectionRef,
  firstName,
  lastName,
  phone,
  serviceType,
  servicesList,
  matchedService,
  disabled = false,
  onFirstNameChange,
  onLastNameChange,
  onPhoneChange,
  onServiceSelect,
  onApplyDefaultRates,
}: ClientInfoSectionProps) {
  const canApplyTariff = Boolean(
    matchedService && (matchedService.kirim > 0 || matchedService.chiqim > 0)
  )

  return (
    <section
      ref={sectionRef}
      id="edit-modal-section-client"
      data-section-id="client"
      aria-labelledby="edit-modal-client-heading"
      className="relative overflow-hidden rounded-2xl border border-indigo-100/90 bg-white p-5 sm:p-6 shadow-[0_2px_12px_-4px_rgba(79,70,229,0.08)] scroll-mt-4"
    >
      {/* Subtle decorative travel accent matching reference top-right corner */}
      <svg
        aria-hidden="true"
        viewBox="0 0 120 76"
        className="pointer-events-none absolute right-5 top-3 hidden h-16 w-28 select-none opacity-80 sm:block"
        fill="none"
      >
        <rect
          x="18"
          y="10"
          width="54"
          height="62"
          rx="10"
          transform="rotate(-10 18 10)"
          fill="#EDE9FE"
        />
        <rect
          x="24"
          y="16"
          width="42"
          height="50"
          rx="7"
          transform="rotate(-10 24 16)"
          fill="#DDD6FE"
          fillOpacity="0.65"
        />
        <circle cx="48" cy="41" r="10" stroke="#A78BFA" strokeWidth="1.5" strokeOpacity="0.7" />
        <path
          d="M38 41H58M48 31C51 34 51 48 48 51M48 31C45 34 45 48 48 51"
          stroke="#A78BFA"
          strokeWidth="1.3"
          strokeOpacity="0.7"
        />
        <path
          d="M84 22L104 16L96 34L91 27L84 22Z"
          fill="#818CF8"
          fillOpacity="0.6"
        />
        <path
          d="M80 42C86 38 92 33 96 27"
          stroke="#A5B4FC"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
      </svg>

      {/* Section Header */}
      <div className="relative flex items-start gap-3.5 pr-0 sm:pr-28">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
          <User size={19} strokeWidth={2} />
        </div>
        <div className="min-w-0">
          <h3
            id="edit-modal-client-heading"
            className="text-[15px] sm:text-base font-bold tracking-tight text-slate-900"
          >
            Mijoz ma&apos;lumotlari
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Ariza egasi va xizmat haqida asosiy ma&apos;lumotlar
          </p>
        </div>
      </div>

      {/* Two-Column Spacious Grid */}
      <div className="relative mt-6 grid grid-cols-1 gap-x-6 gap-y-5 sm:gap-y-6 md:grid-cols-2">
        {/* Mijoz ismi */}
        <div className="min-w-0">
          <label
            htmlFor="edit-client-first-name"
            className="mb-2.5 block text-[13px] font-semibold text-slate-800"
          >
            Mijoz ismi <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <User
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="edit-client-first-name"
              type="text"
              required
              disabled={disabled}
              value={firstName}
              onChange={(e) => onFirstNameChange(e.target.value)}
              placeholder="Ismni kiriting"
              className="edit-modal-field min-h-[50px] w-full rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-11 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
        </div>

        {/* Familiyasi */}
        <div className="min-w-0">
          <label
            htmlFor="edit-client-last-name"
            className="mb-2.5 block text-[13px] font-semibold text-slate-800"
          >
            Familiyasi
          </label>
          <div className="relative">
            <User
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="edit-client-last-name"
              type="text"
              disabled={disabled}
              value={lastName}
              onChange={(e) => onLastNameChange(e.target.value)}
              placeholder="Familiyasini kiriting"
              className="edit-modal-field min-h-[50px] w-full rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-11 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
        </div>

        {/* Telefon raqami */}
        <div className="min-w-0">
          <label
            htmlFor="edit-client-phone"
            className="mb-2.5 block text-[13px] font-semibold text-slate-800"
          >
            Telefon raqami
          </label>
          <div className="relative">
            <Phone
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="edit-client-phone"
              type="tel"
              disabled={disabled}
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              placeholder="+998 90 123 45 67"
              className="edit-modal-field min-h-[50px] w-full rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-11 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 tabular-nums transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
        </div>

        {/* Xizmat turi + Tarifni yuklash */}
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="edit-client-service-type"
              className="block text-[13px] font-semibold text-slate-800"
            >
              Xizmat turi
            </label>
            {canApplyTariff && (
              <button
                type="button"
                disabled={disabled}
                onClick={onApplyDefaultRates}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw size={13} />
                <span>Tarifni yuklash</span>
              </button>
            )}
          </div>
          <div className="relative">
            <LayoutGrid
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <select
              id="edit-client-service-type"
              disabled={disabled}
              value={serviceType}
              onChange={onServiceSelect}
              className="edit-modal-field min-h-[50px] w-full appearance-none rounded-xl border border-slate-200/95 bg-slate-50/45 py-3 pl-11 pr-10 text-sm font-semibold text-slate-900 transition-all hover:border-indigo-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/12 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="">-- Xizmatni tanlang yoki kiritilganini saqlang --</option>
              {serviceType && !servicesList.some((s) => s.name === serviceType) && (
                <option value={serviceType}>{serviceType} (Mavjud)</option>
              )}
              {servicesList.map((srv) => (
                <option key={srv.id} value={srv.name}>
                  {srv.name} {srv.kirim > 0 ? `(${formatUzbekCurrency(srv.kirim)})` : ''}
                </option>
              ))}
            </select>
            <ChevronDown
              size={17}
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>
      </div>
    </section>
  )
}

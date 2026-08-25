import React, { useState, useRef, useEffect } from 'react'
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  isToday,
  addMonths,
  subMonths,
  getDay,
  parseISO,
  isValid
} from 'date-fns'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  PlaneTakeoff,
  X
} from 'lucide-react'
import clsx from 'clsx'

interface FlightDatePickerProps {
  value: string // 'YYYY-MM-DD' or ''
  onChange: (dateStr: string) => void
  label?: string
  placeholder?: string
  className?: string
}

const UZ_MONTHS = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'
]

const UZ_WEEKDAYS_SHORT = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']
const UZ_WEEKDAYS_FULL = [
  'Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'
]

export const FlightDatePicker: React.FC<FlightDatePickerProps> = ({
  value,
  onChange,
  label = "Uchish sanasi",
  placeholder = "Sanani tanlang...",
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const hasValue = Boolean(value && isValid(parseISO(value)))
  const parsedDate = hasValue ? parseISO(value) : null
  const [viewDate, setViewDate] = useState<Date>(parsedDate || new Date())

  // Sync viewDate when value changes
  useEffect(() => {
    if (value && isValid(parseISO(value))) {
      setViewDate(parseISO(value))
    }
  }, [value])

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  // Calendar math
  const monthStart = startOfMonth(viewDate)
  const monthEnd = endOfMonth(viewDate)
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd })

  // Adjust for Monday start (0=Sunday, 1=Monday... in JS getDay)
  const startDayIndex = (getDay(monthStart) + 6) % 7
  const emptyPrecedingDays = Array.from({ length: startDayIndex })

  const handleSelectDate = (date: Date) => {
    const formatted = format(date, 'yyyy-MM-dd')
    onChange(formatted)
    setIsOpen(false)
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
  }

  // Display text in input
  const displayText = parsedDate
    ? `${format(parsedDate, 'dd')} ${UZ_MONTHS[parsedDate.getMonth()]} ${format(parsedDate, 'yyyy')} (${UZ_WEEKDAYS_FULL[getDay(parsedDate)]})`
    : ''

  return (
    <div className={clsx('relative', className)} ref={containerRef}>
      {label && (
        <label className="text-xs font-bold text-sky-900 flex items-center gap-1 mb-1">
          <PlaneTakeoff size={12} className="text-sky-600" />
          {label}
        </label>
      )}

      {/* Input button matching standard input styling */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={clsx(
          'input text-xs bg-white w-full text-left flex items-center justify-between gap-2 font-medium transition-all',
          isOpen ? 'ring-2 ring-sky-400 border-sky-400' : 'hover:border-sky-300',
          !hasValue && 'text-neutral-400'
        )}
      >
        <div className="flex items-center gap-2 truncate">
          <CalendarIcon size={14} className="text-sky-600 shrink-0" />
          <span className={clsx('truncate', hasValue ? 'text-neutral-900 font-semibold' : 'text-neutral-400')}>
            {hasValue ? displayText : placeholder}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {hasValue && (
            <span
              onClick={handleClear}
              className="p-0.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-neutral-700 transition-colors"
              title="Tozalash"
            >
              <X size={13} />
            </span>
          )}
        </div>
      </button>

      {/* Popover Calendar Modal */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 sm:right-auto sm:w-[300px] mt-1.5 z-50 bg-white rounded-xl shadow-xl border border-sky-200 p-3.5 animate-in fade-in zoom-in-95 duration-150">
          {/* Header Month Nav */}
          <div className="flex items-center justify-between pb-2.5 border-b border-neutral-100">
            <h4 className="text-xs font-black text-neutral-900">
              {UZ_MONTHS[viewDate.getMonth()]} {format(viewDate, 'yyyy')}
            </h4>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewDate(subMonths(viewDate, 1))}
                className="w-6 h-6 rounded-md hover:bg-neutral-100 text-neutral-600 flex items-center justify-center transition-colors"
                title="Oldingi oy"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => setViewDate(new Date())}
                className="px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-50 rounded transition-colors"
                title="Joriy oyga qaytish"
              >
                Bu oy
              </button>
              <button
                type="button"
                onClick={() => setViewDate(addMonths(viewDate, 1))}
                className="w-6 h-6 rounded-md hover:bg-neutral-100 text-neutral-600 flex items-center justify-center transition-colors"
                title="Keyingi oy"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Weekday Names Header */}
          <div className="grid grid-cols-7 gap-1 pt-2 pb-1 text-center">
            {UZ_WEEKDAYS_SHORT.map((wd, i) => (
              <span
                key={wd}
                className={clsx(
                  'text-[10px] font-bold uppercase tracking-wider',
                  i >= 5 ? 'text-rose-500' : 'text-neutral-500'
                )}
              >
                {wd}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {emptyPrecedingDays.map((_, index) => (
              <div key={`empty-${index}`} className="h-7 w-7" />
            ))}

            {daysInMonth.map((day) => {
              const isSelected = parsedDate ? isSameDay(day, parsedDate) : false
              const isTodayDate = isToday(day)
              const dayNum = format(day, 'd')

              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => handleSelectDate(day)}
                  className={clsx(
                    'h-7 w-7 mx-auto rounded-lg text-xs font-bold transition-all relative flex items-center justify-center',
                    isSelected
                      ? 'bg-sky-600 text-white shadow-xs'
                      : isTodayDate
                      ? 'bg-sky-100 text-sky-900 hover:bg-sky-200 font-black'
                      : 'text-neutral-800 hover:bg-sky-50 hover:text-sky-700'
                  )}
                >
                  <span>{dayNum}</span>
                  {isTodayDate && !isSelected && (
                    <span className="w-1 h-1 rounded-full bg-sky-600 absolute bottom-0.5" />
                  )}
                </button>
              )
            })}
          </div>

          {/* Footer */}
          <div className="mt-2.5 pt-2 border-t border-neutral-100 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                handleSelectDate(new Date())
              }}
              className="text-[11px] font-bold text-sky-600 hover:text-sky-800"
            >
              Bugun
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-[11px] font-bold text-neutral-500 hover:text-neutral-800 px-2 py-0.5 rounded hover:bg-neutral-100"
            >
              Yopish
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

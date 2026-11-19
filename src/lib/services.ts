export interface ServiceDefinition {
  id: string
  name: string
  category: string
  chiqim: number // Chiqim (Tannarx / Xarajat)
  kirim: number  // Kirim (Mijozdan olinadigan to'lov)
  description?: string | null
  isCustom?: boolean
  isDynamic?: boolean // Narxi arizada erkin kiritiladi (tizim uni o'zgarmas qilib yodlab qolmaydi)
  isGov?: boolean     // Davlat xizmati (belgilangan davlat boji)
  serviceKind?: 'standard' | 'flight' | 'sim' // maxsus forma va dizayn turi
  is_deleted?: boolean
  deleted_at?: string | null
  created_at?: string
  updated_at?: string
}

export const SERVICE_CATEGORIES: string[] = [
  'Davlat xizmatlari',
  'Arizalar',
  "Ma'lumotnomalar",
  'Avtotransport',
  'Litsenziyalar',
  'Ro‘yxatdan o‘tkazish',
  'E-imzo',
  'Elektron ishonchnoma',
  "Sug'urta OSAGO",
  'Ijtimoiy yordam',
  'Kommunal',
  'Aloqa & Sim karta',
  'Boshqa xizmatlar',
]

export const SERVICES_LIST: ServiceDefinition[] = [
  // 1. Ommabop Davlat xizmatlari (Belgilangan davlat bojlari va qat'iy stavkalar)
  {
    id: 'sudlanmaganlik',
    name: 'Sudlanmaganlik (yoki sudlanganlik) to‘g‘risida ma’lumotnoma berish',
    category: 'Ma\'lumotnomalar',
    chiqim: 11124,
    kirim: 50000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'sim_karta',
    name: 'Sim karta',
    category: 'Aloqa & Sim karta',
    chiqim: 0,
    kirim: 0,
    isDynamic: true,
    isGov: false,
    serviceKind: 'sim',
    description: 'Xorijiy va mahalliy SIM karta xizmati (Saudiya STC, Mobily, Zain, Turkiya va boshqalar)',
  },
  {
    id: 'narkologiya',
    name: 'Fuqarolarning Narkologiya dispanseri hisobida turishi yoki turmasligi toʻgʻrisida maʼlumotnoma',
    category: 'Ma\'lumotnomalar',
    chiqim: 7416,
    kirim: 50000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'bogcha_ariza',
    name: 'Bolani davlat maktabgacha ta’lim muassasasiga joylashtirish uchun ariza berish',
    category: 'Arizalar',
    chiqim: 0,
    kirim: 50000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'yhh_javobgarlik',
    name: 'Yoʻl harakati qoidalarini buzganlik uchun javobgarlikni boshqa shaxsga oʻtkazish',
    category: 'Avtotransport',
    chiqim: 37080,
    kirim: 100000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'tonirovka',
    name: "Avtotransport vositasi oynalarining tusini o'zgartirishga (qoraytirish) ruxsatnoma olish",
    category: 'Avtotransport',
    chiqim: 2966400,
    kirim: 3200000,
    isGov: true,
    serviceKind: 'standard',
  },
  // Aviabilet (Alohida "Aviabiletlar" bo'limida rasmiylashtiriladi)
  {
    id: 'avia_bilet',
    name: 'Avia bilet (Aviachipta)',
    category: 'Avia biletlar',
    chiqim: 0,
    kirim: 0,
    isDynamic: true,
    isGov: false,
    serviceKind: 'flight',
    description: 'Mahalliy va xalqaro aviachiptalarni bron qilish va sotish (Alohida "Aviabiletlar" bo\'limidan qo\'shiladi)',
  },
  {
    id: 'litsenziya_transport',
    name: 'Avtomobil transportida yo‘lovchilarni va yuklarni tashishga litsenziya olish',
    category: 'Litsenziyalar',
    chiqim: 370800,
    kirim: 450000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'gaz_ballon',
    name: 'Turar-joy xonadonlarini maishiy gaz ballonlari bilan taʼminlash',
    category: 'Kommunal',
    chiqim: 0,
    kirim: 50000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'ozini_ozi_band_qilish',
    name: 'O‘zini o‘zi band qilgan shaxslarni ro‘yxatdan o‘tkazish',
    category: 'Ro‘yxatdan o‘tkazish',
    chiqim: 0,
    kirim: 50000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'e_imzo_jismoniy',
    name: 'E-imzo Jismoniy shaxs',
    category: 'E-imzo',
    chiqim: 28840,
    kirim: 60000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'e_imzo_yuridik',
    name: 'E-imzo Yuridik Shaxs',
    category: 'E-imzo',
    chiqim: 41200,
    kirim: 90000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'ishonchnoma_1_oy',
    name: 'Avtotransport boshqaruvi uchun jismoniy shaxslarga elektron ishonchnoma (1 Oylik)',
    category: 'Elektron ishonchnoma',
    chiqim: 74160,
    kirim: 120000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'ishonchnoma_6_oy',
    name: 'Avtotransport boshqaruvi uchun jismoniy shaxslarga elektron ishonchnoma (6 Oylik)',
    category: 'Elektron ishonchnoma',
    chiqim: 370800,
    kirim: 450000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'ishonchnoma_3_yil',
    name: 'Avtotransport boshqaruvi uchun jismoniy shaxslarga elektron ishonchnoma (3 Yillik)',
    category: 'Elektron ishonchnoma',
    chiqim: 741600,
    kirim: 850000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'bolalar_nafaqasi',
    name: 'Bolalar nafaqasi yoki moddiy yordam tayinlash',
    category: 'Ijtimoiy yordam',
    chiqim: 0,
    kirim: 50000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'osago_30_oddiy',
    name: 'Sug\'urta OSAGO (30 davlat raqamlari uchun oddiyi)',
    category: 'Sug\'urta OSAGO',
    chiqim: 160000,
    kirim: 160000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'osago_30_universal',
    name: 'Sug\'urta OSAGO (30 davlat raqamlari uchun universali)',
    category: 'Sug\'urta OSAGO',
    chiqim: 320000,
    kirim: 320000,
    isGov: true,
    serviceKind: 'standard',
  },
  {
    id: 'osago_01_oddiy',
    name: 'Sug\'urta OSAGO (01 davlat raqamlari uchun oddiyi)',
    category: 'Sug\'urta OSAGO',
    chiqim: 192000,
    kirim: 192000,
    isGov: true,
    serviceKind: 'standard',
  },
]

export const CUSTOM_SERVICES_KEY = 'crm_custom_services'
export const DELETED_SERVICES_KEY = 'crm_deleted_service_ids'

export function getDeletedServiceIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_SERVICES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

export function saveDeletedServiceId(idOrName: string) {
  if (!idOrName) return
  const current = getDeletedServiceIds()
  const key = idOrName.toLowerCase()
  const norm = normalizeServiceName(idOrName)
  const next = new Set(current.map((k) => String(k).toLowerCase()))
  next.add(key)
  if (norm) next.add(norm)
  try {
    localStorage.setItem(DELETED_SERVICES_KEY, JSON.stringify(Array.from(next)))
  } catch (e) {}
}

export function removeDeletedServiceId(idOrName?: string | null) {
  if (!idOrName) return
  const current = getDeletedServiceIds()
  if (!current.length) return
  const key = idOrName.toLowerCase()
  const norm = normalizeServiceName(idOrName)
  const updated = current.filter((item) => {
    const itemLower = String(item).toLowerCase()
    const itemNorm = normalizeServiceName(item)
    return itemLower !== key && (!norm || (itemLower !== norm && itemNorm !== norm))
  })
  if (updated.length !== current.length) {
    try {
      localStorage.setItem(DELETED_SERVICES_KEY, JSON.stringify(updated))
    } catch (e) {}
  }
}

export function getCustomServicesFromStorage(): ServiceDefinition[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SERVICES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ServiceDefinition[]) : []
  } catch (e) {
    return []
  }
}

export function setCustomServicesStorage(services: ServiceDefinition[]): void {
  try {
    localStorage.setItem(CUSTOM_SERVICES_KEY, JSON.stringify(services))
  } catch (e) {}
}

export function normalizeServiceName(name?: string | null): string {
  if (!name) return ''
  return name
    .trim()
    .toLowerCase()
    .replace(/[ʼ’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
}

export function saveCustomServiceToStorage(service: ServiceDefinition): ServiceDefinition[] {
  // Always ensure newly created/updated services are never blocked by deleted list
  removeDeletedServiceId(service.id)
  removeDeletedServiceId(service.name)

  const current = getCustomServicesFromStorage()
  const targetNorm = normalizeServiceName(service.name)
  const existsIdx = current.findIndex(
    (s) => s.id === service.id || normalizeServiceName(s.name) === targetNorm
  )
  let updated: ServiceDefinition[]
  if (existsIdx >= 0) {
    updated = [...current]
    updated[existsIdx] = { ...updated[existsIdx], ...service, is_deleted: false, deleted_at: null }
  } else {
    updated = [{ ...service, is_deleted: false, deleted_at: null }, ...current]
  }
  try {
    localStorage.setItem(CUSTOM_SERVICES_KEY, JSON.stringify(updated))
  } catch (e) {}
  return updated
}

export function deleteServiceFromStorage(idOrName: string): ServiceDefinition[] {
  const key = idOrName.toLowerCase()
  const targetNorm = normalizeServiceName(idOrName)
  saveDeletedServiceId(key)
  if (targetNorm) saveDeletedServiceId(targetNorm)
  const current = getCustomServicesFromStorage()
  const updated = current.filter(
    (s) => s.id.toLowerCase() !== key && normalizeServiceName(s.name) !== targetNorm
  )
  try {
    localStorage.setItem(CUSTOM_SERVICES_KEY, JSON.stringify(updated))
  } catch (e) {}
  return updated
}

export function getAllServices(): ServiceDefinition[] {
  const deletedIds = new Set(getDeletedServiceIds().map((k) => k.toLowerCase()))
  const custom = getCustomServicesFromStorage()
  const map = new Map<string, ServiceDefinition>()

  // Custom first so user overrides have precedence
  custom.forEach((s) => {
    const norm = normalizeServiceName(s.name)
    if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
      map.set(norm, s)
    }
  })

  SERVICES_LIST.forEach((s) => {
    const norm = normalizeServiceName(s.name)
    if (!deletedIds.has(s.id.toLowerCase()) && !deletedIds.has(norm)) {
      if (!map.has(norm)) {
        map.set(norm, s)
      }
    }
  })

  return Array.from(map.values())
}

export function findServiceByName(name?: string | null, customList?: ServiceDefinition[]): ServiceDefinition | undefined {
  if (!name) return undefined
  const targetNorm = normalizeServiceName(name)
  const list = customList && customList.length > 0 ? customList : getAllServices()
  return list.find(
    (s) => normalizeServiceName(s.name) === targetNorm || s.id.toLowerCase() === name.toLowerCase()
  )
}

export function formatUzbekCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(Number(amount))) return "0 so'm"
  return new Intl.NumberFormat('uz-UZ').format(Number(amount)) + " so'm"
}


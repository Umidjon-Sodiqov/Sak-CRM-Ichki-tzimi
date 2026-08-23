export interface ServiceDefinition {
  id: string
  name: string
  category: string
  chiqim: number // Chiqim (Tannarx / Xarajat)
  kirim: number  // Kirim (Mijozdan olinadigan to'lov)
  description?: string
  isCustom?: boolean
  created_at?: string
}

export const SERVICES_LIST: ServiceDefinition[] = [
  {
    id: 'sudlanmaganlik',
    name: 'Sudlanmaganlik (yoki sudlanganlik) to‘g‘risida ma’lumotnoma berish',
    category: 'Ma\'lumotnomalar',
    chiqim: 11124,
    kirim: 50000,
  },
  {
    id: 'narkologiya',
    name: 'Fuqarolarning Narkologiya dispanseri hisobida turishi yoki turmasligi toʻgʻrisida maʼlumotnoma',
    category: 'Ma\'lumotnomalar',
    chiqim: 7416,
    kirim: 50000,
  },
  {
    id: 'bogcha_ariza',
    name: 'Bolani davlat maktabgacha ta’lim muassasasiga joylashtirish uchun ariza berish',
    category: 'Arizalar',
    chiqim: 0,
    kirim: 50000,
  },
  {
    id: 'yhh_javobgarlik',
    name: 'Yoʻl harakati qoidalarini buzganlik uchun javobgarlikni boshqa shaxsga oʻtkazish',
    category: 'Avtotransport',
    chiqim: 37080,
    kirim: 100000,
  },
  {
    id: 'litsenziya_transport',
    name: 'Avtomobil transportida yo‘lovchilarni va yuklarni tashishga litsenziya olish',
    category: 'Litsenziyalar',
    chiqim: 370800,
    kirim: 450000,
  },
  {
    id: 'tonirovka',
    name: "Avtotransport vositasi oynalarining tusini o'zgartirishga (qoraytirish) ruxsatnoma olish",
    category: 'Avtotransport',
    chiqim: 2966400,
    kirim: 3100000,
  },
  {
    id: 'gaz_ballon',
    name: 'Turar-joy xonadonlarini maishiy gaz ballonlari bilan taʼminlash',
    category: 'Kommunal',
    chiqim: 0,
    kirim: 50000,
  },
  {
    id: 'ozini_ozi_band_qilish',
    name: 'O‘zini o‘zi band qilgan shaxslarni ro‘yxatdan o‘tkazish',
    category: 'Ro‘yxatdan o‘tkazish',
    chiqim: 0,
    kirim: 50000,
  },
  {
    id: 'e_imzo_jismoniy',
    name: 'E-imzo Jismoniy shaxs',
    category: 'E-imzo',
    chiqim: 28840,
    kirim: 60000,
  },
  {
    id: 'e_imzo_yuridik',
    name: 'E-imzo Yuridik Shaxs',
    category: 'E-imzo',
    chiqim: 41200,
    kirim: 90000,
  },
  {
    id: 'ishonchnoma_1_oy',
    name: 'Avtotransport boshqaruvi uchun jismoniy shaxslarga elektron ishonchnoma (1 Oylik)',
    category: 'Elektron ishonchnoma',
    chiqim: 74160,
    kirim: 120000,
  },
  {
    id: 'ishonchnoma_6_oy',
    name: 'Avtotransport boshqaruvi uchun jismoniy shaxslarga elektron ishonchnoma (6 Oylik)',
    category: 'Elektron ishonchnoma',
    chiqim: 370800,
    kirim: 450000,
  },
  {
    id: 'ishonchnoma_3_yil',
    name: 'Avtotransport boshqaruvi uchun jismoniy shaxslarga elektron ishonchnoma (3 Yillik)',
    category: 'Elektron ishonchnoma',
    chiqim: 741600,
    kirim: 850000,
  },
  {
    id: 'bolalar_nafaqasi',
    name: 'Bolalar nafaqasi yoki moddiy yordam tayinlash',
    category: 'Ijtimoiy yordam',
    chiqim: 0,
    kirim: 50000,
  },
  {
    id: 'osago_30_oddiy',
    name: 'Sug\'urta OSAGO (30 davlat raqamlari uchun oddiyi)',
    category: 'Sug\'urta OSAGO',
    chiqim: 160000,
    kirim: 160000,
  },
  {
    id: 'osago_30_universal',
    name: 'Sug\'urta OSAGO (30 davlat raqamlari uchun universali)',
    category: 'Sug\'urta OSAGO',
    chiqim: 320000,
    kirim: 320000,
  },
  {
    id: 'osago_01_oddiy',
    name: 'Sug\'urta OSAGO (01 davlat raqamlari uchun oddiyi)',
    category: 'Sug\'urta OSAGO',
    chiqim: 192000,
    kirim: 192000,
  },
]

export const CUSTOM_SERVICES_KEY = 'crm_custom_services'

export function getCustomServicesFromStorage(): ServiceDefinition[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SERVICES_KEY)
    if (!raw) return []
    return JSON.parse(raw) as ServiceDefinition[]
  } catch (e) {
    return []
  }
}

export function saveCustomServiceToStorage(service: ServiceDefinition): ServiceDefinition[] {
  const current = getCustomServicesFromStorage()
  const existsIdx = current.findIndex(s => s.id === service.id || s.name.toLowerCase() === service.name.toLowerCase())
  let updated: ServiceDefinition[]
  if (existsIdx >= 0) {
    updated = [...current]
    updated[existsIdx] = service
  } else {
    updated = [service, ...current]
  }
  try {
    localStorage.setItem(CUSTOM_SERVICES_KEY, JSON.stringify(updated))
  } catch (e) {}
  return updated
}

export function getAllServices(): ServiceDefinition[] {
  const custom = getCustomServicesFromStorage()
  const map = new Map<string, ServiceDefinition>()
  
  // Custom first so user overrides have precedence
  custom.forEach(s => map.set(s.name.toLowerCase(), s))
  SERVICES_LIST.forEach(s => {
    if (!map.has(s.name.toLowerCase())) {
      map.set(s.name.toLowerCase(), s)
    }
  })
  
  return Array.from(map.values())
}

export function findServiceByName(name?: string | null, customList?: ServiceDefinition[]): ServiceDefinition | undefined {
  if (!name) return undefined
  const list = customList && customList.length > 0 ? customList : getAllServices()
  return list.find(s => s.name.toLowerCase() === name.toLowerCase() || s.id === name)
}

export function formatUzbekCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(Number(amount))) return '0 so\'m'
  return new Intl.NumberFormat('uz-UZ').format(Number(amount)) + ' so\'m'
}

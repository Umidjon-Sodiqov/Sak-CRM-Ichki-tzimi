import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import WinterApplicationsTable, {
  formatCompactUzDateTime,
  getPaginationRange,
  resolveApplicationStatusMeta,
  resolveServiceCategoryMeta,
  type WinterApplicationsTableProps,
} from './WinterApplicationsTable'
import type { Client, Profile } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'

function makeClient(overrides: Partial<Client> = {}): Client {
  return {
    id: 'client-1',
    first_name: 'Zafar',
    last_name: '',
    phone: '+998 90 123 45 67',
    service_type: 'Avtotransport vositasi oynalarining tusini o\'zgartirish',
    service_price: 3300000,
    service_cost: 3180000,
    amount: 3300000,
    net_profit: 120000,
    manager_commission_rate: 40,
    manager_commission_amount: 48000,
    status: 'pending',
    payment_status: 'pending',
    workflow_stage: undefined,
    assigned_to: 'mgr-1',
    created_by: 'mgr-1',
    manager_name: 'Umidjon Sodiqov',
    notes: null,
    tags: [],
    deleted_at: null,
    created_at: '2026-12-25T12:11:00+05:00',
    updated_at: '2026-12-25T12:11:00+05:00',
    ...overrides,
  }
}

const superAdminProfile: Profile = {
  id: 'admin-1',
  full_name: 'Super Admin',
  role: 'super_admin',
  email: 'admin@sakprime.uz',
  phone: null,
  avatar_url: null,
  is_active: true,
  language: 'uz',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const managerProfile: Profile = {
  id: 'mgr-1',
  full_name: 'Umidjon Sodiqov',
  role: 'manager',
  email: 'umidjon@sakprime.uz',
  phone: null,
  avatar_url: null,
  is_active: true,
  language: 'uz',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function makeBaseProps(overrides: Partial<WinterApplicationsTableProps> = {}): WinterApplicationsTableProps {
  const sampleClients = [
    makeClient({ id: 'c1', first_name: 'Zafar', workflow_stage: 'created', status: 'pending', payment_status: 'pending' }),
    makeClient({
      id: 'c2',
      first_name: 'Rayxona',
      phone: '+998 93 456 78 90',
      service_type: 'Toshkent — Istanbul aviachipta',
      service_price: 5200000,
      service_cost: 4700000,
      status: 'completed',
      payment_status: 'paid',
      workflow_stage: 'completed',
      assigned_to: 'mgr-2',
      created_by: 'mgr-2',
      manager_name: 'Murodali Turayev',
    }),
    makeClient({
      id: 'c3',
      first_name: 'Murod',
      phone: '+998 97 654 32 10',
      service_type: 'Mehmonxona Istanbul, 7 kecha',
      service_price: 8400000,
      service_cost: 7560000,
      status: 'active',
      payment_status: 'pending',
      workflow_stage: 'review',
      assigned_to: 'mgr-3',
      created_by: 'mgr-3',
      manager_name: 'Rayxona Baxronova',
    }),
    makeClient({
      id: 'c4',
      first_name: 'Dilshod',
      phone: '+998 91 222 33 44',
      service_type: 'Turkiya turist viza rasmiylashtirish',
      service_price: 1800000,
      service_cost: 1200000,
      status: 'pending',
      payment_status: 'pending',
      workflow_stage: undefined,
      assigned_to: 'mgr-1',
      created_by: 'mgr-1',
      manager_name: 'Umidjon Sodiqov',
    }),
    makeClient({
      id: 'c5',
      first_name: 'Sarvar',
      phone: '+998 99 888 77 66',
      service_type: "Sayohat sug'urtasi (30 kun)",
      service_price: 950000,
      service_cost: 720000,
      status: 'blocked',
      payment_status: 'pending',
      workflow_stage: undefined,
      assigned_to: 'mgr-2',
      created_by: 'mgr-2',
      manager_name: 'Murodali Turayev',
    }),
  ]

  return {
    clients: sampleClients,
    paginatedClients: sampleClients,
    isLoading: false,
    isFetching: false,
    error: null,
    onRetry: () => {},
    search: '',
    onSearchChange: () => {},
    scopeFilter: 'all',
    onScopeChange: () => {},
    statusFilter: 'all',
    onStatusFilterChange: () => {},
    dateFilter: '',
    onDateFilterChange: () => {},
    sortBy: 'newest',
    onSortByChange: () => {},
    onExportCsv: () => {},
    userId: superAdminProfile.id,
    userEmail: superAdminProfile.email,
    profile: superAdminProfile,
    profiles: [superAdminProfile, managerProfile],
    isSuperAdminOrAdmin: true,
    onNavigateClient: () => {},
    onNavigateArchive: () => {},
    onOpenNewClient: () => {},
    onOpenManagerProfile: () => {},
    onEditClient: () => {},
    onDeleteClient: () => {},
    currentPage: 1,
    totalPages: 33,
    pageSize: 10,
    totalItems: 324,
    onPageChange: () => {},
    onPageSizeChange: () => {},
    showWinterDecorations: true,
    ...overrides,
  }
}

describe('WinterApplicationsTable', () => {
  it('renders header, all 11 table columns, and zero checkboxes', () => {
    const html = renderToStaticMarkup(<WinterApplicationsTable {...makeBaseProps()} />)

    // Header elements
    expect(html).toContain('Arizalar ro&#x27;yxati')
    expect(html).toContain('324 ta ariza')
    expect(html).toContain('Mijoz, xizmat yoki telefon bo&#x27;yicha qidirish...')
    expect(html).toContain('Filtr')
    expect(html).toContain('Sana')
    expect(html).toContain('Excel')

    // All 11 exact column headers
    const expectedColumns = [
      'Mijoz (F.I.O)',
      'Telefon',
      'Xizmat &amp; Detallar',
      'Kirim (to&#x27;lov)',
      'Chiqim',
      'Sof foyda',
      'Ulush (40%)',
      'Status',
      'Mas&#x27;ul / Menejer',
      'Sana &amp; Vaqt',
      'Amallar',
    ]
    for (const col of expectedColumns) {
      expect(html).toContain(col)
    }

    // Strict zero-checkbox requirement
    expect(html).not.toContain('type="checkbox"')
    expect(html).toContain('table-fixed')
  })

  it('maps and renders all 5 CRM application status badges cleanly', () => {
    expect(resolveApplicationStatusMeta(makeClient({ workflow_stage: 'created', status: 'pending' }))).toMatchObject({
      key: 'created',
      label: 'Yaratildi',
    })
    expect(resolveApplicationStatusMeta(makeClient({ workflow_stage: 'review', status: 'active' }))).toMatchObject({
      key: 'review',
      label: "Ko'rib chiqilmoqda",
    })
    expect(resolveApplicationStatusMeta(makeClient({ workflow_stage: undefined, status: 'pending', payment_status: 'pending' }))).toMatchObject({
      key: 'awaiting_payment',
      label: "To'lov kutilmoqda",
    })
    expect(resolveApplicationStatusMeta(makeClient({ status: 'completed', payment_status: 'paid' }))).toMatchObject({
      key: 'completed',
      label: 'Yakunlandi',
    })
    expect(resolveApplicationStatusMeta(makeClient({ status: 'blocked' }))).toMatchObject({
      key: 'cancelled',
      label: 'Bekor qilingan',
    })

    const html = renderToStaticMarkup(<WinterApplicationsTable {...makeBaseProps()} />)
    expect(html).toContain('Yaratildi')
    expect(html).toContain('Ko&#x27;rib chiqilmoqda')
    expect(html).toContain('To&#x27;lov kutilmoqda')
    expect(html).toContain('Yakunlandi')
    expect(html).toContain('Bekor qilingan')
  })

  it('resolves service categories accurately and renders financial values', () => {
    expect(resolveServiceCategoryMeta(makeClient({ service_type: 'Avtotransport oynalari' })).label).toBe('Avtotransport')
    expect(resolveServiceCategoryMeta(makeClient({ service_type: 'Toshkent — Istanbul aviachipta' })).label).toBe('Aviabilet')
    expect(resolveServiceCategoryMeta(makeClient({ service_type: 'Mehmonxona Istanbul' })).label).toBe('Mehmonxona')
    expect(resolveServiceCategoryMeta(makeClient({ service_type: 'Turkiya viza' })).label).toBe('Viza xizmati')
    expect(resolveServiceCategoryMeta(makeClient({ service_type: "Sayohat sug'urtasi" })).label).toBe("Sug'urta")

    const html = renderToStaticMarkup(<WinterApplicationsTable {...makeBaseProps()} />)
    const normalizedHtml = html.replace(/&#x27;/g, "'")
    expect(normalizedHtml).toContain(formatUzbekCurrency(3300000))
    expect(normalizedHtml).toContain(`-${formatUzbekCurrency(3180000)}`)
    expect(normalizedHtml).toContain(formatUzbekCurrency(120000))
    expect(normalizedHtml).toContain(`+${formatUzbekCurrency(48000)}`)
    expect(html).toContain('winter-applications-mobile-cards')
  })

  it('enforces manager vs super admin edit and delete permissions', () => {
    const adminHtml = renderToStaticMarkup(<WinterApplicationsTable {...makeBaseProps()} />)
    // Super Admin can edit/delete all 5 applications (5 desktop + 5 mobile = 10 Edit buttons)
    const adminEditCount = (adminHtml.match(/aria-label="Arizani tahrirlash"/g) || []).length
    expect(adminEditCount).toBe(10)

    const managerHtml = renderToStaticMarkup(
      <WinterApplicationsTable
        {...makeBaseProps({
          userId: managerProfile.id,
          userEmail: managerProfile.email,
          profile: managerProfile,
          isSuperAdminOrAdmin: false,
        })}
      />
    )
    // Manager owns only 2 of the 5 applications (c1 and c4 -> 2 desktop + 2 mobile = 4 Edit buttons)
    const managerEditCount = (managerHtml.match(/aria-label="Arizani tahrirlash"/g) || []).length
    expect(managerEditCount).toBe(4)
  })

  it('renders pagination page sizes (10, 25, 50, 100), compact date format, and seasonal decoration toggle', () => {
    expect(getPaginationRange(1, 33)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 33])
    expect(getPaginationRange(15, 33)).toEqual([1, 'ellipsis', 14, 15, 16, 'ellipsis', 33])
    expect(getPaginationRange(32, 33)).toEqual([1, 'ellipsis', 29, 30, 31, 32, 33])
    expect(formatCompactUzDateTime('2026-12-25T12:11:00+05:00')).toMatch(/^25-dek, 2026 · \d{2}:\d{2}$/)

    const htmlWithWinter = renderToStaticMarkup(<WinterApplicationsTable {...makeBaseProps({ showWinterDecorations: true })} />)
    expect(htmlWithWinter).toContain('10 ta')
    expect(htmlWithWinter).toContain('25 ta')
    expect(htmlWithWinter).toContain('50 ta')
    expect(htmlWithWinter).toContain('100 ta')
    expect(htmlWithWinter).toContain('/assets/winter/trees/pine-left.png')

    const htmlWithoutWinter = renderToStaticMarkup(<WinterApplicationsTable {...makeBaseProps({ showWinterDecorations: false })} />)
    expect(htmlWithoutWinter).not.toContain('/assets/winter/trees/pine-left.png')
  })
})

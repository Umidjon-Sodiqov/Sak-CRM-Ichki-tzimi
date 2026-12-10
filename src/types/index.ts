export type UserRole = 'super_admin' | 'admin' | 'manager' | 'cashier' | 'employee'
export type ClientStatus = 'active' | 'inactive' | 'pending' | 'completed' | 'expired' | 'blocked'
export type TaskStatus = 'new' | 'in_progress' | 'completed' | 'overdue'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
export type SmsStatus = 'pending' | 'sent' | 'failed' | 'retrying'
export type DriveItemType = 'file' | 'folder'
export type NotificationType =
  | 'info'
  | 'warning'
  | 'error'
  | 'success'
  | 'sms_alert'
  | 'task_due'
  | 'client_expiry'
  | 'new_order'
  | 'payment_received'
  | 'application_review'
  | 'application_awaiting_payment'
  | 'application_completed'

export interface Profile {
  id: string
  full_name: string
  avatar_url: string | null
  phone: string | null
  email?: string | null
  role: UserRole
  is_active: boolean
  is_deleted?: boolean
  deleted_at?: string | null
  blocked_at?: string | null
  language: string
  created_at: string
  updated_at: string
  daily_commission?: number
  total_commission?: number
  commission_rate?: number
  clients_count?: number
  daily_clients_count?: number
  last_commission_date?: string
  welcome_until?: string | null
  commissions_by_date?: Record<string, { count: number; net_profit: number; commission: number; revenue: number; cost: number }>
}

export interface UserRoleMapping {
  uid: string
  profile_id: string
  email?: string | null
  role: UserRole
  is_active: boolean
  is_deleted?: boolean
  updated_at?: string
}

export interface Passenger {
  name: string
  passport?: string
  phone?: string
  ticket_number?: string
  seat?: string
}

export interface FlightDetails {
  iata_route?: string // Masalan: "TAS - DXB", "TAS - IST", "SKD - JED"
  flight_date?: string // Masalan: "2026-09-15"
  flight_time?: string // Masalan: "14:30"
  airline?: string // Masalan: "Uzbekistan Airways", "Flydubai", "Turkish Airlines"
  flight_number?: string // Masalan: "HY-101", "FZ-762"
  pnr?: string // Masalan: "ABC123" (Bron kodi)
  ticket_number?: string // Masalan: "250-1234567890"
  passenger_count?: number
  passengers?: Passenger[]
  departure_city?: string
  arrival_city?: string
  trip_type?: 'one_way' | 'round_trip'
  return_flight_date?: string
  return_flight_time?: string
}

export interface FlightTicket {
  id: string
  client_id?: string | null
  client_name: string
  client_phone?: string | null
  airline: string
  flight_number?: string | null
  iata_route: string
  departure_city?: string
  arrival_city?: string
  trip_type?: 'one_way' | 'round_trip'
  flight_date: string // YYYY-MM-DD
  flight_time?: string // HH:mm
  return_flight_date?: string | null
  return_flight_time?: string | null
  pnr?: string | null
  ticket_number?: string | null
  passenger_count: number
  passengers: Passenger[]
  price: number
  cost: number
  net_profit: number
  manager_id?: string | null
  manager_name?: string | null
  status: 'confirmed' | 'pending' | 'flown' | 'cancelled'
  notes?: string | null
  created_at: string
  updated_at: string
}

export interface SimDetails {
  operator?: string // Masalan: "STC", "Mobily", "Zain", "Ucell"
  phone_number?: string // Masalan: "+966 50 123 4567"
}

export type ApplicationWorkflowStage = 'created' | 'review' | 'awaiting_payment' | 'completed'

export interface Client {
  id: string
  first_name: string
  last_name: string
  company?: string | null
  phone?: string | null
  email?: string | null
  status: ClientStatus
  workflow_stage?: ApplicationWorkflowStage | null
  review_started_at?: string | null
  review_started_by?: string | null
  review_started_by_name?: string | null
  reviewed_at?: string | null
  reviewed_by?: string | null
  reviewed_by_name?: string | null
  service_type?: string | null
  service_cost?: number | null
  service_price?: number | null
  payment_status?: 'pending' | 'completed' | 'paid' | null
  payment_reference?: string | null
  cashier_id?: string | null
  confirmed_by?: string | null
  confirmed_by_name?: string | null
  cashier_confirmed_at?: string | null
  completed_at?: string | null
  end_time?: string | null
  assigned_to: string | null
  created_by: string
  notes: string | null
  tags: string[]
  amount: number | null
  deleted_at: string | null
  created_at: string
  updated_at: string
  creator_name?: string | null
  manager_name?: string | null
  manager_phone?: string | null
  assigned_profile?: Profile
  creator_profile?: Profile
  cashier_profile?: Profile
  flight_details?: FlightDetails | null
  sim_details?: SimDetails | null
  is_archived?: boolean | null
  archived_at?: string | null
  partition_block?: string | null
  net_profit?: number | null
  manager_commission_rate?: number | null
  manager_commission_amount?: number | null
  manager_commission_status?: string | null
}

export interface ClientNote {
  id: string
  client_id: string
  author_id: string
  manager_id?: string | null
  content: string
  note_type: string
  deleted_at: string | null
  created_at: string
  updated_at: string
  author?: Profile
}

export interface Document {
  id: string
  title: string
  description: string | null
  file_url: string | null
  file_type: string | null
  file_size: number | null
  owner_id: string
  folder_path: string
  is_public: boolean
  tags: string[]
  deleted_at: string | null
  created_at: string
  updated_at: string
  owner?: Profile
}

export interface DriveItem {
  id: string
  name: string
  item_type: DriveItemType
  parent_id: string | null
  file_url: string | null
  file_size: number | null
  mime_type: string | null
  uploaded_by: string
  version: number
  storage_path: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
  uploader?: Profile
}

export interface Task {
  id: string
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  deadline: string | null
  assigned_to: string | null
  created_by: string
  client_id: string | null
  tags: string[]
  deleted_at: string | null
  created_at: string
  updated_at: string
  assignee?: Profile
  creator?: Profile
  client?: Client
}

export interface Notification {
  id: string
  user_id: string
  recipient_manager_id?: string | null
  application_id?: string | null
  application_number?: string | null
  title: string
  body: string
  message?: string | null
  type: NotificationType
  is_read: boolean
  read_at?: string | null
  related_table: string | null
  related_id: string | null
  related_status?: ApplicationWorkflowStage | null
  event_id?: string | null
  created_at: string
}

export interface SmsLog {
  id: string
  recipient_phone: string
  message_body: string
  status: SmsStatus
  provider: string
  idempotency_key: string
  attempts: number
  last_attempt_at: string | null
  error_message: string | null
  client_id: string | null
  sent_by: string | null
  created_at: string
  updated_at: string
  client?: Client
}

export interface ActivityLog {
  id: string
  user_id: string | null
  manager_id?: string | null
  actor_id?: string | null
  actor_role?: string | null
  actor_name?: string | null
  action: string
  entity_type: string
  entity_id: string | null
  previous_status?: string | null
  new_status?: string | null
  description: string | null
  metadata: Record<string, unknown>
  created_at: string
  user?: Profile
}

export interface AuditLog {
  id: string
  table_name: string
  record_id: string | null
  action: string
  old_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  performed_by: string | null
  ip_address: string | null
  created_at: string
}

export interface UserPreferences {
  id: string
  user_id: string
  language: string
  theme: string
  notification_sms: boolean
  notification_push: boolean
  notification_email: boolean
  updated_at: string
}

export interface Setting {
  id: string
  key: string
  value: unknown
  category: string
  updated_by: string | null
  updated_at: string
}

export type PaymentType = 'cash' | 'card' | 'transfer' | 'other'
export type PaymentStatus = 'pending' | 'paid'

export interface ClientAttachment {
  id: string
  client_id: string
  uploaded_by: string
  manager_id?: string | null
  file_name: string
  file_url: string
  storage_path: string | null
  file_type: string | null
  file_size: number | null
  deleted_at: string | null
  created_at: string
  uploader?: Profile
}

export interface Payment {
  id: string
  client_id: string | null
  created_by: string
  manager_id?: string | null
  confirmed_by?: string | null
  confirmed_by_name?: string | null
  confirmed_at?: string | null
  amount: number
  payment_date: string
  description: string | null
  payment_type: PaymentType
  payment_status: PaymentStatus
  deleted_at: string | null
  created_at: string
  updated_at: string
  client?: Client
  creator?: Profile
}

export interface RevenueStats {
  daily: number
  weekly: number
  monthly: number
  daily_count: number
  weekly_count: number
  monthly_count: number
}

export interface DashboardStats {
  total_clients: number
  active_clients: number
  expiring_soon: number
  total_tasks: number
  pending_tasks: number
  overdue_tasks: number
  total_users: number
  sms_sent_today: number
}

export type ExpenseCategory =
  | 'rent'          // Ofis ijarasi
  | 'marketing'     // Reklama va marketing (Target, SMM, Banner)
  | 'utilities'     // Kommunal, internet, telefon
  | 'stationery'    // Kantselyariya, qog'oz, pechat
  | 'salary'        // Xodimlar maoshi
  | 'food'          // Choy, kofe, ofis ovqatlari
  | 'tax'           // Soliqlar va bank komissiyalari
  | 'other'         // Boshqa operatsion xarajatlar

export interface Expense {
  id: string
  title: string
  category: ExpenseCategory
  amount: number
  date: string // YYYY-MM-DD
  payment_method: PaymentType
  recipient?: string | null
  description?: string | null
  receipt_number?: string | null
  created_by?: string | null
  created_by_name?: string | null
  is_locked?: boolean         // Tizimda qotirilgan (muhrlangan)
  locked_by?: string | null   // Qotirgan shaxs ID (Super Admin)
  locked_by_name?: string | null
  locked_at?: string | null
  created_at: string
  updated_at?: string | null
}

export type PayoutType = 'commission' | 'advance' | 'monthly'

export interface ManagerPayout {
  id: string
  manager_id: string
  manager_name: string
  amount: number
  payout_type: PayoutType
  period?: string | null // e.g. "2026-10" or "2026-11"
  payment_method: PaymentType
  date: string // YYYY-MM-DD
  settled_dates?: string[]
  previous_balance?: number | null
  remaining_balance?: number | null
  notes?: string | null
  receipt_number: string
  created_by: string
  created_by_name: string
  created_at: string
}

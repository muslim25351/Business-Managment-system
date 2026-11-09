export type Role = 'ADMIN' | 'SALESPERSON';
export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'MOBILE_MONEY' | 'OTHER';
export type MovementType = 'INITIAL' | 'STOCK_IN' | 'SALE' | 'SALE_REVERSAL' | 'ADJUSTMENT';
export type ExpenseCategory = 'RENT' | 'ELECTRICITY' | 'TRANSPORTATION' | 'SALARIES' | 'MAINTENANCE' | 'OTHER';
export type Preset = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'custom';

export interface Paged<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  canApplyDiscount: boolean;
  maxDiscountPercent: string;
  lastLoginAt: string | null;
  createdAt: string;
  totalRevenue?: number;
  totalTransactions?: number;
}

export interface Settings {
  id: number;
  shopName: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  taxId: string | null;
  currency: string;
  timezone: string;
  receiptFooter: string;
  defaultMinStockLevel: number;
  adjustmentAlertThreshold: number;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  productCount: number;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  productCount: number;
  deliveries: number;
  totalPurchased: number;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  imageUrl: string | null;
  categoryId: string;
  category: { id: string; name: string } | null;
  sellingPrice: string;
  quantity: number;
  minStockLevel: number;
  stockStatus: StockStatus;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  // admin only
  purchasePrice?: string;
  supplierId?: string | null;
  supplier?: { id: string; name: string } | null;
  stockValue?: string;
}

export interface SaleItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  unitCost?: string;
  lineCost?: string;
}

export interface Sale {
  id: string;
  receiptNumber: number;
  receiptNo: string;
  status: 'COMPLETED' | 'REFUNDED';
  customerName: string | null;
  notes: string | null;
  subtotal: string;
  discountAmount: string;
  totalAmount: string;
  totalCost?: string;
  grossProfit?: string;
  paymentMethod: PaymentMethod | null;
  payments: { method: PaymentMethod; amount: string; reference: string | null }[];
  salesperson: { id: string; name: string };
  refundedAt: string | null;
  refundedBy: { id: string; name: string } | null;
  refundReason: string | null;
  createdAt: string;
  itemCount: number;
  items: SaleItem[];
  duplicate?: boolean;
}

export interface StockEntry {
  id: string;
  entryNumber: number;
  quantity: number;
  unitCost: string;
  totalCost: string;
  referenceNo: string | null;
  notes: string | null;
  receivedAt: string;
  product: { id: string; name: string; sku: string };
  supplier: { id: string; name: string } | null;
  receivedBy: { id: string; name: string };
}

export interface Movement {
  id: string;
  type: MovementType;
  quantityChange: number;
  balanceAfter: number;
  unitCost: string | null;
  reason: string | null;
  createdAt: string;
  product: { id: string; name: string; sku: string };
  performedBy: { id: string; name: string };
  sale: { id: string; receiptNumber: number } | null;
  stockEntry: { id: string; entryNumber: number; referenceNo: string | null } | null;
}

export interface InventoryRow {
  id: string;
  name: string;
  sku: string;
  category: string;
  initialStock: number;
  stockReceived: number;
  quantitySold: number;
  returned: number;
  adjustments: number;
  remaining: number;
  minStockLevel: number;
  status: StockStatus;
  purchasePrice: string;
  sellingPrice: string;
  stockValue: string;
  retailValue: string;
}

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: string;
  description: string | null;
  date: string;
  expenseDate: string;
  recordedBy: { id: string; name: string };
  createdAt: string;
}

export interface Notification {
  id: string;
  type: 'LOW_STOCK' | 'OUT_OF_STOCK' | 'SALE' | 'STOCK_IN' | 'ADJUSTMENT' | 'REFUND' | 'SYSTEM';
  title: string;
  message: string;
  productId: string | null;
  saleId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface SeriesPoint {
  date: string;
  transactions: number;
  itemsSold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
}

export interface FinancialSummary {
  transactions: number;
  itemsSold: number;
  grossSales: number;
  discounts: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  averageSale: number;
  refunds: { count: number; amount: number };
  expenses: number;
  expenseCount: number;
  netProfit: number;
}

export interface TopProduct {
  productId: string;
  name: string;
  sku: string;
  category?: string;
  quantity: number;
  revenue: number;
  cogs?: number;
  grossProfit?: number;
}

export interface SalespersonPerf {
  userId: string;
  name: string;
  role: Role;
  isActive: boolean;
  transactions: number;
  itemsSold: number;
  revenue: number;
  discounts: number;
  grossProfit: number;
  averageSale: number;
}

export interface RangeInfo {
  preset: Preset;
  from: string;
  to: string;
  timezone: string;
  granularity: 'day' | 'month';
}

export interface ReportSummary {
  range: RangeInfo;
  current: FinancialSummary;
  previous: FinancialSummary;
  comparison: Record<string, number | null>;
  series: SeriesPoint[];
  topProducts: TopProduct[];
  salespeople: SalespersonPerf[];
  paymentMethods: { method: PaymentMethod; amount: number; count: number }[];
  expensesByCategory: { category: ExpenseCategory; amount: number }[];
}

export interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  details: unknown;
  ipAddress: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string } | null;
}

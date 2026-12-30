export type Screen = "splash" | "login" | "register" | "home" | "calculator" | "files" | "history" | "admin";
export type Role = "User" | "Admin";
 
export interface HistoryEntry {
  id: number;
  can_download_report?: boolean;
  created_at: string;
  annualincome: number;
  calculated_old_tax: number;
  calculated_new_tax: number;
  recommendation: string;
  tax_snapshot?: { usedVariables: { hraExemption: number; investments: number; otherDeductions: number } } | null;
  savings: number;
}
export interface Receipt {
  id: number;
  vendor: string;
  amount: number;
  currency: string;
  receipt_date: string;
  category: string;
  file_path: string;
  file_type: string;
  created_at: string;
  is_flagged: boolean;
  anomaly_reasons: string[];
}

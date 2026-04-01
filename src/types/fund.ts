export interface Fund {
  id: number;
  code: string;
  name: string;
  type: string | null;
  company: string | null;
  manager: string | null;
  nav: number | null;
  acc_nav: number | null;
  nav_date: string | null;
  created_at: string | null;
  updated_at: string | null;
}

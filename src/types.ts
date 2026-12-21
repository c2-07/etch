export interface User {
  id: string;
  name: string;
  email: string;
  has_password?: boolean;
  is_guest?: boolean;
  created_at: string;
}

export interface UserStats {
  totalEntries: number;
  pinnedCount: number;
  totalIncidents: number;
}

export interface Incident {
  id: string;
  entry_id: string;
  title: string;
  story: string;
  happened_on: string;
  is_origin: boolean;
  created_at: string;
}

export interface Entry {
  id: string;
  user_id: string;
  statement: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  incidents: Incident[];
}

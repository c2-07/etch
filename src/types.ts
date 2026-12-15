export type Category = 'principle' | 'habit' | 'boundary' | 'lesson';

export interface User {
  id: string;
  name: string;
  email: string;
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
  category: Category | null;
  is_pinned: boolean;
  is_public: boolean;
  author_alias: string | null;
  adopted_from_id: string | null;
  created_at: string;
  updated_at: string;
  incidents: Incident[];
  // Commons-only helpers
  is_mine?: boolean;
  already_adopted?: boolean;
}

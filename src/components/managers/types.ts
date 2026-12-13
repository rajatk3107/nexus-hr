export interface ManagerOption {
  userId: string;
  name: string;
  email: string;
}

export interface TeamEmployee {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  manager?: { userId: string; name: string; active: boolean } | null;
}

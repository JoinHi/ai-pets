// 前端 API 客户端。登录令牌只存在本地浏览器。

const TOKEN_KEY = 'pets_token';

export const auth = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set(token: string) { localStorage.setItem(TOKEN_KEY, token); },
  clear() { localStorage.removeItem(TOKEN_KEY); },
};

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown, raw?: { data: Blob; type: string }): Promise<T> {
  const headers: Record<string, string> = {};
  if (auth.token) headers.authorization = `Bearer ${auth.token}`;
  let payload: BodyInit | undefined;
  if (raw) { headers['content-type'] = raw.type; payload = raw.data; }
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(path, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `请求失败（${res.status}）`);
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, body?: unknown) => request<T>('POST', p, body ?? {}),
  put: <T>(p: string, body?: unknown) => request<T>('PUT', p, body),
  patch: <T>(p: string, body?: unknown) => request<T>('PATCH', p, body),
  del: <T>(p: string) => request<T>('DELETE', p),
  upload: (blob: Blob, kind: 'pixel' | 'detail') =>
    request<{ url: string }>('POST', `/api/uploads?kind=${kind}`, undefined, { data: blob, type: blob.type }),
};

// ───── 接口返回的数据形状 ─────

export interface Pet {
  pet_id: string;
  name: string;
  personality: string;
  catchphrase: string;
  hidden_obsession: string;
  pixel_icon_url: string | null;
  detail_image_url: string | null;
  status: 'home' | 'wandering';
  placement?: { pos_x: number; pos_y: number; z_index: number } | null;
}

export interface Me {
  uid: string;
  nickname: string;
  food_grains: number;
  reputation: number;
  pet: Pet | null;
  unread: number;
}

export interface Item {
  item_id: string;
  owner_uid: string;
  creator_uid: string;
  name: string;
  description: string;
  wish_text: string | null;
  pixel_icon_url: string | null;
  detail_image_url: string | null;
  is_treasured: number;
  trade_count: number;
  status: 'room' | 'backpack' | 'drift_pool';
  pos_x: number | null;
  pos_y: number | null;
  z_index: number | null;
}

export interface Secret {
  secret_id: string;
  current_text: string;
  generation: number;
  status: 'home' | 'carried';
  parent_secret_id: string | null;
  created_at: number;
}

export interface Outing {
  outing_id: string;
  encounter_id: string | null;
  status: 'waiting' | 'in_encounter' | 'returned';
  mode: 'pair' | 'solo';
  started_at: number;
  return_at: number | null;
  progress: { done: number; total: number; encounter_status: string } | null;
}

export interface Room {
  pet: Pet | null;
  items: Item[];
  secrets: Secret[];
  outing: Outing | null;
}

export interface Transfer {
  created_at: number;
  new_lore: string | null;
  item_voice: string | null;
  from_nickname: string | null;
  to_nickname: string | null;
  from_pet: string | null;
  to_pet: string | null;
  location_name: string | null;
}

export interface ItemDetail extends Item {
  creator_nickname: string;
  owner_nickname: string;
  transfers: Transfer[];
  sightings: { note: string; created_at: number; pet_name: string }[];
}

export interface EncounterBrief {
  encounter_id: string;
  title: string;
  kind: 'pair' | 'solo';
  location: string;
  hook: string;
  finished_at: number;
  side?: string;
  rated?: boolean;
}

export interface Notification {
  notif_id: number;
  kind: 'pet_returned' | 'item_moved' | 'preview_ready' | 'pet_lost';
  payload: Record<string, any>;
  read: boolean;
  created_at: number;
}

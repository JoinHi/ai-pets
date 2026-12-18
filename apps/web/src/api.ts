// 前端 API 客户端。登录会话使用 HttpOnly Cookie，每次请求自动附带当前语言 X-Lang。

import type { FootprintSticker, Lang, OutingRelation, RoomVisibility, SoloReason } from '@pets/shared';

const TOKEN_KEY = 'pets_token';
let currentLang: Lang = 'zh';

export function setApiLang(lang: Lang) {
  currentLang = lang;
}

export interface LoginStatus {
  signedIn: boolean;
  linked: boolean;
  linuxdo: boolean;
  development: boolean;
  keySignup: boolean;
  pending: boolean;
  inviteRequired: boolean;
  waiting: boolean;
  siteKey: string | null;
  mode: 'closed' | 'invite' | 'limited' | 'waitlist' | 'open';
  reason: 'closed' | 'daily' | 'full' | 'waitlist' | null;
}

export const auth = {
  get oldKey() { return localStorage.getItem(TOKEN_KEY); },
  clearOldKey() { localStorage.removeItem(TOKEN_KEY); },
  status: () => api.get<LoginStatus>('/api/auth/status'),
  async start(link: boolean) {
    const { url } = await api.post<{ url: string }>('/api/auth/linuxdo/start', { link });
    location.assign(url);
  },
  async logout() {
    await api.post('/api/auth/logout');
    location.replace('/');
  },
};

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown, raw?: { data: Blob; type: string }): Promise<T> {
  const headers: Record<string, string> = { 'x-lang': currentLang, 'x-pets': '1' };
  let payload: BodyInit | undefined;
  if (raw) { headers['content-type'] = raw.type; payload = raw.data; }
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(path, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback = currentLang === 'en' ? `Request failed (${res.status})` : `请求失败（${res.status}）`;
    throw new ApiError(res.status, (data as { error?: string }).error ?? fallback);
  }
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
  voice_notes?: string[];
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
  house_code: string | null;
  room_visibility: RoomVisibility;
  allow_guest_outing: boolean;
  pet: Pet | null;
  unread: number;
  pending_friends: number;
  pending_invites: number;
  /** 这次请求刚发了今天的口粮。 */
  ration_arrived: boolean;
  /** 存粮不够出门，而街坊粮仓现在能领。 */
  pantry_ready: boolean;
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
  lang?: Lang;
  started_at: number;
  return_at: number | null;
  pool_entered_at?: number | null;
  target_pet_id?: string | null;
  target_pet_name?: string | null;
  target_mode?: 'invite_wait' | 'invite_paired' | 'guest' | null;
  target_deadline_at?: number | null;
  fallback_to_public?: boolean;
  free_recall?: boolean;
  invite_id?: string | null;
  encounter_kind?: 'pair' | 'solo' | null;
  encounter_relation?: OutingRelation | null;
  encounter_npc_name?: string | null;
  encounter_location_name?: string | null;
  outline_ready?: boolean;
  live_hook?: string | null;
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
  lang?: Lang;
  bilingual_mode?: boolean;
  outing_relation?: OutingRelation;
  solo_reason?: SoloReason | null;
  guest_mode?: boolean;
  is_reunion?: boolean;
  partner_name?: string | null;
  npc_name?: string | null;
  story_seed_title?: string | null;
  has_previous_episode?: boolean;
  location: string;
  hook: string;
  finished_at: number;
  side?: string;
  rated?: boolean;
}

export interface Notification {
  notif_id: number;
  kind:
    | 'pet_returned'
    | 'item_moved'
    | 'preview_ready'
    | 'draft_paid'
    | 'pet_lost'
    | 'friend_request'
    | 'friend_accepted'
    | 'outing_invite'
    | 'invite_accepted'
    | 'invite_fallback'
    | 'partner_recalled'
    | 'guest_outing_done'
    | 'room_footprint';
  payload: Record<string, any>;
  read: boolean;
  created_at: number;
}

export type FriendshipRelation =
  | 'self'
  | 'friends'
  | 'pending_out'
  | 'pending_in'
  | 'blocked_by_me'
  | 'none';

export interface FriendEntry {
  uid: string;
  nickname: string;
  house_code: string | null;
  room_visibility: RoomVisibility;
  allow_guest_outing: boolean;
  can_visit: boolean;
  pet: {
    pet_id: string;
    name: string;
    pixel_icon_url: string | null;
    catchphrase: string;
    status: 'home' | 'wandering';
    waiting_public: boolean;
  } | null;
  relationship: {
    type: string;
    encounter_count: number;
    intimacy: number;
    tension: number;
    last_encounter_id: string | null;
  } | null;
  pair_outings_today: number;
  guest_received_today: number;
  since: number;
}

export interface AcquaintanceEntry {
  uid: string;
  nickname: string;
  pet_id: string;
  pet_name: string;
  pixel_icon_url: string | null;
  relationship: {
    type: string;
    encounter_count: number;
    last_encounter_id: string | null;
  };
  friendship: 'none' | 'pending_out' | 'pending_in';
  can_visit: boolean;
}

export interface FriendRequestItem {
  uid: string;
  nickname: string;
  house_code: string | null;
  pet_name: string | null;
  pixel_icon_url: string | null;
  source_encounter_id?: string | null;
  created_at: number;
}

export interface OutingInviteItem {
  invite_id: string;
  from_uid: string;
  from_nickname: string;
  from_pet_id: string;
  from_pet_name: string;
  from_pet_icon: string | null;
  note: string | null;
  expires_at: number;
  created_at: number;
}

export interface FootprintItem {
  footprint_id: string;
  visitor_uid: string;
  visitor_nickname: string;
  visitor_pet_name: string | null;
  visitor_pet_icon: string | null;
  sticker: FootprintSticker;
  created_at: number;
}

export interface FriendsPayload {
  house_code: string;
  room_visibility: RoomVisibility;
  allow_guest_outing: boolean;
  friends: FriendEntry[];
  acquaintances: AcquaintanceEntry[];
  incoming_requests: FriendRequestItem[];
  outgoing_requests: FriendRequestItem[];
  incoming_invites: OutingInviteItem[];
  outgoing_invite: {
    invite_id: string;
    to_uid: string;
    to_nickname: string;
    to_pet_id: string;
    to_pet_name: string;
    note: string | null;
    fallback_to_public: number;
    expires_at: number;
    created_at: number;
  } | null;
  recent_footprints: FootprintItem[];
  blocked: { uid: string; nickname: string; pet_name: string | null; created_at: number }[];
}

export interface HouseLookupResult {
  uid: string;
  nickname: string;
  house_code: string;
  pet: { pet_id: string; name: string; pixel_icon_url: string | null; catchphrase: string } | null;
  relation: FriendshipRelation;
}

export interface VisitRoomPayload {
  host: {
    uid: string;
    nickname: string;
    house_code: string | null;
    room_visibility: RoomVisibility;
    allow_guest_outing: boolean;
  };
  friendship: FriendshipRelation;
  pet_relationship: { type: string; encounter_count: number; intimacy: number; tension: number } | null;
  room: {
    pet: Omit<Pet, 'hidden_obsession'> | null;
    items: Item[];
    outing: { status: Outing['status']; mode: Outing['mode'] } | null;
  };
  footprints: FootprintItem[];
  can_leave_footprint: boolean;
  my_footprint_today: FootprintSticker | null;
}

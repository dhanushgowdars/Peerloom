// The parts of docs/api/openapi.json that this interface reads. What docs/COMPLETE_SCOPE.md added
// is in contracts.ts, and the new fields of older types are here. They are optional until the
// server sends them everywhere.
import type { Guest, ReasonCode2, Relationship, SessionKind } from "./contracts";

/** A person. `portrait` is the key of a drawing, such as "peeps-07", or null for initials. */
export type Ref = { id: string; display_name: string; portrait?: string | null };
export type SkillRef = { id: string; name: string };
export type Role = "member" | "organiser";
export type User = {
  id: string;
  display_name: string;
  email: string;
  time_zone: string;
  is_sample: boolean;
  portrait?: string | null;
};
/** `guest` is set for someone who tries Peerloom in a private copy of the sample. */
export type SignedIn = { user: User; csrf_token: string; guest?: Guest | null };
export type Space = {
  id: string;
  name: string;
  time_zone: string;
  is_sample: boolean;
  /** A pair is private to two people. It has no invites, roles or organiser. */
  kind?: "group" | "pair";
  my_membership_id: string;
  my_role: Role;
};
export type Member = Ref & { role: Role };
export type Direction = "teach" | "learn";
export type HeldSkill = {
  /** `shared` is false for a skill that only this community has. */
  skill: SkillRef & { area: string; shared?: boolean };
  direction: Direction;
  level: number;
  target_level: number | null;
  open_to_requests: boolean;
  /** Willing to learn this together with someone at a similar level. */
  study_together?: boolean;
};
export type MySkill = HeldSkill & { id: string };
export type Goal = {
  id: string;
  text: string;
  skill: SkillRef;
  target_date: string | null;
  status: "active" | "achieved" | "dropped";
};
export type Slot = { weekday: number; start: string; end: string };
export type Week = { slots: Slot[]; time_zone: string };
export type Reason = {
  code:
    | "teaches_skill"
    | "related_skill"
    | "level_above"
    | "serves_goal"
    | "shared_time"
    | "can_swap"
    | "no_shared_time"
    | ReasonCode2;
  skills: SkillRef[];
  levels: number | null;
  goals: string[];
  times: (Slot & { minutes: number })[];
  languages?: string[];
  interests?: string[];
};
export type Suggestion = {
  person: Ref;
  wanted: SkillRef;
  taught: SkillRef;
  related: boolean;
  /** Left out by the answers of Phase 4, which hold helpers only. */
  relationship?: Exclude<Relationship, "exchange">;
  exchange?: boolean;
  reasons: Reason[];
  warnings: Reason[];
};
export type Gap = {
  skill: SkillRef;
  teachers: number;
  closed: number;
  not_above: number;
  full: number;
};
export type Suggestions = {
  items: Suggestion[];
  total: number;
  gaps: Gap[];
  hints: ("add_skills_to_learn" | "add_free_time")[];
  hidden_by_language?: number;
  time_zone: string;
};
export type Lens = "help_me" | "help_others" | "completed";
export type Link = {
  kind: "teaches" | "wants" | "related" | "needed_first" | "learned";
  source: string;
  target: string;
};
export type Graph = {
  me: Ref;
  people: Ref[];
  people_total: number;
  skills: SkillRef[];
  links: Link[];
  connections: { person_id: string; skill_id: string; state: string; i_teach: boolean }[];
};
export type Path = { connected: boolean; nodes: (Ref | SkillRef)[]; links: Link[] };
export type WhatIf = {
  skill: SkillRef;
  can_help: Ref[];
  new_swaps: Ref[];
  ended_swaps: Ref[];
};
export type AskStatus = "pending" | "accepted" | "declined" | "withdrawn" | "expired";
export type Request = {
  id: string;
  kind?: SessionKind;
  sender: Ref;
  recipient: Ref;
  teacher_id: string;
  skill: SkillRef;
  starts_at: string;
  ends_at: string;
  expires_at: string;
  message: string | null;
  status: AskStatus;
  previous_id: string | null;
  swap_id: string | null;
};
export type SessionStatus = "confirmed" | "completed" | "cancelled" | "not_held" | "unconfirmed";
export type Session = {
  id: string;
  kind?: SessionKind;
  skill: SkillRef;
  teacher: Ref;
  learners: Ref[];
  i_teach: boolean;
  starts_at: string;
  ends_at: string;
  seat_count: number;
  status: SessionStatus;
  version: number;
  agenda: string | null;
  notes: string | null;
  meeting_link: string | null;
  other_half: { session_id: string; status: SessionStatus; decision_needed: boolean } | null;
  answers: { person_id: string; happened: boolean }[];
  answers_conflict: boolean;
  my_reflection: { happened: boolean; note: string | null; new_level: number | null } | null;
  answer_by: string;
};
export type Cancel = {
  version: number;
  session_ends: boolean;
  affected: Ref[];
  other_half_continues: boolean;
};
export type OpenSession = {
  id: string;
  kind?: SessionKind;
  skill: SkillRef;
  teacher: Ref;
  starts_at: string;
  ends_at: string;
  seats_free: number;
};
export type Replacement = {
  kind: "person" | "open_session";
  person: Ref;
  session_id: string | null;
  starts_at: string;
  ends_at: string;
  time_changes: boolean;
  reasons: Reason[];
};
export type Waiting = {
  to_answer: number;
  to_confirm: number;
  to_decide: number;
  cancelled_on_you: number;
};
export type Leaving = {
  sessions_cancelled: number;
  seats_given_up: number;
  people_affected: number;
  requests_closed: number;
};
export type Deletion = Leaving & {
  needs_organiser: SkillRef[];
  spaces_closed: SkillRef[];
  spaces_left: SkillRef[];
};
export type Invite = { id: string; expires_at: string; max_uses: number; use_count: number };

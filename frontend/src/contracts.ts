// What the server answers for everything added by docs/COMPLETE_SCOPE.md.
//
// This file was agreed before the code was written, so that both sides could be built at the
// same time. Paths are below /api/v1. "S" is /spaces/{space_id}, which can also be a pair.
import type { Direction, Goal, Ref, SkillRef, Slot } from "./types";

// --- Lists that never depend on a person: GET /lists (public) ------------------------------
export type Named = { code: string; name: string };
export type Lists = {
  departments: Named[]; // "cse", "ise", "aiml", "data_science", "cyber", "iot", "cloud", "it", "mca", "bca", "ece", "other"
  languages: Named[]; // ISO 639-1 codes
  countries: Named[]; // ISO 3166-1 alpha-2 codes
  interests: Named[];
  study_styles: Named[]; // "videos", "reading", "exercises", "projects", "discussion"
  portraits: string[]; // "peeps-01" … "peeps-24"
  usual_times: Named[]; // "0_morning" … "6_night": Monday is 0; morning 6-12, afternoon 12-17, evening 17-22, night 22-24
};

// --- About me: GET and PUT /me/learner-profile. PUT replaces it all. -----------------------
export type Comfort = "conversational" | "comfortable" | "fluent";
export type Spoken = { code: string; comfort: Comfort };
export type Institution = { id: string; name: string; city: string | null; country_code: string };
// GET /institutions?query=  → { items: Institution[] }   (at most 10)
// POST /institutions {name, city?, country_code} → Institution   (returns the same one if it exists)
export type LearnerProfile = {
  institution: Institution | null; // PUT sends institution_id instead
  department: string | null;
  semester: number | null; // 1 to 12
  country_code: string | null;
  city: string | null;
  languages: Spoken[]; // at most 8
  resource_language: string | null;
  interests: string[]; // at most 10
  study_styles: string[];
  meeting_preference: "online" | "in_person" | null;
  only_shared_language: boolean;
  show_in_communities: boolean; // true: members of my communities see the fields above
  portrait: string | null; // stored with the account, so it is in every Ref
};
// GET S/members/{id} gains `about: About | null` (null when hidden or empty).
export type About = Pick<
  LearnerProfile,
  "department" | "semester" | "country_code" | "city" | "languages" | "interests" | "meeting_preference"
> & { institution: string | null; time_zone: string };
// GET and PATCH S/me gain `preferred_relationship: Relationship | null`.
export type Relationship = "mentor" | "together" | "exchange";

// --- Suggestions: GET S/suggestions?relationship=any|mentor|together|exchange --------------
// Without the parameter the answer is the same as in Phase 4 (helpers only).
// `any` follows the caller's preferred_relationship and mixes both kinds.
export type ReasonCode2 =
  | "both_learning" // skills: the shared one
  | "same_level" // levels: their level
  | "near_level" // levels: their level, one apart
  | "same_target"
  | "shared_language" // languages
  | "partly_shared_language" // languages, at least one of us is only conversational. Is in `warnings`.
  | "no_shared_language" // in `warnings`
  | "language_not_listed" // in `warnings`
  | "shared_interest" // interests
  | "same_department"
  | "same_institution";
// Every Reason gains:  languages: string[]; interests: string[];
// Every Suggestion gains:  relationship: "mentor" | "together"; exchange: boolean;
//   For "together": taught = wanted, related = false, reasons never contain teaches_skill.
// Suggestions gains:  hidden_by_language: number;

// --- Learning together ---------------------------------------------------------------------
// MySkill and HeldSkill have `study_together: boolean`. POST and PATCH S/me/skills accept it.
// POST S/requests accepts `kind: "teach" | "together"`. With "together", both must learn the
//   skill with study_together on (else 409 not_together). In a pair it is enough that both
//   learn it. The answer's teacher_id is then the person asked, as host.
// POST S/requests, S/swaps and counter work as before. Request, Session, OpenSession have `kind`.
// In a together session both may send `new_level`, and `i_teach` is false for both.
export type SessionKind = "teach" | "together";

// --- Discovery beyond a community ------------------------------------------------------------
export type PublishedSkill = {
  skill: SkillRef; // PUT sends skill_id
  direction: Direction;
  level: number;
  target_level: number | null;
  study_together: boolean;
};
// GET /me/discovery → Discovery;  PUT /me/discovery → Discovery;  DELETE → 204
export type Discovery = {
  on: boolean; // not in PUT. While off, GET answers empty defaults with the display name.
  available: boolean; // not in PUT. false: this server does not offer discovery (403 discovery_off).
  public_name: string;
  show: { languages: boolean; country: boolean; city: boolean; institution: boolean; department: boolean };
  usual_times: string[]; // codes from Lists.usual_times
  skills: PublishedSkill[]; // 1 to 20, shared skills only
};
export type Scope = "worldwide" | "country" | "city" | "institution" | "department";
// GET /discover?scope=&relationship=&skill_id=&language=&page=  (page 1 to 5, 20 for each)
//   A scope or language filter needs that field shown on my own side too: 409 show_first.
//   Not opted in: 403 discovery_closed.
export type Found = {
  items: FoundPerson[];
  pool_limited: boolean; // "From a selection of people"
  more: boolean;
  wider: Scope | null; // when empty: a wider scope that has people
  time_zone: string;
};
export type FoundPerson = {
  person: Ref; // id is the public id
  relationship: "mentor" | "together" | "can_help"; // can_help: I could teach them
  exchange: boolean;
  wanted: SkillRef;
  reasons: unknown[]; // Reason[], times are rough
  warnings: unknown[]; // Reason[]
  local_time_difference: number | null; // minutes ahead of me; null unless country or city is shown
  country_code: string | null;
};
// GET /discover/{public_id} → PublicPerson
export type PublicPerson = {
  person: Ref;
  skills: PublishedSkill[];
  languages: Spoken[] | null; // null: not shown
  country_code: string | null;
  city: string | null;
  institution: string | null; // label it "not checked"
  department: string | null;
  usual_times: string[];
  contact: Contact | null; // ours, if one is waiting or was accepted
};
export type ContactKind = "learn_from" | "teach" | "together";
// POST /contacts {to: public_id, skill_id, kind} → Contact.  No free text.
// GET /contacts → {items: Contact[]}
// POST /contacts/{id}/accept → Contact (with space_id);  /decline;  /withdraw
export type Contact = {
  id: string;
  i_sent: boolean;
  person: Ref; // public name until accepted
  skill: SkillRef;
  kind: ContactKind;
  status: "pending" | "accepted" | "declined" | "withdrawn" | "expired" | "closed";
  expires_at: string;
  space_id: string | null; // the pair
};
// GET /pairs → {items: Pair[]}.  A pair is left with the existing DELETE S/members/{mine}.
// GET /spaces never lists pairs. Every S route works in one, except invites, roles and organiser.
export type Pair = {
  space_id: string;
  my_membership_id: string;
  partner: Ref; // membership id in the pair
  since: string;
  ended: boolean; // read-only from now on
};
// POST /blocks {space_id, membership_id} or {public_id} → 204.   GET /blocks → {items:[{id, name}]}
// DELETE /blocks/{id} → 204
// POST /reports {space_id, membership_id} or {public_id}, reason, detail?, also_block → 204
export type ReportReason = "harassment" | "unsafe_link" | "pretending" | "spam" | "other";

// --- Resources -----------------------------------------------------------------------------
export type Resource = {
  id: string;
  title: string;
  publisher: string;
  url: string; // https. Open with rel="noopener noreferrer".
  kind: "video" | "playlist" | "course" | "article" | "reference" | "exercises";
  skill: SkillRef;
  level_from: number;
  level_to: number;
  language: string;
  checked_on: string;
  saved: boolean;
  finished: boolean; // "You said you finished it"
};
// GET /resources?skill_id=&level=&language=&saved=true → {items: Resource[]; search_url: string|null}
//   search_url: a YouTube search for the skill, level and language. Label it "Web search, not reviewed".
// PUT /resources/{id}/mark {saved, finished} → Resource
export type PathStep = { position: number; title: string; do_together: string; resource: Resource };
export type LearningPath = { path: string; title: string; skill: SkillRef; steps: PathStep[] };
// GET /paths → {items: LearningPath[]}
// GET and PUT S/sessions/{id}/resources   PUT {resource_ids: string[]} (at most 10) → {items: Resource[]}

// --- Activity ------------------------------------------------------------------------------
export type ActivityKind =
  | "profile" | "log" | "resource" | "goal" | "learned" | "taught" | "together" | "swap";
// GET /me/progress → Progress
export type Progress = {
  xp: number;
  rank: { number: number; from: number; next: number | null }; // 1 to 8
  xp_today: number;
  daily_limit: number;
  today: string; // my own date
  streak: { current: number; longest: number; active_today: boolean; grace_left: boolean };
  days: { day: string; xp: number; kinds: ActivityKind[] }[]; // active days of the last 26 weeks
  recent: { day: string; kind: ActivityKind; points: number; skill: SkillRef | null }[]; // at most 20
  achievements: { code: AchievementCode; done: number; needed: number; earned_on: string | null }[];
  log: LogEntry | null; // today's
};
export type AchievementCode =
  | "first_session" | "first_taught" | "exchange" | "together" | "streak_7" | "steady_4_weeks"
  | "partners_3" | "contributor";
// PUT /me/learning-log/{date} {minutes, skill_id?, note?} → LogEntry   (today or yesterday only)
export type LogEntry = { day: string; minutes: number; skill: SkillRef | null; note: string | null };
// GET S/leaderboard → Leaderboard;  PUT S/leaderboard/me {joined: boolean} → Leaderboard
export type Leaderboard = {
  joined: boolean;
  week_start: string;
  shown: boolean; // false until enough people take part
  needed: number; // 5
  top: { place: number; person: Ref; xp: number }[];
  me: { place: number; xp: number } | null;
};
// GET /me/notifications → {items: Notice[]; unread: number};  POST /me/notifications/read {ids?} → 204
export type Notice = {
  id: string;
  kind:
    | "request_received" | "request_accepted" | "request_declined"
    | "session_cancelled" | "seat_taken" | "please_confirm" | "session_completed"
    | "contact_received" | "contact_accepted" | "achievement";
  space_id: string | null;
  subject_id: string | null; // request, session or contact
  person: Ref | null;
  skill: SkillRef | null;
  achievement: AchievementCode | null;
  read: boolean;
  created_at: string;
};

// --- Guests --------------------------------------------------------------------------------
export type ScenarioCode = "beginner" | "mentor" | "exchange" | "two_beginners" | "international" | "helper";
export type Scenario = { code: ScenarioCode; title: string; summary: string };
// GET /demo/scenarios → {available: boolean; guests_only: boolean; items: Scenario[]}   (public)
// GET /demo/profile?scenario=&variant=&time_zone= → GuestProfile   (public; variant 0, 1, 2 …)
export type GuestProfile = {
  scenario: ScenarioCode;
  variant: number;
  name: string;
  portrait: string | null;
  time_zone: string;
  about: Omit<LearnerProfile, "institution" | "portrait"> & { institution_name: string | null };
  skills: { skill: SkillRef; direction: Direction; level: number; target_level: number | null; study_together: boolean }[];
  goals: { text: Goal["text"]; skill: SkillRef }[];
  week: Slot[];
};
// POST /auth/guest GuestProfile (may be edited) → GuestEntered.   503 demo_full, 429 too_many_attempts
// POST /demo/reset → GuestEntered   (same profile, new copy)
export type GuestEntered = {
  user: unknown; // User
  csrf_token: string;
  space_id: string;
  partner: Ref | null; // who the scenario is about, in this space (or a public id for "international")
};
// GET /me gains `guest: Guest | null`
export type Guest = { scenario: ScenarioCode; space_id: string; expires_at: string };
// POST /demo/answer {what: "request" | "swap" | "contact" | "session", id} → 204
//   The invented person accepts, or confirms that the session took place.
//   Label the button "Demo: let Chen answer". 403 not_a_guest for real accounts.

// --- Videos that YouTube's own API found (D87, D88) -------------------------------------------
// Nobody reviewed these. Never mix them with the checked lessons, never change their words or
// order, and show /youtube.svg (at least 12px high, linked to YouTube) beside them.
// GET /videos/search?q=&level=&kind=&language= → FoundVideos.  q: 2 to 80 characters.
//   Always 200, also without a key or when today's searches are used up: `state` says so.
//   Ask only when the person presses Search, never while they type.
// GET /videos/ideas → {items: VideoIdea[]}  from my skills and goals. Never asks YouTube.
// GET /videos/mine → {items: Video[]}  saved or finished
// PUT /videos/{id}/mark {saved, finished} → Video.  Finishing one gives no XP.
// GET, PUT S/sessions/{id}/videos {video_ids} → {items: Video[]}  at most 10
export type VideoLevel = "beginner" | "intermediate" | "advanced";
export type Video = {
  id: string;
  kind: "video" | "playlist";
  url: string; // on www.youtube.com
  // All null once YouTube's details had to be cleared after 30 days. Then link to `url` only.
  title: string | null;
  channel: string | null;
  thumbnail_url: string | null; // on i.ytimg.com
  published_at: string | null;
  seconds: number | null;
  videos_inside: number | null;
  language: string | null; // only when the channel stated it
  saved: boolean;
  finished: boolean; // only what the person said
};
export type FoundVideos = {
  state:
    | "ok" // also when nothing was found
    | "off" // this server has no key
    | "used_up" // today's searches of the whole server are used up
    | "wait" // this person, or all guests together, searched often enough for now
    | "unavailable"; // YouTube did not answer
  items: Video[]; // in the order of YouTube
  read_at: string | null; // when YouTube was asked. Others may have searched the same before.
  again_at: string | null; // with used_up and wait
  search_url: string; // the same search on YouTube itself. Always works.
};
export type VideoIdea = { words: string; level: VideoLevel; because: string };

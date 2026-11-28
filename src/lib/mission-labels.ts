// Shared daily-mission task-type maps + label helper. Client-safe (no imports),
// so both the mission page and the feed rail widget can label items identically.

/**
 * THE list of daily-mission item types.
 *
 * It was copy-pasted into four places — two Zod enums, the admin client's own
 * `TASK_TYPES` const, and a cast list in the admin page — and the copies had
 * already drifted: the admin page's was missing all five `SOCIAL_*` values.
 * The schema comment on `DailyMissionItem.taskType` listed a fifth version.
 * Everything now derives from here, the way `EVENT_ACTION_TYPES` works for
 * events.
 *
 * Adding a type means: add it here, give it a route + label below, and teach
 * `buildDailyProgress` (src/lib/daily-mission-progress.ts) how to count it.
 * A type with no counter silently never completes.
 */
export const MISSION_TASK_TYPES = [
  // Task-submission backed (counted from TaskSubmission)
  "ARTICLE",
  "VIDEO",
  "QUIZ",
  "SURVEY",
  "SOCIAL",
  "PROXY",
  "OFFERWALL",
  "APPINSTALL",
  "VISIT",
  "BOARD",
  "MANUAL",
  "CUSTOM",
  // Any task-submission type at all (one bucket, the sum of the above minus BOARD)
  "ANY_TASK",
  // Feed engagement (counted from SocialActionLog, admin-gated)
  "SOCIAL_LIKE",
  "SOCIAL_COMMENT",
  "SOCIAL_POST",
  "SOCIAL_SHARE",
  "SOCIAL_VOTE",
  // Platform activity (counted from their own tables)
  "LOTTERY_TICKET",
  "GAME_PLAY",
  "REFERRAL_SIGNUP",
  "COURSE_LESSON",
  "MARKETPLACE_PURCHASE",
  "DAILY_CHECKIN",
  "REFERRAL_ACTIVE",
  "QUIZ_GAME",
  "FOLLOW_USER",
] as const;

export type MissionTaskType = (typeof MISSION_TASK_TYPES)[number];

/** Where a mission task type sends the user to make progress. */
export const TYPE_TO_ROUTE: Record<string, string> = {
  ARTICLE: "/article-tasks",
  VIDEO: "/video-tasks",
  QUIZ: "/quiz-tasks",
  // /survey-tasks, not /quiz-tasks: a "complete a survey" mission sent people
  // to the quiz list, where the survey they were asked for was not.
  SURVEY: "/survey-tasks",
  SOCIAL: "/social-tasks",
  PROXY: "/proxy-tasks",
  OFFERWALL: "/earn#offerwall",
  APPINSTALL: "/tasks",
  VISIT: "/visit-tasks",
  BOARD: "/board-tasks",
  MANUAL: "/custom-tasks",
  CUSTOM: "/custom-tasks",
  ANY_TASK: "/tasks",
  // Social-feed engagement goals → the feed
  SOCIAL_LIKE: "/social",
  SOCIAL_COMMENT: "/social",
  SOCIAL_POST: "/social",
  SOCIAL_SHARE: "/social",
  SOCIAL_VOTE: "/social",
  // Platform activity
  LOTTERY_TICKET: "/lottery",
  GAME_PLAY: "/games",
  REFERRAL_SIGNUP: "/referrals",
  COURSE_LESSON: "/my-learning",
  MARKETPLACE_PURCHASE: "/marketplace",
  // The daily reward is claimed from the feed's earn block.
  DAILY_CHECKIN: "/social",
  REFERRAL_ACTIVE: "/referrals",
  QUIZ_GAME: "/quizzes",
  FOLLOW_USER: "/social",
};

/** Human label for each mission task type. */
export const TYPE_LABEL: Record<string, string> = {
  ARTICLE: "Read article",
  VIDEO: "Watch video",
  QUIZ: "Complete quiz",
  SURVEY: "Complete survey",
  SOCIAL: "Social task",
  PROXY: "Proxy session",
  OFFERWALL: "Offerwall offer",
  APPINSTALL: "Install an app",
  VISIT: "Visit a link",
  BOARD: "Finish a Task Board",
  MANUAL: "Manual task",
  CUSTOM: "Custom task",
  ANY_TASK: "Complete any tasks",
  SOCIAL_LIKE: "Like posts",
  SOCIAL_COMMENT: "Comment on posts",
  SOCIAL_POST: "Create posts",
  SOCIAL_SHARE: "Share posts",
  SOCIAL_VOTE: "Vote on polls",
  LOTTERY_TICKET: "Buy lottery tickets",
  GAME_PLAY: "Play games",
  REFERRAL_SIGNUP: "Invite a friend (verified)",
  COURSE_LESSON: "Finish course lessons",
  MARKETPLACE_PURCHASE: "Buy from the marketplace",
  DAILY_CHECKIN: "Claim the daily reward",
  REFERRAL_ACTIVE: "Invite a friend who gets started",
  QUIZ_GAME: "Play quiz games",
  FOLLOW_USER: "Follow people",
};

/**
 * The admin's type picker, grouped the way an admin thinks about a day's work.
 * Every MISSION_TASK_TYPES value must appear here exactly once.
 */
export const MISSION_TYPE_GROUPS: { label: string; types: MissionTaskType[] }[] = [
  {
    label: "Tasks",
    types: ["ANY_TASK", "VIDEO", "ARTICLE", "QUIZ", "SURVEY", "SOCIAL", "APPINSTALL", "VISIT", "PROXY", "OFFERWALL", "CUSTOM", "MANUAL", "BOARD"],
  },
  { label: "Social feed", types: ["SOCIAL_POST", "SOCIAL_LIKE", "SOCIAL_COMMENT", "SOCIAL_SHARE", "SOCIAL_VOTE", "FOLLOW_USER"] },
  { label: "Invite friends", types: ["REFERRAL_ACTIVE", "REFERRAL_SIGNUP"] },
  {
    label: "Daily habits & more",
    types: ["DAILY_CHECKIN", "GAME_PLAY", "QUIZ_GAME", "LOTTERY_TICKET", "COURSE_LESSON", "MARKETPLACE_PURCHASE"],
  },
];

/** One-click item presets in the admin editor: the usual day's mix. */
export const MISSION_QUICK_ADD: { taskType: MissionTaskType; label: string; target: number }[] = [
  { taskType: "SOCIAL_POST", label: "Post", target: 1 },
  { taskType: "SOCIAL_LIKE", label: "Like", target: 5 },
  { taskType: "SOCIAL_COMMENT", label: "Comment", target: 3 },
  { taskType: "REFERRAL_ACTIVE", label: "Invite", target: 1 },
  { taskType: "DAILY_CHECKIN", label: "Daily reward", target: 1 },
  { taskType: "ANY_TASK", label: "Any tasks", target: 5 },
];

/**
 * How each type is counted, in plain English — shown to the admin next to the
 * type picker, because "why does my mission never complete?" is nearly always a
 * misunderstanding of the counting rule rather than a bug.
 */
export const TYPE_HINT: Record<string, string> = {
  BOARD:
    "One credit per Task Board the user FINISHES and claims — not per task inside it. The tasks within a board count for nothing on their own, here or in any other mission type: a board is paid as one piece of work, so its parts must not also tick off mission items.",
  MANUAL: "Counted with Custom tasks — they share one bucket.",
  SOCIAL_LIKE:
    "Feed likes. Counts once per post if 'distinct post' is on in Social Earning, otherwise every like.",
  SOCIAL_COMMENT: "Feed comments, counted the same way as likes.",
  SOCIAL_POST: "Posts the user creates on the feed.",
  SOCIAL_SHARE: "Feed shares.",
  SOCIAL_VOTE: "Poll votes on the feed.",
  LOTTERY_TICKET: "Every ticket in a completed purchase. A failed purchase never counts.",
  GAME_PLAY:
    "One per play session that actually started. Opening the same game twice in one day counts twice, but a session with no play time still counts as one.",
  REFERRAL_SIGNUP:
    "Counts when someone signs up through the link AND verifies their email — not on the click. For a friend who must actually start using the app, pick 'Invite a friend who gets started'.",
  REFERRAL_ACTIVE:
    "Counts on the day an invited friend (verified email) has BOTH claimed a daily reward AND started a task — whichever of the two came last. Each friend counts once, ever. Sign-ups that never do anything never count.",
  ANY_TASK:
    "Every approved task of any kind, on the day it was approved. Tasks inside a Task Board don't count on their own.",
  DAILY_CHECKIN: "Done once the member claims today's daily reward (the streak check-in). Use target 1.",
  QUIZ_GAME: "Each quiz game finished in the Quizzes section (not quiz tasks — those are 'Complete quiz').",
  FOLLOW_USER:
    "Different people followed today. Unfollowing and following the same person again doesn't count twice.",
  COURSE_LESSON: "Each lesson marked complete.",
  MARKETPLACE_PURCHASE: "Each completed marketplace order.",
};

/** Display label for a mission item — the admin description if set, else the
 *  task-type label, else a generic fallback. */
export function missionItemLabel(
  taskType: string,
  description?: string | null
): string {
  return description?.trim() || TYPE_LABEL[taskType] || "Task";
}

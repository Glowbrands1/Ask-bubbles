import { HOME_ADDRESS_MANAGER_ROLES } from "@/lib/employees/woven/home-address-access";
import { ADMIN_CONSOLE_ROLES, canAccessAdminConsole } from "@/lib/permissions";
import type { Permission, Role } from "@/types";

/**
 * ============================================================================
 * WHAT'S NEW IN ASK BUBBLES (Pau, 26 Nov 2026; CLAUDE.md §5)
 * ============================================================================
 *
 * The list the What's New page (`/whats-new`) shows and the AI reads (`read_whats_new`): recent updates and new
 * features, in a manager's words. TO ADD ONE, add an entry to the newest release at the TOP of `WHATS_NEW` (or a new
 * release above it) — nothing else changes: the page, the sidebar entry, the AI's tool and its replay case all read this
 * list.
 *
 * Why a typed file and not a table: the entries change when the app changes, so they ship in the same pull request as
 * the feature, reviewed with it; there is no migration, no admin screen and no seed to keep in step, and the page and
 * the AI read the same list with no database call. `whats-new.test.ts` checks every entry.
 *
 * THE FORMAT (the owner, 26 Nov 2026: the sibling product's What's New, format only):
 *   - releases newest first, each with its date (YYYY-MM-DD) and a one-line summary;
 *   - each entry tagged New or Improved, in three short parts: before (what it was like), now (what changed), howToUse
 *     (one concrete instruction, or a phrase to type in the chat);
 *   - showMe (optional): the page it is about, for a "Show me" link;
 *   - permission (optional): the permission that page's own gate takes. A role without it never sees the entry, on the
 *     page or from the AI, so nobody is told about a screen they cannot open. Leave it out for what everyone has.
 *   - adminConsole (optional): true when that page is an admin console page (`requireAdminConsolePage`): only the roles
 *     that open the admin console see the entry, whatever permissions another role holds.
 *   - roles (optional): when the feature is decided by role rather than by a permission (the exit form's address: the
 *     roles `mayReadHomeAddress` allows), only these roles see the entry.
 *   - image (optional): a screenshot under `public/whats-new/<date>/`, taken from this app running locally in demo mode
 *     with invented data only (never production), about 1200 px wide and under 200 KB, with alt text saying what it
 *     shows. The page shows it under "Now"; the AI is told one exists.
 *   - before (optional): leave it out when there is nothing useful to say about how it was.
 *   - audience (optional): "HR only" or "Admin only", a red badge beside the tag.
 *   - note (optional): a caveat shown in red under How to use it.
 *   Plain manager language: no flag or code names.
 *
 * This is Ask Bubbles' list, from Ask Bubbles' own changes. The sibling app keeps its own.
 */

/**
 * NEXT_PUBLIC_WHATS_NEW_ENABLED (Pau, 27 Nov 2026: "hide this for everyone, for now pls, i will roll it out later").
 * Off: nobody sees What's New — no sidebar entry (nor in search), the page is a 404 and read_whats_new reads nothing.
 * Set it to `true` in Vercel and redeploy to roll it out. READ AT BUILD TIME: a literal `process.env.NEXT_PUBLIC_…`
 * Next inlines into the browser and the server alike, so the sidebar and the page never disagree. Keep adding entries
 * below while it is off; they show the day it is turned on.
 */
export function whatsNewEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_WHATS_NEW_ENABLED;
  return typeof raw === "string" && ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}
export type WhatsNewTag = "New" | "Improved";
/** The red "HR ONLY" / "ADMIN ONLY" badge (the owner, 28 Nov 2026). A label only: who SEES the entry is still
 * permission / adminConsole / roles. */
export type WhatsNewAudience = "HR only" | "Admin only" | "Admin and HR only";

export interface WhatsNewEntry {
  readonly tag: WhatsNewTag;
  readonly title: string;
  readonly before?: string;
  /**
   * lead (optional): one line shown under the title in place of Before, for a feature better introduced by what it is
   * for (Pau, 28 Nov 2026: "remove before add instead … Cant do the follow up yourself?").
   */
  readonly lead?: string;
  /** beta (optional): a "Beta - testing" badge beside the tag, for a feature still being tested (Pau, 28 Nov 2026). */
  readonly beta?: true;
  /** Who the feature is for, shown as a red badge beside the tag (the owner, 28 Nov 2026). */
  readonly audience?: WhatsNewAudience;
  /** A caveat the reader must not miss, shown in red under How to use it (the owner, 28 Nov 2026). */
  readonly note?: string;
  readonly now: string;
  readonly howToUse: string;
  readonly showMe?: { readonly href: string; readonly label: string };
  readonly permission?: Permission;
  readonly adminConsole?: true;
  readonly roles?: readonly Role[];
  /**
   * visibleTo "admins_and_hr": only the admin console roles and the people on HR's notice list (WOVEN_HR_NOTIFY_EMAILS,
   * read on the server: `wovenHrNotifyFor`). For a feature HR has by email, not by role (Pau, 28 Nov 2026: "ADMIN and
   * HR Only").
   */
  readonly visibleTo?: "admins_and_hr";
  readonly image?: { readonly src: string; readonly alt: string };
}

export interface WhatsNewRelease {
  readonly date: string;
  readonly summary: string;
  readonly entries: readonly WhatsNewEntry[];
}

export const WHATS_NEW: readonly WhatsNewRelease[] = [
  {
    // A District Manager's request, 31 Dec 2026; Pau, 1 Jan 2027: "ALL district manager should see".
    date: "2027-01-01",
    summary: "District Managers can review and edit Corrective Actions before HR approves them.",
    entries: [
      {
        tag: "New",
        title: "District Managers review CA drafts before they go to HR",
        before: "A saved Corrective Action looked like any other draft, and other managers at the store could open it.",
        now: "Corrective Actions saved at your stores and not sent to HR yet are listed as \"Draft (not sent to HR)\", with who created each one and who last edited it. You can edit them; HR is not notified, and the manager who created the form sees what you changed. Only the creator, the store's District Managers, HR and admins can open a draft.",
        howToUse: "On the Forms Register, look under \"Corrective Action drafts at your stores\", or ask Bubbles: \"which CAs are drafts at my stores?\"",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
        roles: ["district_manager"],
      },
      {
        tag: "Improved",
        title: "District Managers see CAs before HR approves them",
        before: "Once a Corrective Action was sent to HR, its District Manager could not see it until HR approved it.",
        now: "You can open, download and edit the Corrective Actions at your stores while they are waiting for HR, sent back or rejected. HR sees your changes. HR's notes still go only to the manager who sent the form.",
        howToUse: "On the Forms Register, look under \"Corrective Actions with HR at your stores\", or ask Bubbles: \"which CAs are with HR?\"",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
        roles: ["district_manager"],
      },
    ],
  },
  {
    // The nightly 90-day archive (Pau, 22 Dec 2026).
    date: "2026-12-22",
    summary: "Chats you have not used for 90 days move to Archived chats, and you can reopen them.",
    entries: [
      {
        tag: "New",
        title: "Archived chats",
        before: "Every chat stayed in your history until you deleted it, however old it was.",
        now: "Every night, a chat with no activity for 90 days moves out of your history into Archived chats. Nothing in it is deleted, and your forms are not affected. Bubbles does not use an archived chat to remember people until you reopen it.",
        howToUse: "Open your chat history and choose Archived chats at the bottom, then press Reopen on the one you want.",
      },
    ],
  },
  {
    // Live in production on 21 Dec 2026 (FORMS_HR_APPROVED_SHOWN_TO_ALL_ENABLED and GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED on;
    // HR and Google Reviews meetings, 9–18 Dec 2026).
    date: "2026-12-21",
    summary: "Approved CAs say \"Approved by HR\" for everyone who can see them, and last month's Google reviews show as closing for 2 days before they are final.",
    entries: [
      {
        tag: "Improved",
        title: "\"Approved by HR\" for everyone",
        before: "Only the manager who made a form, whoever sent it to HR, and HR could see that HR approved it.",
        now: "A form HR approved says \"Approved by HR\" on the Forms Register for everyone who can see the form, and Bubbles tells you too. Forms still waiting for HR, sent back or rejected stay private, and so do HR's notes.",
        howToUse: "On the Forms Register, look for the green \"Approved by HR\" label, or narrow the list to Approved by HR. You can also ask Bubbles: \"did Jane's CA get approved?\"",
      },
      {
        tag: "Improved",
        title: "Google reviews: last month closes after 2 days",
        before: "Last month's Google review figure was final at midnight on the 1st, and reviews Google removed in the first days of the new month showed up as removed after the month closed.",
        now: "For the first 2 days of a new month, last month shows \"Closing — final on\" the 3rd, because Google can still add or remove reviews. It becomes final once the next full Google sync has run. Only reviews Google removes after that show as removed after the month closed.",
        howToUse: "Check the Month by month table on the Google Reviews page, or ask Bubbles: \"is November final for Google reviews yet?\"",
      },
    ],
  },
  {
    // Live in production on 11 Dec 2026 (OFFER_PAY_BOXES_ENABLED on; owner: "switch on", HR meeting 9 Dec).
    date: "2026-12-11",
    summary: "Offer letters have two pay boxes, hourly or annual, so the pay always prints correctly.",
    entries: [
      {
        tag: "Improved",
        title: "Pay boxes on offer letters",
        before: "An offer letter had one pay line, and an amount like $45,000 could print without saying per hour or per year.",
        now: "An offer letter has two boxes: \"Hourly pay ($ per hour)\" and \"Annual salary ($ per year)\". Fill in one, with the amount only; the letter prints \"$16.50 per hour\" or \"$45,000 per year\". If you tell Bubbles an amount without saying per hour or per year, Bubbles asks which before writing it.",
        howToUse: "On the offer letter, type the amount in the box that applies and leave the other empty, or tell Bubbles \"the pay is $16.50 per hour\".",
      },
    ],
  },
  {
    // Live in production on 10 Dec 2026 (FOLLOW_UP_DATE_REQUIRED_ENABLED on). HR meeting, 9 Dec 2026; Pau, 10 Dec 2026:
    // "add to whats new - \"revised as per HR\"".
    date: "2026-12-10",
    summary: "You now enter the follow-up date on Corrective Actions, exit forms and offer letters, revised as per HR.",
    entries: [
      {
        tag: "Improved",
        title: "You enter the follow-up date (revised as per HR)",
        before: "Bubbles filled in a follow-up date for you, a week after the form date.",
        now: "Revised as per HR: on Corrective Actions, exit forms and offer letters, the follow-up date is left for you to enter. Check the schedule and use the employee's next scheduled shift (the same day is fine if HR needs to approve it that day). For an offer letter, use a date within about 3 days. The form cannot be finalized or sent for approval until the follow-up date is filled in.",
        howToUse: "When the card says \"Follow-up date: not set\", type the date in the form's Follow-up date box, or add it when you ask Bubbles for the form (\"…, follow up 12/14\").",
      },
    ],
  },
  {
    // Live 28 Nov 2026 (#1214 merged; NEW_HIRE_NOTICES_ENABLED on). New-hire sign-in links stay on hold for this app
    // (Pau, 28 Nov), so no entry promises them: add one when NEW_HIRE_INVITES_ENABLED goes on.
    // One release per date: the L10 entry and the two Admin-and-HR Woven entries share 28 Nov.
    date: "2026-11-28",
    summary: "Bubbles can tell you what is on your L10, Analytics shows who uses each part of Ask Bubbles, and Woven hires and terminations for administrators and HR.",
    entries: [
      {
        tag: "Improved",
        title: "Ask Bubbles about your L10",
        before: "Bubbles knew when your L10 meets and who attends, but not what is on it.",
        now: "Bubbles reads your L10's to-dos, issues, headlines, rocks, scorecard, notes and past meetings, live from the Leadership Hub. You only get the meetings you attend; admins get every meeting.",
        howToUse: "Ask Bubbles \"what are my to-dos from the DM L10?\", \"what issues are still open?\" or \"what did we solve last meeting?\".",
      },
      {
        // #1221 (28 Nov) and #1265 (30 Nov). Analytics had no entry to extend, so it is the one new entry (Pau, 30 Nov
        // 2026: "instead of creating another announcement … just add it to existing").
        tag: "Improved",
        title: "Analytics shows who uses each part of Ask Bubbles",
        audience: "Admin only",
        before: "Analytics did not count the L10 meetings, the Forms Register, AI Training, Google Reviews or the Calendar.",
        now: "Analytics now also counts the days each person opens the L10 meetings, the Forms Register, AI Training, Google Reviews and the Calendar. \"Usage by person\" lists the busiest 10 first and folds away. The owner's and the test accounts are left out of every figure.",
        howToUse: "Open Admin, then Analytics, and look under \"Which parts of Ask Bubbles are used\".",
        showMe: { href: "/admin/analytics", label: "Analytics" },
        permission: "view_analytics",
        image: { src: "/whats-new/2026-11-28/analytics.webp", alt: "Analytics: which parts of Ask Bubbles are used, with L10 Meetings, AI Training, Google Reviews and Calendar beside the chat, and Usage by person below. Sample names and figures only." },
      },
      {
        tag: "New",
        title: "New hires from Woven in your Notifications",
        before: "You found out about a new hire only when someone told you.",
        now: "When Woven records a new hire, a notice says who they are, their Woven email, their position and store, and any other stores they work at. Administrators, HR, and the Location Manager and Assistant Manager of that store get it. Team Members are not announced.",
        howToUse: "Open the Notifications bar under Home. Administrators can press the notice to open the Employee Directory.",
        audience: "Admin and HR only",
        visibleTo: "admins_and_hr",
        image: { src: "/whats-new/2026-11-28/woven-notices.webp", alt: "The Notifications panel open on its Unread tab, with a new-hire notice and a termination notice for sample employees, each with their position and store." },
      },
      {
        tag: "New",
        title: "Terminations from Woven, with their sign-in status",
        before: "A termination in Woven reached Ask Bubbles without anyone being told.",
        now: "When Woven records a termination, HR gets a notice with the termination date, position and store, and whether the person's Ask Bubbles sign-in is already turned off. If it is still on, the notice says so, so an administrator can turn it off in Users.",
        howToUse: "Open the Notifications bar under Home and check the sign-in line on each termination.",
        audience: "Admin and HR only",
        visibleTo: "admins_and_hr",
        image: { src: "/whats-new/2026-11-28/woven-notices.webp", alt: "The Notifications panel open on its Unread tab, with a new-hire notice and a termination notice for sample employees, each with their position and store." },
      },
    ],
  },
  {
    date: "2026-11-27",
    summary: "One calendar for follow-ups and every L10, talking to Bubbles, attaching files, the exit form's address, and a better phone layout.",
    entries: [
      {
        tag: "New",
        title: "The Calendar",
        before: "Follow-ups, forms waiting for HR, Google Reviews checks and L10 meetings were each in a different place.",
        now: "One calendar shows your follow-ups, forms waiting for HR, Google Reviews checks, your reminders, every L10 and US holidays. Hover over a day, or click it, to see everything on that day in a small pop-up. An employee's name on a form's entry is shown only to administrators, HR, the form's creator and whoever owns its follow-up.",
        howToUse: "Open Calendar from the sidebar and hover over a busy day, or ask Bubbles \"what's on my calendar this week?\".",
        showMe: { href: "/calendar", label: "Calendar" },
        permission: "view_overview",
        image: { src: "/whats-new/2026-11-27/calendar.webp", alt: "The Calendar for November with a busy Monday's pop-up open: an L10, three follow-ups (one overdue), a form with HR and two reminders, beside a holiday and a Google Reviews check. Sample names only." },
      },
      {
        tag: "Improved",
        title: "The Calendar stays open beside every page",
        before: "To check the calendar you had to leave the page you were on.",
        now: "The Calendar sits on the right of the screen and stays open as you move between pages. Fold it down to a tab when you need the room, or drag it wider.",
        howToUse: "Press the Calendar tab on the right edge of any page to open it; press » to fold it back, or drag its left edge to make it wider.",
        showMe: { href: "/calendar", label: "Calendar" },
        permission: "view_overview",
      },
      {
        tag: "Improved",
        title: "L10 meetings on the Calendar",
        before: "An L10's time could only be changed in the Leadership Hub, and the calendar did not show who attends.",
        now: "Every recurring L10 is on the Calendar with its day, time, length and attendees. Change a meeting's time for every week or for one date, and its attendees are told. Only attendees and administrators can open a meeting; everyone else sees its name and day.",
        howToUse: "Press an L10 on the Calendar, then press Edit time on its Time row.",
        showMe: { href: "/calendar", label: "Calendar" },
        permission: "view_overview",
        image: { src: "/whats-new/2026-11-27/meeting-edit-time.webp", alt: "An L10 opened from the Calendar, with its day, time, length and attendees, and Edit time open with Every week or Only this date." },
      },
      {
        tag: "New",
        title: "Hand a follow-up to someone else",
        beta: true,
        now: "Give a form's follow-up to someone else who covers that store, such as your DM. It goes on their calendar with reminders, and you still get the reminders too.",
        howToUse: "On the Forms Register or on the form, press Change next to Owner under the follow-up date, pick the person and press Save owner, or ask Bubbles \"assign this follow-up to someone else\".",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
        image: { src: "/whats-new/2026-11-27/follow-up-owner.webp", alt: "A form's follow-up with its date and the owner picker open, a colleague chosen and Save owner ready to press." },
      },
      {
        tag: "New",
        title: "Talk to Bubbles instead of typing",
        before: "You had to type every question.",
        now: "Every Bubbles chat box has a microphone. In the Ask Bubbles chat your words appear as you speak; elsewhere they fill the box when you stop. Bubbles matches the names of the people and stores you work with to the staff list's spelling where it can tell who is meant, and you can choose which microphone to use.",
        howToUse: "Press the microphone and speak. In the Ask Bubbles chat, press the check mark to send or the cross to cancel.",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
        image: { src: "/whats-new/2026-11-27/microphone.webp", alt: "The chat box with the microphone button and the Microphone list for choosing which microphone to use." },
      },
      {
        tag: "New",
        title: "Attach files in the chat",
        before: "To ask about a file you had to copy its contents into the chat.",
        now: "Attach up to five files at a time and ask about them. Pictures: Bubbles reads what is in them, text included, so a photo of a handwritten note or a screenshot of a sales report works; large photos are made smaller first. PDFs, scanned pages included. Word documents, tables included. Excel workbooks, each sheet read as a table. CSV, text and Markdown files are read as they are. Bubbles reads about the first 120,000 characters of each Word, Excel or text file. The DM L10 assistant takes the same files.",
        howToUse: "Press the paperclip in the chat box, or drop files on it, then ask, for example \"what does this note say?\". Re-save an old .doc or .xls file as .docx, .xlsx or PDF first, and double-check any total that matters.",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
        image: { src: "/whats-new/2026-11-27/attach-files.webp", alt: "The chat box with a sample sales report attached and a question about it, ready to send." },
      },
      {
        tag: "Improved",
        title: "Bubbles on your phone",
        before: "On a phone the chat showed only a small part of the conversation.",
        now: "The whole conversation fits on the screen, and the app is more compact.",
        howToUse: "Open Ask Bubbles on your phone and chat as usual.",
        image: { src: "/whats-new/2026-11-27/phone.webp", alt: "Ask Bubbles on a phone: the suggested questions, the chat box and the microphone all fit on the screen." },
      },
      {
        tag: "New",
        title: "The exit form fills in the Permanent Address",
        before: "You typed the employee's home address on the Resignation/Exit form yourself.",
        now: "On the Resignation/Exit form, the employee's Permanent Address now fills in automatically from their Woven employee record. If Bubbles can't find one clear address for them, the line stays blank for you to fill in by hand.",
        howToUse: "Ask Bubbles to start a Resignation/Exit form for the employee, then check the Permanent Address line before you finalize.",
        roles: [...ADMIN_CONSOLE_ROLES, ...HOME_ADDRESS_MANAGER_ROLES],
        note: "If an employee has no address in Woven, none shows on the Resignation/Exit form either.",
      },
    ],
  },
  {
    date: "2026-11-26",
    summary: "A What's New page, reminders for follow-ups and new lessons, detailed coaching answers, and HR search across every form.",
    entries: [
      {
        tag: "New",
        title: "What's New",
        before: "New features arrived without a word; you found them by chance.",
        now: "This page lists recent updates, newest first, and Bubbles can tell you about them.",
        howToUse: "Open What's New from the sidebar, or ask Bubbles \"what's new?\".",
        showMe: { href: "/whats-new", label: "What's New" },
      },
      {
        tag: "New",
        title: "The list of pages Bubbles can read",
        before: "There was no way to see in the app which pages Bubbles can read and which it cannot.",
        now: "Administrators see every page, whether Bubbles can read it, the tool it uses, and why not when it cannot.",
        howToUse: "Open Admin, then AI-readable pages.",
        showMe: { href: "/admin/ai-readable-pages", label: "AI-readable pages" },
        permission: "view_ai_usage",
        adminConsole: true,
      },
      {
        tag: "Improved",
        title: "Ask Bubbles about AI Training",
        before: "Bubbles could not tell you which AI Training lessons there are.",
        now: "Bubbles reads the published AI Training lessons, by track and module.",
        howToUse: "Ask Bubbles \"what lessons are in AI Training?\".",
        showMe: { href: "/ai-training", label: "AI Training" },
        permission: "view_ai_training",
      },
      {
        tag: "New",
        title: "New AI Training lessons are announced",
        before: "A new lesson or module in AI Training showed up silently.",
        now: "You get a notification when a new lesson or module is posted, and it opens the lesson.",
        howToUse: "Watch Notifications at the top of the sidebar (the bell at the top on a phone).",
        showMe: { href: "/ai-training", label: "AI Training" },
        permission: "view_ai_training",
      },
      {
        tag: "New",
        title: "Follow-up reminders in Notifications",
        before: "You had to remember to check when a form's follow-up was due.",
        now: "Whoever filed the form gets a notification when its follow-up is due, and another if it becomes overdue.",
        howToUse: "Open the notification to see your follow-ups on the Forms Register, or mark it Completed or extend it right there, or ask Bubbles \"how many follow-ups are overdue?\".",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
      },
      {
        tag: "New",
        title: "Search every form for one employee",
        audience: "HR only",
        before: "HR scrolled the Forms Register to find one person's forms, and older ones were past the end of the list.",
        now: "HR and administrators type an employee's name and see every form on file for them, drafts included, with the date.",
        howToUse: "On the Forms Register, type the name in the search bar, then narrow it to Drafts, Finalized or Approved by HR.",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
      },
      {
        tag: "New",
        title: "Employee address in the Employee Directory",
        audience: "Admin only",
        before: "An employee's home address was only in Woven.",
        now: "Administrators can see an employee's home address from Woven in the Employee Directory. It is read from Woven each time and never saved in Ask Bubbles.",
        howToUse: "Open Integrations, then Woven Employee Sync, then the Employee Directory tab, and press \"Show address\" on the person's row.",
        showMe: { href: "/admin/integrations/woven", label: "Woven Employee Sync" },
        permission: "manage_integrations",
        roles: ADMIN_CONSOLE_ROLES,
        note: "If an employee has no address in Woven, none shows on the Resignation/Exit form either.",
      },
      {
        tag: "Improved",
        title: "Detailed coaching answers",
        before: "Asking how to coach someone gave general advice.",
        now: "You get a plan ready to use, built from the company's coaching guide where it covers the topic: an outline, the words to say, a role-play and an action plan with a follow-up date. Name the employee and the coaching or corrective action advice starts from their forms on file and builds on them. When the company's documents do not cover a management question, Bubbles gives short general advice, labelled as general advice; never on policy, pay or legal questions, which go to HR.",
        howToUse: "Ask Bubbles \"how do I coach someone who keeps showing up late?\", or ask the same about one employee by name.",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
      },
      {
        tag: "Improved",
        title: "The Corrective Action history box fills itself",
        before: "You wrote the history box yourself, and a form still with HR did not count as history.",
        now: "N/A is filled in when there is no history, and every earlier coaching and corrective action for that employee counts, including ones waiting for HR or sent back.",
        note: "Bubbles fills it in as long as the employee has history in the Forms Register.",
        howToUse: "Open a Corrective Action and check its history box before you finalize.",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
      },
    ],
  },
  {
    date: "2026-11-25",
    summary: "Clearer Finalize, and a better \"Create a form from this conversation\".",
    entries: [
      {
        tag: "Improved",
        title: "Missing fields explained at Finalize",
        now: "A pop-up lists the blank fields, and each one is outlined in red on the form until it is filled.",
        howToUse: "Press \"Show me the blank fields\" in the pop-up to jump to the first one.",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
      },
      {
        tag: "Improved",
        title: "Create a form from this conversation",
        before: "The button could leave you unsure whether a form card had been made.",
        now: "It picks the right form for what you discussed and shows its card for you to check before you create it. Paste a termination letter and Bubbles starts the Resignation/Exit form from it, as a termination with the letter's date and reason; a termination \"effective immediately\" is dated today. Give several dates and the card takes the latest one and says so, instead of asking which. Ask for separate forms and Bubbles keeps the first card and offers the next one, instead of replacing it.",
        howToUse: "After describing what happened in the chat, press \"Create a form from this conversation\", or paste the termination letter and ask for the exit form.",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
      },
    ],
  },
  {
    date: "2026-11-24",
    summary: "HR approval of forms, a Notifications bar, a bell for your L10s, and the Google Reviews leaderboard by period.",
    entries: [
      {
        tag: "New",
        title: "HR approval of forms",
        before: "A form was final the moment it was finalized; HR saw it only afterwards.",
        now: "Forms that need HR's sign-off go to HR first. HR approves, sends back or rejects each one; your approved forms say \"Approved by HR\" in the Forms Register.",
        howToUse: "Press \"Finalize and send for approval\", then ask Bubbles \"has HR approved it?\".",
        showMe: { href: "/forms/monitoring", label: "Forms Register" },
        permission: "view_form_monitoring",
      },
      {
        tag: "New",
        title: "Notifications bar",
        before: "There was no one place that told you what happened to your forms.",
        now: "A Notifications bar at the top of the sidebar, under Search (the bell at the top on a phone), keeps everything in one list: your form going to HR, HR's notes, and a form sent back, rejected or approved. HR is told when a form is waiting for approval, and reminded of forms still waiting.",
        howToUse: "Open the Notifications bar and press a notice to go to it. It opens on Unread; what you have read is under History. Mark one as unread to come back to it, press × to remove one, or Clear all.",
        image: { src: "/whats-new/2026-11-24/notifications.webp", alt: "The Notifications bar open on its History tab, beside Unread (2): an AI Training lesson, a form HR sent back and an overdue follow-up, already read. Sample names only." },
      },
      {
        tag: "Improved",
        title: "A bell just for your L10 meetings",
        before: "The DM L10 bell told you only about mentions, To-Dos given to you, Rocks and Issues.",
        now: "The DM L10 bell, separate from the Notifications bar and only for the meetings you attend, now also tells you when a To-Do, Rock or headline is added, a To-Do or Rock is done, or a Rock is archived.",
        howToUse: "In the DM L10, press the bell at the top to see what changed.",
        image: { src: "/whats-new/2026-11-24/meeting-bell.webp", alt: "The DM L10 bell opened: a mention, a To-Do given to you, a new Issue and a changed meeting time." },
      },
      {
        tag: "Improved",
        title: "Google Reviews leaderboard by period",
        before: "The store leaderboard ranked one month at a time.",
        now: "Rank stores by this month, L3, L6 or YTD, as well as by a single month such as October.",
        howToUse: "On Google Reviews, open Store Leaderboard, pick a Period and press Apply, or ask Bubbles \"Google reviews L3 and YTD\".",
        showMe: { href: "/reviews", label: "Google Reviews" },
        permission: "view_reports",
      },
    ],
  },
  {
    date: "2026-11-23",
    summary: "Bubbles' new assistant for every manager, with your own Action Plan steps.",
    entries: [
      {
        tag: "Improved",
        title: "Bubbles looks things up for you",
        before: "Only a few test accounts had Bubbles' new assistant.",
        now: "Every manager has it now: Bubbles looks up your forms on file and Google reviews for your stores as it answers, and drafts a form as a card you check before you create it. It also explains the forms: what each one is for and which ones you can create. With several forms open in one chat, it can read and edit any of them, not only the newest. When an answer names a page you can open, the name is a link to it.",
        howToUse: "Ask Bubbles \"show me the coaching forms for this employee\", \"draft a corrective action for being late on Monday\" or \"what is a CA?\".",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
        image: { src: "/whats-new/2026-11-23/forms-guide.webp", alt: "Bubbles answering \"what is a CA?\": what the Corrective Action Form is for, what it records, who can create it and how to start one." },
      },
      {
        tag: "Improved",
        title: "Your own steps in the Action Plan",
        before: "The Action Plan used only its standard steps.",
        now: "Steps you describe are added to the Action Plan in your words, before its closing.",
        howToUse: "Tell Bubbles the steps you agreed with the employee when you ask for the form.",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
      },
    ],
  },
  {
    date: "2026-11-21",
    summary: "A record of every deleted form, and due dates on L10 To-Dos.",
    entries: [
      {
        tag: "New",
        title: "A record of every deleted form",
        audience: "Admin only",
        before: "Once a form was deleted, nothing showed who deleted it or when.",
        now: "Every deleted form leaves a permanent record of who deleted it, when and how. Administrators can ask Bubbles.",
        howToUse: "Ask Bubbles \"who deleted this employee's form?\".",
        adminConsole: true,
      },
      {
        tag: "Improved",
        title: "Due dates on L10 To-Dos",
        before: "In the DM L10's list layout, a To-Do's date could be set only when adding it, and never changed.",
        now: "Set a To-Do's due date when you add it, then change it or clear it back to Next wk, in both layouts.",
        howToUse: "In the DM L10, press the To-Do's due date (or \"Next wk\") and pick a date.",
      },
    ],
  },
  {
    date: "2026-11-20",
    summary: "Ask Bubbles about Google reviews for any period.",
    entries: [
      {
        tag: "Improved",
        title: "Google reviews in the chat for any period",
        before: "In the chat, Bubbles gave Google reviews only for this month and this week or last week.",
        now: "Ask about this week, last week, any month, L3, L6 or YTD, for one store or all of them, with the same dates the Google Reviews page uses.",
        howToUse: "Ask Bubbles \"how many Google reviews did my store get in October?\".",
        showMe: { href: "/chat", label: "Ask Bubbles" },
        permission: "ask_questions",
      },
    ],
  },
  {
    date: "2026-11-19",
    summary: "Google Reviews by L3, L6 and YTD, month by month per store.",
    entries: [
      {
        tag: "Improved",
        title: "Google Reviews by L3, L6 and YTD",
        before: "Google Reviews had no L3, L6 or YTD, and months before a store started counting showed 0.",
        now: "See each store month by month with L3, L6 and YTD totals, including the reviews posted in the months before it started counting.",
        howToUse: "On Google Reviews, see the Month by month table on the Overview, or press L3, L6 or YTD beside the dates on the Google Reviews tab.",
        showMe: { href: "/reviews", label: "Google Reviews" },
        permission: "view_reports",
      },
    ],
  },
  {
    date: "2026-11-18",
    summary: "AI Training inside Ask Bubbles, and an L10 assistant that reads your reviews and forms.",
    entries: [
      {
        tag: "New",
        title: "AI Training",
        before: "The AI Training program lived outside Ask Bubbles.",
        now: "AI Training is in the sidebar: tracks of short lessons on using AI at work. Each lesson is laid out in four parts, Objective, Learn, Practice and Submit, with a bar at the top that shows where you are and Previous and Next links at the bottom. Each lesson ends with an assignment; submit your response and a reviewer approves it or asks for changes. Your submissions are listed on the lesson. A few named people manage the lessons and review the submissions, and they get a notification when someone submits their work.",
        howToUse: "Open AI Training from the sidebar, pick a lesson, work through it from the top, and press Submit when you have done its assignment.",
        showMe: { href: "/ai-training", label: "AI Training" },
        permission: "view_ai_training",
        image: { src: "/whats-new/2026-11-18/ai-training.webp", alt: "AI Training: the announcement, the Claude and ChatGPT tracks, and a module of lessons to open." },
      },
      {
        tag: "Improved",
        title: "The L10 assistant reads your reviews and forms",
        before: "The L10 assistant answered only from the meeting itself.",
        now: "It also reads Google reviews and forms on file when you ask.",
        howToUse: "In the DM L10, ask the assistant \"how did our Google reviews do this month?\".",
      },
    ],
  },
];

/**
 * How long an update stays on What's New (Pau, 10 Dec 2026, after the sibling app's owner asked on 1 Dec: "we will keep
 * the historical updates visible for 90 days" — "should be done in bubble too"). A release dated more than this many
 * days before today (Central) is no longer shown on the page, counted for the sidebar's dot, or read by the AI. Its
 * entry stays in this file.
 */
export const WHATS_NEW_VISIBLE_DAYS = 90;

/** Today in Central time, YYYY-MM-DD. */
export function centralToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Whether a release dated `date` is still within WHATS_NEW_VISIBLE_DAYS of `today` (both YYYY-MM-DD). */
export function withinWhatsNewWindow(date: string, today: string): boolean {
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  return days <= WHATS_NEW_VISIBLE_DAYS;
}

/**
 * The releases a role may see, newest first, each with only the entries it may open (a release left with none is
 * dropped), and only those from the last 90 days (`WHATS_NEW_VISIBLE_DAYS`). A null role, the preview with no sign-in
 * enforced: every entry of those days.
 */
export function whatsNewFor(
  role: Role | null,
  can: (role: Role, permission: Permission) => boolean,
  releases: readonly WhatsNewRelease[] = WHATS_NEW,
  viewer: { readonly hr?: boolean; readonly today?: string } = {},
): WhatsNewRelease[] {
  const today = viewer.today ?? centralToday();
  return [...releases]
    .filter((release) => withinWhatsNewWindow(release.date, today))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((release) => ({ ...release, entries: release.entries.filter((entry) => role === null || ((!entry.permission || can(role, entry.permission)) && (!entry.adminConsole || canAccessAdminConsole(role)) && (!entry.roles || entry.roles.includes(role)) && (entry.visibleTo !== "admins_and_hr" || canAccessAdminConsole(role) || viewer.hr === true))) }))
    .filter((release) => release.entries.length > 0);
}

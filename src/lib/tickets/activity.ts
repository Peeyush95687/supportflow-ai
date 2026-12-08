import type { TicketEventType, TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { STATUS_LABELS } from "./workflow";

const PRIORITY_LABELS: Record<TicketPriority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

type EventLike = {
  type: TicketEventType;
  fromValue: string | null;
  toValue: string | null;
  actor: { name: string } | null;
};

const status = (v: string | null) => (v && v in STATUS_LABELS ? STATUS_LABELS[v as TicketStatus] : v ?? "");
const priority = (v: string | null) => (v && v in PRIORITY_LABELS ? PRIORITY_LABELS[v as TicketPriority] : v ?? "");

/** Why the assistant stepped aside (stored in the AI_HANDOFF event's toValue). */
const HANDOFF_REASONS: Record<string, string> = {
  "no-sources": "The AI found nothing relevant in the knowledge base and handed this to the team",
  "not-answerable": "The AI decided the knowledge base doesn't answer this and handed it to the team",
  "needs-person": "The AI answered what it could and asked for a person to follow up",
  "customer-requested": "The customer asked for a person",
  "ai-error": "The AI couldn't reach the model and handed this to the team",
  "rate-limited": "The AI was over its rate limit and handed this to the team",
  blocked: "The model declined to answer and the AI handed this to the team",
};

/** Short labels for the analytics breakdown of why conversations reached a person. */
export const HANDOFF_REASON_LABELS: Record<string, string> = {
  "no-sources": "Nothing relevant in the knowledge base",
  "not-answerable": "Knowledge base didn't cover it",
  "needs-person": "Answered, but a person had to follow up",
  "customer-requested": "Customer asked for a person",
  "ai-error": "Model unavailable",
  "rate-limited": "Over the assistant's rate limit",
  blocked: "Model declined to answer",
  unspecified: "Reason not recorded",
};

/** One readable sentence per activity event, e.g. "Ananya changed status from Open to In progress". */
export function describeEvent(e: EventLike, names: Record<string, string>): string {
  const who = e.actor?.name ?? "SupportFlow";
  const person = (id: string | null) => (id ? (names[id] ?? "a former member") : "nobody");

  switch (e.type) {
    case "CREATED":
      return `${who} opened the ticket`;
    case "STATUS_CHANGED":
      return `${who} changed status from ${status(e.fromValue)} to ${status(e.toValue)}`;
    case "PRIORITY_CHANGED":
      return `${who} changed priority from ${priority(e.fromValue)} to ${priority(e.toValue)}`;
    case "ASSIGNED":
      return e.toValue === null ? `${who} unassigned the ticket` : `${who} assigned it to ${person(e.toValue)}`;
    case "UNASSIGNED":
      return `${who} unassigned ${person(e.fromValue)}`;
    case "AI_HANDOFF":
      return HANDOFF_REASONS[e.toValue ?? ""] ?? "The AI handed this to the team";
    case "AGENT_TAKEOVER":
      return `${who} took over from the AI`;
    case "ARCHIVED":
      return `${who} archived the ticket`;
    case "RESTORED":
      return `${who} restored the ticket`;
  }
}

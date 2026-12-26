import type { UIDictionary } from "./types.js";

export const en: UIDictionary = {
  "nav.home": "Home",
  "nav.about": "About",
  "nav.admin": "Admin",
  "nav.search": "Search",
  "nav.back": "Back",

  "desk.tagline": "thoughts. essays. notes.",
  "desk.readArticle": "Read article",
  "desk.minRead": "min read",
  "desk.scrollLeft": "Previous card",
  "desk.scrollRight": "Next card",
  "desk.clickToRead": "Select a card to read",
  "desk.focusedCard": "Focused card",
  "desk.distanceRecord":
    "Off the desk · this throw: {{current}} px · best: {{best}} px",
  "desk.best": "Best {{best}} px",
  "desk.combo": "{{count}}× Combo",
  "lightingLab.eyebrow": "DESK STUDY · LIGHT 01",
  "lightingLab.title": "A room, four ways",
  "lightingLab.intro":
    "The same desk and the same pages, under four different sources of light.",
  "lightingLab.original": "Original",
  "lightingLab.window": "Window",
  "lightingLab.afternoon": "Late afternoon",
  "lightingLab.lamp": "Reading lamp",
  "lightingLab.original.copy":
    "The previous baseline lighting, kept for comparison with the selected window light.",
  "lightingLab.window.copy":
    "Broad window light from one direction, with a gentle falloff and matte paper.",
  "lightingLab.afternoon.copy":
    "Low amber daylight draws a long architectural shadow across the desk.",
  "lightingLab.lamp.copy":
    "A warm pool settles over the pages while the room falls quieter around it.",
  "lightingLab.compareOriginal": "Compare with original",
  "lightingLab.returnToCandidate": "Return to selected light",
  "lightingLab.selected": "Selected lighting",
  "lightingLab.home": "Return to the desk",
  "lightingLab.cssFallback": "CSS lighting fallback",

  "reboundLab.eyebrow": "DESK STUDY · MOTION 02",
  "reboundLab.title": "Edge spring resistance",
  "reboundLab.intro":
    "Scroll by hand or replay the same gesture. The spring acceleration is −kx: more overscroll means more restoring force. All three springs use critical damping, without oscillation.",
  "reboundLab.free": "Reference · No resistance",
  "reboundLab.free.copy":
    "Unresisted reference: one-to-one overscroll, even offscreen, then a gentle return only after the input and inertia end.",
  "reboundLab.soft": "A · Soft spring",
  "reboundLab.soft.copy": "Long travel, gentle pullback and a slower return.",
  "reboundLab.medium": "B · Medium spring",
  "reboundLab.medium.copy":
    "Clearer pullback with moderate travel and return speed.",
  "reboundLab.firm": "C · Firm spring",
  "reboundLab.firm.copy":
    "Strong pullback, shorter travel and faster settling.",
  "reboundLab.selected": "Edge spring strength",
  "reboundLab.replay": "Replay the same gesture",
  "reboundLab.replayHint":
    "The homepage uses B (k=64). A/B/C vary only k, with damping ratio 1 and normalized mass 1. Replay sends 400px of manual input plus 240px of decelerating inertia. Manual input interrupts replay.",
  "reboundLab.reducedMotion":
    "Reduced motion is enabled: visual rebound and gesture replay are disabled. Navigation remains available.",

  "article.back": "Back",
  "article.share": "Share",
  "article.category": "Category",
  "article.tags": "Tags",
  "article.published": "Published",
  "article.updated": "Updated",

  "comment.name": "Name",
  "comment.email": "Email",
  "comment.body": "Comment",
  "comment.submit": "Submit",
  "comment.placeholder": "Write a comment...",
  "comment.noComments": "No comments yet. Be the first to share your thoughts.",
  "comment.pending": "Pending moderation",
  "comment.approved": "Approved",
  "comment.hidden": "Hidden",
  "comment.reply": "Reply",
  "comment.report": "Report",
  "comment.title": "Comments",
  "comment.loading": "Loading comments…",
  "comment.posted": "Thanks — your comment is waiting to be reviewed.",
  "comment.emailHint": "Optional, and never published.",
  "comment.closed": "Comments are not open yet.",
  "comment.error": "That did not go through. Please try again.",

  "newsletter.title": "Newsletter",
  "newsletter.intro":
    "Occasional letters when there is something worth writing down. No schedule.",
  "newsletter.emailLabel": "Email",
  "newsletter.subscribe": "Subscribe",
  "newsletter.sending": "Sending…",
  "newsletter.pending": "Almost — check your inbox for a link to confirm.",
  "newsletter.hint":
    "One email to confirm. Nothing is sent until you follow it.",
  "newsletter.error": "That did not go through. Please try again.",
  "newsletter.closed": "Subscribing is not available right now.",
  "newsletter.confirmed.title": "Subscribed",
  "newsletter.confirmed.body":
    "That address is confirmed. The next letter will arrive there.",
  "newsletter.unsubscribed.title": "Unsubscribed",
  "newsletter.unsubscribed.body":
    "That address has been removed. Nothing more will be sent.",
  "newsletter.invalid.title": "That link is not valid",
  "newsletter.invalid.body":
    "It is not a link this site issued, or it has been replaced since.",
  "newsletter.confirm.title": "Confirm your subscription",
  "newsletter.confirm.body":
    "Press the button below to confirm this email address.",
  "newsletter.confirm.action": "Confirm subscription",

  "comment.unsubscribed.title": "Notifications stopped",
  "comment.unsubscribed.body":
    "You will not be emailed about those replies again. Nothing has been removed from the site.",
  "comment.invalid.title": "That link is not valid",
  "comment.invalid.body":
    "It is not a link this site issued, or it is no longer usable.",

  "comment.reported": "Thanks — a moderator will take a look.",

  "admin.title": "Admin Dashboard",
  "admin.pendingComments": "Pending Comments",
  "admin.approvedComments": "Approved Comments",
  "admin.subscribers": "Subscribers",
  "admin.approve": "Approve",
  "admin.hide": "Hide",
  "admin.delete": "Delete",
  "admin.spam": "Spam",
  "admin.reply": "Reply",
  "admin.sendNewsletter": "Send Newsletter",
  "admin.status.pending": "Pending",
  "admin.status.approved": "Approved",
  "admin.status.hidden": "Hidden",
  "admin.status.spam": "Spam",
  "admin.status.deleted": "Deleted",
  "admin.refresh": "Refresh",
  "admin.loading": "Loading…",
  "admin.nothingHere": "Nothing {{status}}.",
  "admin.recentActivity": "Recent activity",
  "admin.authorBadge": "author",
  "admin.replyBadge": "reply",
  "admin.reachableBadge": "reachable",
  "admin.reachableHint": "An address was left, so a reply could be delivered.",
  "admin.cancel": "Cancel",
  "admin.replyLabel": "Reply as the site author — published immediately",
  "admin.publishReply": "Publish reply",
  "admin.unauthorised":
    "Not authorised. Sign in through Cloudflare Access, or set ADMIN_TOKEN.",
  "admin.couldNotReach": "Could not reach the API.",
  "admin.requestFailed": "Request failed ({{status}}).",
  "admin.actionFailed": "Action failed ({{status}}).",
  "admin.replyFailed": "Reply failed ({{status}}).",
  "admin.commentStatus": "Comment status",

  "admin.newsletter": "Newsletter",
  "admin.email": "Email",
  "admin.joined": "Joined",
  "admin.noSubscribers": "No subscribers here.",
  "admin.subject": "Subject",
  "admin.bodyHtml": "Body (HTML)",
  "admin.send": "Send",
  "admin.sending": "Sending…",
  "admin.sendResult":
    "Sent {{sent}}, failed {{failed}}, skipped {{skipped}}, uncertain {{uncertain}}. {{queued}} remain.",
  "admin.sendContinue": "Continue campaign",
  "admin.sendComplete": "Campaign finished.",
  "admin.sendUncertain":
    "Some deliveries have an unknown outcome and were not retried.",
  "admin.campaignStorageUnavailable":
    "Cannot save or restore this campaign in this tab. Enable session storage before sending.",
  "admin.mailNotConfigured":
    "Email sending is disabled or not configured. This request sent no email; any existing campaign is preserved.",
  "admin.subscriberStatus.pending": "Pending",
  "admin.subscriberStatus.active": "Active",
  "admin.subscriberStatus.unsubscribed": "Unsubscribed",
  "admin.subscriberStatus.bounced": "Bounced",
  "admin.subscriberStatus.complained": "Complained",

  "admin.noReports": "Nothing has been reported.",
  "admin.reports": "Reported {{count}}",

  "desk.resetLayout": "Reset desk",

  "error.notFoundTitle": "Page not found",
  "error.notFoundBody": "That card is not on the desk.",

  "common.loading": "Loading...",
  "common.error": "Something went wrong.",
  "common.close": "Close",
  "common.open": "Open",
  "common.cancel": "Cancel",
  "common.save": "Save",
  "common.yes": "Yes",
  "common.no": "No",
  "common.confirm": "Confirm",
  "common.success": "Success",
};

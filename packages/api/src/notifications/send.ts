import { DEFAULT_ROUTE_CONFIG, SITE_URL, postPath } from "@tsukue/config";
import { replyNotificationTemplate, unsubscribeHeaders } from "@tsukue/mail";
import { decryptEmail, hashNotificationEmail } from "../crypto.js";
import type { ApiEnv } from "../env.js";
import { sendLoggedMail } from "../mail/log.js";
import { getComment } from "../store.js";
import { commentUnsubscribeUrl } from "./links.js";
import { hasLegacyOptOuts, isOptedOut } from "./store.js";
import { optOutToken } from "./tokens.js";

/** What a notification needs to know about the reply that caused it. */
export interface PublishedReply {
  id: string;
  slug: string;
  lang?: string;
  parentId?: string;
  /** Comment whose author receives this notification; defaults to parentId. */
  recipientCommentId?: string;
  authorName: string;
  body: string;
}

/**
 * Tells the author of a comment that somebody replied to them.
 *
 * Never throws, and never changes the outcome of the request that called it. A
 * reply is already stored by the time this runs, and a mail failure that turned
 * a published reply into an error would hide it from the moderator while
 * keeping it in the database.
 *
 * Silent in every case where there is nothing to do: no mail configured, no
 * address on the parent comment, or the reader having asked not to be told.
 * Only a genuine failure is logged, because the noise otherwise buries it.
 */
export async function notifyReplyAuthor(
  env: ApiEnv,
  reply: PublishedReply,
): Promise<void> {
  const recipientCommentId = reply.recipientCommentId ?? reply.parentId;
  if (!recipientCommentId) return;

  const encryptionKey = env.EMAIL_ENCRYPTION_KEY;
  const from = env.MAIL_FROM ?? env.ADMIN_EMAIL;
  if (!encryptionKey || !from) return;

  try {
    const recipient = await getComment(env.DB, recipientCommentId);
    if (
      !recipient?.author_email_encrypted ||
      recipient.author_is_admin === 1 ||
      (await hasLegacyOptOuts(env.DB))
    )
      return;

    // The selected recipient may be a branch comment; suppression stays at the
    // root so every branch shares the reader's thread decision.
    const threadId = recipient.parent_id ?? recipient.id;
    const to = await decryptEmail(
      recipient.author_email_encrypted,
      encryptionKey,
    );
    const emailHash = await hashNotificationEmail(to, encryptionKey);

    if (await isOptedOut(env.DB, { emailHash, threadId })) return;

    const threadUrl = commentUnsubscribeUrl(
      await optOutToken(
        { emailHash, scope: "thread", threadId },
        encryptionKey,
      ),
    );
    const allUrl = commentUnsubscribeUrl(
      await optOutToken(
        { emailHash, scope: "all", threadId: "" },
        encryptionKey,
      ),
    );

    const result = await sendLoggedMail(env, {
      category: "comment_reply",
      message: {
        to,
        from,
        subject: `New reply on ${reply.slug}`,
        html: replyNotificationTemplate({
          replyAuthor: reply.authorName,
          replyBody: reply.body,
          postSlug: reply.slug,
          postUrl: postUrlFor(reply),
          threadUnsubscribeUrl: threadUrl,
          allUnsubscribeUrl: allUrl,
        }),
        headers: unsubscribeHeaders(allUrl),
      },
    });
    if (!result.ok) {
      console.error(
        `Reply notification failed for ${reply.id}: ${result.error}`,
      );
    }
  } catch (error) {
    console.error(
      `Reply notification failed for ${reply.id}: ${String(error)}`,
    );
  }
}

/**
 * Where the reader can read the reply.
 *
 * Absolute, because it is going into an email, and built from the route helper
 * rather than from the request's own URL — the API never sees the page a
 * comment was made from.
 */
function postUrlFor(reply: PublishedReply): string {
  return `${SITE_URL}${postPath({ slug: reply.slug, lang: reply.lang ?? DEFAULT_ROUTE_CONFIG.defaultLang })}`;
}

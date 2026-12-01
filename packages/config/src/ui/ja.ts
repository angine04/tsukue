import type { UIDictionary } from "./types.js";

export const ja: UIDictionary = {
  "nav.home": "ホーム",
  "nav.about": "概要",
  "nav.admin": "管理",
  "nav.search": "検索",
  "nav.back": "戻る",

  "desk.tagline": "思索。随筆。記録。",
  "desk.readArticle": "記事を読む",
  "desk.minRead": "分で読める",
  "desk.scrollLeft": "左にスクロール",
  "desk.scrollRight": "右にスクロール",
  "desk.clickToRead": "カードをクリックして読む",
  "desk.focusedCard": "現在のカード",

  "article.back": "戻る",
  "article.share": "共有",
  "article.category": "カテゴリー",
  "article.tags": "タグ",
  "article.published": "公開日",
  "article.updated": "更新日",

  "comment.name": "名前",
  "comment.email": "メール",
  "comment.body": "コメント",
  "comment.submit": "送信",
  "comment.placeholder": "コメントを書く...",
  "comment.noComments":
    "まだコメントはありません。最初のコメントを書いてみませんか。",
  "comment.pending": "承認待ち",
  "comment.approved": "承認済み",
  "comment.hidden": "非表示",
  "comment.reply": "返信",
  "comment.report": "報告",
  "comment.title": "コメント",
  "comment.loading": "コメントを読み込んでいます…",
  "comment.posted": "ありがとうございます。コメントは承認待ちです。",
  "comment.emailHint": "任意。公開されません。",
  "comment.closed": "コメントはまだ受け付けていません。",
  "comment.error": "送信できませんでした。もう一度お試しください。",

  "newsletter.title": "ニュースレター",
  "newsletter.intro":
    "書き残したいことがあるときに、ときどき送る手紙です。決まった頻度はありません。",
  "newsletter.emailLabel": "メールアドレス",
  "newsletter.subscribe": "登録する",
  "newsletter.sending": "送信中…",
  "newsletter.pending":
    "あと少しです — 受信トレイの確認リンクを開いてください。",
  "newsletter.hint": "確認メールが1通届きます。開くまで何も送られません。",
  "newsletter.error": "送信できませんでした。もう一度お試しください。",
  "newsletter.closed": "現在は登録を受け付けていません。",
  "newsletter.confirmed.title": "登録が完了しました",
  "newsletter.confirmed.body":
    "このアドレスの登録を確認しました。次の便はここに届きます。",
  "newsletter.unsubscribed.title": "配信を停止しました",
  "newsletter.unsubscribed.body":
    "このアドレスは名簿から削除されました。今後何も届きません。",
  "newsletter.invalid.title": "リンクが無効です",
  "newsletter.invalid.body":
    "このサイトが発行したリンクではないか、すでに無効になっています。",
  "newsletter.confirm.title": "購読を確認",
  "newsletter.confirm.body":
    "下のボタンを押して、このメールアドレスの購読を確認してください。",
  "newsletter.confirm.action": "購読を確認する",

  "comment.unsubscribed.title": "通知を停止しました",
  "comment.unsubscribed.body":
    "これらの返信についてのメールは今後届きません。サイト上の内容は何も変わっていません。",
  "comment.invalid.title": "リンクが無効です",
  "comment.invalid.body":
    "このサイトが発行したリンクではないか、すでに使えなくなっています。",

  "comment.reported": "ありがとうございます — 管理者が確認します。",

  "admin.title": "管理パネル",
  "admin.pendingComments": "承認待ちコメント",
  "admin.approvedComments": "承認済みコメント",
  "admin.subscribers": "購読者",
  "admin.approve": "承認",
  "admin.hide": "非表示",
  "admin.delete": "削除",
  "admin.spam": "スパム",
  "admin.reply": "返信",
  "admin.sendNewsletter": "メールを送信",
  "admin.status.pending": "承認待ち",
  "admin.status.approved": "承認済み",
  "admin.status.hidden": "非表示",
  "admin.status.spam": "スパム",
  "admin.status.deleted": "削除済み",
  "admin.refresh": "更新",
  "admin.loading": "読み込み中…",
  "admin.nothingHere": "{{status}}のコメントはありません。",
  "admin.recentActivity": "最近の操作",
  "admin.authorBadge": "作者",
  "admin.replyBadge": "返信",
  "admin.reachableBadge": "連絡可",
  "admin.reachableHint":
    "メールアドレスが残されているため、返信を届けられます。",
  "admin.cancel": "キャンセル",
  "admin.replyLabel": "サイト作者として返信 — すぐに公開されます",
  "admin.publishReply": "返信を公開",
  "admin.unauthorised":
    "権限がありません。Cloudflare Access でサインインするか、ADMIN_TOKEN を設定してください。",
  "admin.couldNotReach": "API に接続できませんでした。",
  "admin.requestFailed": "リクエストに失敗しました（{{status}}）。",
  "admin.actionFailed": "操作に失敗しました（{{status}}）。",
  "admin.replyFailed": "返信に失敗しました（{{status}}）。",
  "admin.commentStatus": "コメントの状態",

  "admin.newsletter": "ニュースレター",
  "admin.email": "メールアドレス",
  "admin.joined": "登録日",
  "admin.noSubscribers": "登録者はまだいません。",
  "admin.subject": "件名",
  "admin.bodyHtml": "本文（HTML）",
  "admin.send": "送信",
  "admin.sending": "送信中…",
  "admin.sendResult":
    "送信 {{sent}} 件、失敗 {{failed}} 件、保留 {{skipped}} 件、不明 {{uncertain}} 件。残り {{queued}} 件。",
  "admin.sendContinue": "配信を続ける",
  "admin.sendComplete": "配信が完了しました。",
  "admin.sendUncertain": "結果が不明な配信は重複防止のため再送していません。",
  "admin.campaignStorageUnavailable":
    "このタブで配信を保存・復元できません。送信前にセッションストレージを有効にしてください。",
  "admin.mailNotConfigured":
    "メール送信は無効か未設定です。今回は送信せず、既存の配信は保持しています。",
  "admin.subscriberStatus.pending": "確認待ち",
  "admin.subscriberStatus.active": "有効",
  "admin.subscriberStatus.unsubscribed": "配信停止",
  "admin.subscriberStatus.bounced": "バウンス",
  "admin.subscriberStatus.complained": "迷惑メール報告",

  "admin.noReports": "通報はまだありません。",
  "admin.reports": "通報 {{count}}",

  "desk.resetLayout": "机を整える",

  "error.notFoundTitle": "ページが見つかりません",
  "error.notFoundBody": "そのカードは机の上にありません。",

  "common.loading": "読み込み中...",
  "common.error": "エラーが発生しました。",
  "common.close": "閉じる",
  "common.open": "開く",
  "common.cancel": "キャンセル",
  "common.save": "保存",
  "common.yes": "はい",
  "common.no": "いいえ",
  "common.confirm": "確認",
  "common.success": "成功",
};

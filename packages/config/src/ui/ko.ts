import type { UIDictionary } from "./types.js";

export const ko: UIDictionary = {
  "nav.home": "홈",
  "nav.about": "소개",
  "nav.admin": "관리",
  "nav.search": "검색",
  "nav.back": "뒤로",

  "desk.tagline": "생각. 에세이. 기록.",
  "desk.readArticle": "글 읽기",
  "desk.minRead": "분 읽기",
  "desk.scrollLeft": "이전 카드",
  "desk.scrollRight": "다음 카드",
  "desk.clickToRead": "카드를 선택하여 읽기",
  "desk.focusedCard": "현재 카드",
  "desk.distanceRecord":
    "책상 너머로 · 이번 최장 {{current}} px · 역대 최고 {{best}} px",
  "desk.best": "역대 최고 {{best}} px",
  "desk.combo": "{{count}}× 콤보",
  "lightingLab.eyebrow": "책상 조명 연구 · 01",
  "lightingLab.title": "하나의 책상, 네 가지 빛",
  "lightingLab.intro":
    "같은 책상과 같은 글을 네 가지 조명 아래에서 비교합니다.",
  "lightingLab.original": "기본 조명",
  "lightingLab.window": "창가의 빛",
  "lightingLab.afternoon": "늦은 오후 햇살",
  "lightingLab.lamp": "독서등",
  "lightingLab.original.copy":
    "선택한 창빛과 비교할 수 있도록 이전 기본 조명을 유지합니다.",
  "lightingLab.window.copy":
    "한 방향에서 퍼지는 부드러운 창빛과 자연스러운 명암, 무광 종이의 질감을 유지합니다.",
  "lightingLab.afternoon.copy":
    "낮게 비치는 호박빛 햇살이 책상 위로 긴 창 그림자를 드리웁니다.",
  "lightingLab.lamp.copy":
    "페이지 위로 따뜻한 빛이 모이고 주변 공간은 고요하게 어두워집니다.",
  "lightingLab.compareOriginal": "기본 조명과 비교",
  "lightingLab.returnToCandidate": "선택한 조명으로 돌아가기",
  "lightingLab.selected": "선택한 조명",
  "lightingLab.home": "책상으로 돌아가기",
  "lightingLab.cssFallback": "CSS 조명 대체 효과",

  "reboundLab.eyebrow": "책상 움직임 연구 · 02",
  "reboundLab.title": "가장자리 스프링 저항 비교",
  "reboundLab.intro":
    "직접 가로로 스크롤하거나 같은 동작을 재생하세요. 스프링 가속도는 −kx로, 경계를 더 멀리 넘을수록 복원력이 커집니다. 세 스프링 모두 임계 감쇠를 사용해 앞뒤로 흔들리지 않습니다.",
  "reboundLab.free": "대조군 · 저항 없음",
  "reboundLab.free.copy":
    "저항 없는 대조군입니다. 화면 밖에서도 입력을 같은 거리로 따라가며 입력과 관성이 끝난 뒤에만 부드럽게 돌아옵니다.",
  "reboundLab.soft": "A · 부드러운 스프링",
  "reboundLab.soft.copy": "이동 거리가 길고 부드러운 힘으로 천천히 돌아옵니다.",
  "reboundLab.medium": "B · 중간 스프링",
  "reboundLab.medium.copy":
    "복원력이 더 뚜렷하며 이동 거리와 복귀 속도의 균형을 맞춥니다.",
  "reboundLab.firm": "C · 단단한 스프링",
  "reboundLab.firm.copy":
    "복원력이 강하고 이동 거리가 짧으며 빠르게 안정됩니다.",
  "reboundLab.selected": "가장자리 스프링 강도",
  "reboundLab.replay": "같은 동작 재생",
  "reboundLab.replayHint":
    "홈페이지는 B(k=64)를 사용합니다. 세 후보는 k만 다르며 감쇠비와 정규화 질량은 1입니다. 수동 입력 400px와 감속하는 관성 240px를 재생합니다. 직접 조작하면 재생이 중단됩니다.",
  "reboundLab.reducedMotion":
    "움직임 줄이기가 켜져 있습니다. 시각적 반동과 동작 재생은 비활성화되지만 탐색은 계속 사용할 수 있습니다.",

  "article.back": "뒤로",
  "article.share": "공유",
  "article.category": "카테고리",
  "article.tags": "태그",
  "article.published": "게시일",
  "article.updated": "수정일",

  "comment.name": "이름",
  "comment.email": "이메일",
  "comment.body": "댓글",
  "comment.submit": "제출",
  "comment.placeholder": "댓글을 작성하세요...",
  "comment.noComments": "아직 댓글이 없습니다. 첫 번째 의견을 공유해 보세요.",
  "comment.pending": "승인 대기 중",
  "comment.approved": "승인됨",
  "comment.hidden": "숨김",
  "comment.reply": "답글",
  "comment.report": "신고",
  "comment.title": "댓글",
  "comment.loading": "댓글을 불러오는 중…",
  "comment.posted": "감사합니다. 댓글이 검토를 기다리고 있습니다.",
  "comment.emailHint": "선택 사항이며 공개되지 않습니다.",
  "comment.closed": "아직 댓글을 받지 않습니다.",
  "comment.error": "전송하지 못했습니다. 다시 시도해 주세요.",

  "newsletter.title": "뉴스레터",
  "newsletter.intro":
    "쓸 만한 것이 있을 때 가끔 보내는 편지입니다. 정해진 주기는 없습니다.",
  "newsletter.emailLabel": "이메일",
  "newsletter.subscribe": "구독하기",
  "newsletter.sending": "보내는 중…",
  "newsletter.pending":
    "거의 다 됐습니다 — 받은편지함에서 확인 링크를 열어 주세요.",
  "newsletter.hint":
    "확인 메일 한 통이 갑니다. 열기 전에는 아무것도 보내지 않습니다.",
  "newsletter.error": "전송되지 않았습니다. 다시 시도해 주세요.",
  "newsletter.closed": "지금은 구독을 받을 수 없습니다.",
  "newsletter.confirmed.title": "구독 확인됨",
  "newsletter.confirmed.body":
    "이 주소가 확인되었습니다. 다음 편지가 여기로 도착합니다.",
  "newsletter.unsubscribed.title": "구독 해지됨",
  "newsletter.unsubscribed.body":
    "이 주소는 목록에서 삭제되었습니다. 더 이상 아무것도 보내지 않습니다.",
  "newsletter.invalid.title": "유효하지 않은 링크",
  "newsletter.invalid.body":
    "이 사이트가 보낸 링크가 아니거나, 더 이상 쓸 수 없습니다.",
  "newsletter.confirm.title": "구독 확인",
  "newsletter.confirm.body":
    "아래 버튼을 눌러 이 이메일 주소의 구독을 확인해 주세요.",
  "newsletter.confirm.action": "구독 확인",

  "comment.unsubscribed.title": "알림이 중지되었습니다",
  "comment.unsubscribed.body":
    "이 답글에 대한 메일은 더 이상 오지 않습니다. 사이트의 내용은 아무것도 바뀌지 않았습니다.",
  "comment.invalid.title": "유효하지 않은 링크",
  "comment.invalid.body":
    "이 사이트가 보낸 링크가 아니거나, 더 이상 쓸 수 없습니다.",

  "comment.reported": "감사합니다 — 관리자가 확인합니다.",

  "admin.title": "관리 패널",
  "admin.pendingComments": "승인 대기 댓글",
  "admin.approvedComments": "승인된 댓글",
  "admin.subscribers": "구독자",
  "admin.approve": "승인",
  "admin.hide": "숨김",
  "admin.delete": "삭제",
  "admin.spam": "스팸",
  "admin.reply": "답글",
  "admin.sendNewsletter": "메일 발송",
  "admin.status.pending": "검토 대기",
  "admin.status.approved": "승인됨",
  "admin.status.hidden": "숨김",
  "admin.status.spam": "스팸",
  "admin.status.deleted": "삭제됨",
  "admin.refresh": "새로고침",
  "admin.loading": "불러오는 중…",
  "admin.nothingHere": "{{status}} 댓글이 없습니다.",
  "admin.recentActivity": "최근 활동",
  "admin.authorBadge": "작성자",
  "admin.replyBadge": "답글",
  "admin.reachableBadge": "연락 가능",
  "admin.reachableHint": "이메일이 남아 있어 답글을 보낼 수 있습니다.",
  "admin.cancel": "취소",
  "admin.replyLabel": "사이트 작성자로 답글 — 즉시 게시됩니다",
  "admin.publishReply": "답글 게시",
  "admin.unauthorised":
    "권한이 없습니다. Cloudflare Access로 로그인하거나 ADMIN_TOKEN을 설정하세요.",
  "admin.couldNotReach": "API에 연결할 수 없습니다.",
  "admin.requestFailed": "요청 실패({{status}}).",
  "admin.actionFailed": "작업 실패({{status}}).",
  "admin.replyFailed": "답글 실패({{status}}).",
  "admin.commentStatus": "댓글 상태",

  "admin.newsletter": "뉴스레터",
  "admin.email": "이메일",
  "admin.joined": "가입일",
  "admin.noSubscribers": "아직 구독자가 없습니다.",
  "admin.subject": "제목",
  "admin.bodyHtml": "본문(HTML)",
  "admin.send": "보내기",
  "admin.sending": "보내는 중…",
  "admin.sendResult":
    "{{sent}}건 발송, {{failed}}건 실패, {{skipped}}건 건너뜀, 결과 불명 {{uncertain}}건. 남은 항목 {{queued}}건.",
  "admin.sendContinue": "캠페인 계속",
  "admin.sendComplete": "캠페인이 완료되었습니다.",
  "admin.sendUncertain":
    "결과가 불명확한 메일은 중복 발송 방지를 위해 재시도하지 않았습니다.",
  "admin.campaignStorageUnavailable":
    "이 탭에서 캠페인을 저장하거나 복원할 수 없습니다. 발송 전에 세션 저장소를 허용해 주세요.",
  "admin.mailNotConfigured":
    "메일 발송이 비활성화되었거나 설정되지 않았습니다. 이번 요청은 발송하지 않았으며 기존 캠페인은 유지됩니다.",
  "admin.subscriberStatus.pending": "확인 대기",
  "admin.subscriberStatus.active": "활성",
  "admin.subscriberStatus.unsubscribed": "해지됨",
  "admin.subscriberStatus.bounced": "반송",
  "admin.subscriberStatus.complained": "스팸 신고",

  "admin.noReports": "신고된 것이 없습니다.",
  "admin.reports": "신고 {{count}}",

  "desk.resetLayout": "책상 정리",

  "error.notFoundTitle": "페이지를 찾을 수 없습니다",
  "error.notFoundBody": "그 카드는 책상 위에 없습니다.",

  "common.loading": "로딩 중...",
  "common.error": "문제가 발생했습니다.",
  "common.close": "닫기",
  "common.open": "열기",
  "common.cancel": "취소",
  "common.save": "저장",
  "common.yes": "예",
  "common.no": "아니요",
  "common.confirm": "확인",
  "common.success": "성공",
};

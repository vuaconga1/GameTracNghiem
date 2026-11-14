/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Tiện ích đo lường sự kiện cho Google Analytics 4 (GA4)
 * Measurement ID: G-BHPHF3EMKF
 */

export const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_ID || "G-BHPHF3EMKF";

declare global {
  interface Window {
    gtag?: (
      command: "event" | "config" | "set" | "js",
      targetIdOrAction: string | Date,
      params?: Record<string, unknown>
    ) => void;
    dataLayer?: unknown[];
  }
}

/**
 * Hàm gửi sự kiện tùy chỉnh (Custom Event) bất kỳ lên GA4
 */
export function trackEvent(
  eventName: string,
  params?: Record<string, unknown>
) {
  if (typeof window !== "undefined" && typeof window.gtag === "function") {
    window.gtag("event", eventName, params);
  }
}

/**
 * 1. Sự kiện Lượt đăng ký tư vấn / Nhận tài liệu
 */
export function trackLeadGeneration(data?: {
  formName?: string;
  source?: string;
  [key: string]: unknown;
}) {
  trackEvent("generate_lead", {
    form_name: data?.formName || "Dang_Ky_Tu_Van",
    page_location: typeof window !== "undefined" ? window.location.href : "",
    ...data,
  });
}

/**
 * 2. Sự kiện Bắt đầu làm bài thi / Luyện tập
 */
export function trackQuizStart(data: {
  quizId?: string | number;
  quizTitle?: string;
  grade?: string;
  subject?: string;
  [key: string]: unknown;
}) {
  trackEvent("quiz_start", {
    quiz_id: data.quizId,
    quiz_title: data.quizTitle,
    grade: data.grade,
    subject: data.subject,
    ...data,
  });
}

/**
 * 3. Sự kiện Hoàn thành bài thi
 */
export function trackQuizComplete(data: {
  quizId?: string | number;
  quizTitle?: string;
  score?: number;
  maxScore?: number;
  percentage?: number;
  timeSpentSeconds?: number;
  [key: string]: unknown;
}) {
  trackEvent("quiz_complete", {
    quiz_id: data.quizId,
    quiz_title: data.quizTitle,
    score: data.score,
    max_score: data.maxScore,
    percentage: data.percentage,
    time_spent_seconds: data.timeSpentSeconds,
    ...data,
  });
}

/**
 * 4. Sự kiện Lượt click chuyển hướng sang Website chính (wewin.edu.vn)
 */
export function trackOutboundToMainSite(data?: {
  destinationUrl?: string;
  sourcePage?: string;
  linkText?: string;
}) {
  trackEvent("click_to_main_site", {
    destination_url: data?.destinationUrl || "https://wewin.edu.vn",
    source_page:
      data?.sourcePage ||
      (typeof window !== "undefined" ? window.location.pathname : ""),
    link_text: data?.linkText || "Trang chu WeWIN",
  });
}

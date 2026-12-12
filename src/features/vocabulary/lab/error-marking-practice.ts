import type { ErrorFocus, SentenceEdit } from "../lib/content-types/error-marking-schema";
import type { ErrorMarkingCard } from "../lib/schema";

type PracticeCard = {
  id: string;
  focus: ErrorFocus;
  level: ErrorMarkingCard["level"];
  word: string;
  vi: string;
  parts: (string | SentenceEdit)[];
};

const PRACTICE: PracticeCard[] = [
  {
    id: "lab-error-two-cats",
    focus: "basic-grammar",
    level: "A1",
    word: "My brother has two cats.",
    vi: "Anh trai tôi nuôi 2 con mèo.",
    parts: [
      "My brother ",
      {
        wrong: "have",
        right: "has",
        stroke: "wave",
        explanationVi: "Ở hiện tại đơn, “my brother” đi với “has”, giống như “he has”.",
        exampleEn: "My sister has a dog.",
      },
      " two ",
      {
        wrong: "cat",
        right: "cats",
        stroke: "double",
        explanationVi: "Có 2 con nên dùng “cats”, dạng số nhiều của “cat”.",
        exampleEn: "I saw two cats.",
      },
      ".",
    ],
  },
  {
    id: "lab-error-bought-apples",
    focus: "basic-grammar",
    level: "A2",
    word: "We bought some apples at the market yesterday.",
    vi: "Hôm_qua chúng_tôi mua vài quả táo ở chợ.",
    parts: [
      "We ",
      {
        wrong: "buy",
        right: "bought",
        stroke: "wave",
        explanationVi: "“Yesterday” đặt câu trong quá_khứ, nên “buy” đổi thành “bought”.",
        exampleEn: "We bought some bread yesterday.",
      },
      " some ",
      {
        wrong: "apple",
        right: "apples",
        stroke: "double",
        explanationVi: "“Some” ở đây chỉ vài quả táo, nên dùng danh_từ số nhiều “apples”.",
        exampleEn: "There are some oranges in the bowl.",
      },
      " at the market yesterday.",
    ],
  },
  {
    id: "lab-error-used-to-waking",
    focus: "common-misconception",
    level: "B1",
    word: "I am used to waking early, so it feels easy.",
    vi: "Tôi đã quen dậy sớm nên thấy việc đó dễ.",
    parts: [
      "I am used to ",
      {
        wrong: "wake",
        right: "waking",
        stroke: "wave",
        explanationVi:
          "“Be used to” nghĩa là “đã quen với”. Sau “to” ở đây, dùng động_từ dạng “-ing”.",
        exampleEn: "I'm used to working at night.",
      },
      " early, so it feels ",
      {
        wrong: "easily",
        right: "easy",
        stroke: "circle",
        explanationVi:
          "“Easy” mô_tả cảm_nhận sau “feels”; “easily” mô_tả cách thực_hiện hành_động.",
        exampleEn: "The new route feels easy.",
      },
      ".",
    ],
  },
  {
    id: "lab-error-despite-the-rain",
    focus: "common-misconception",
    level: "B2",
    word: "Despite the rain, we managed to finish the race.",
    vi: "Dù trời mưa, chúng_tôi vẫn hoàn_thành cuộc đua.",
    parts: [
      "Despite ",
      {
        wrong: "of ",
        right: "",
        stroke: "strike",
        explanationVi:
          "Dùng “despite the rain” hoặc “in spite of the rain”, không ghép hai cấu_trúc.",
        exampleEn: "Despite the heat, we kept walking.",
      },
      "the rain, we managed ",
      {
        wrong: "finishing",
        right: "to finish",
        stroke: "wave",
        explanationVi: "Dùng “manage to do something” khi nói đã làm được việc khó.",
        exampleEn: "We managed to catch the last bus.",
      },
      " the race.",
    ],
  },
  {
    id: "lab-error-accept-advice",
    focus: "look-alike",
    level: "B1",
    word: "Please accept my apology if I gave you the wrong advice.",
    vi: "Xin hãy nhận lời xin_lỗi nếu tôi đã khuyên bạn sai.",
    parts: [
      "Please ",
      {
        wrong: "except",
        right: "accept",
        stroke: "circle",
        explanationVi: "“Accept” là chấp_nhận. “Except” thường có nghĩa “ngoại_trừ”.",
        exampleEn: "She accepted my invitation.",
      },
      " my apology if I gave you the wrong ",
      {
        wrong: "advise",
        right: "advice",
        stroke: "wave",
        explanationVi: "Sau “the wrong”, cần danh_từ “advice”. “Advise” là động_từ “khuyên”.",
        exampleEn: "Thanks for the advice.",
      },
      ".",
    ],
  },
  {
    id: "lab-error-complement-principal",
    focus: "look-alike",
    level: "B2",
    word: "The new library will complement the campus and serve as its principal study space.",
    vi: "Thư_viện mới sẽ bổ_sung cho khuôn_viên và là nơi học_tập chính ở đó.",
    parts: [
      "The new library will ",
      {
        wrong: "compliment",
        right: "complement",
        stroke: "circle",
        explanationVi:
          "Thư_viện “bổ_sung” cho khuôn_viên, nên dùng “complement”; “compliment” là khen ngợi.",
        exampleEn: "The new wing complements the old building.",
      },
      " the campus and serve as its ",
      {
        wrong: "principle",
        right: "principal",
        stroke: "wave",
        explanationVi:
          "“Principal” ở đây nghĩa là “chính” hoặc “quan_trọng nhất”; “principle” là nguyên_tắc.",
        exampleEn: "Cost was our principal concern.",
      },
      " study space.",
    ],
  },
  {
    id: "lab-error-help-with-suitcase",
    focus: "natural-usage",
    level: "B1",
    word: "Could you help me with my suitcase for a second?",
    vi: "Bạn giúp tôi với chiếc va_li này một lát được không?",
    parts: [
      "Could you ",
      {
        wrong: "provide assistance",
        right: "help me",
        stroke: "wave",
        explanationVi: "“Help me” nghe tự_nhiên hơn khi trực_tiếp nhờ ai đó giúp.",
        exampleEn: "Could you help me with this box?",
      },
      " with my suitcase for ",
      {
        wrong: "a brief moment",
        right: "a second",
        stroke: "circle",
        explanationVi:
          "“For a second” là cách nói thân_mật cho “một lát”, không nhất_thiết đúng 1 giây.",
        exampleEn: "Can you hold this for a second?",
      },
      "?",
    ],
  },
  {
    id: "lab-error-set-up-a-meeting",
    focus: "natural-usage",
    level: "B2",
    word: "Please let me know when you're free so we can set up a meeting.",
    vi: "Bạn cho tôi biết khi nào rảnh để chúng_ta hẹn gặp nhé.",
    parts: [
      "Please ",
      {
        wrong: "notify me",
        right: "let me know",
        stroke: "wave",
        explanationVi: "“Let me know” nhẹ_nhàng hơn “notify me” khi hỏi lịch đồng_nghiệp.",
        exampleEn: "Let me know when you arrive.",
      },
      " when ",
      {
        wrong: "you are available",
        right: "you're free",
        stroke: "circle",
        explanationVi:
          "“You're free” hợp với lời nhắn thân_mật; “you are available” trang_trọng hơn.",
        exampleEn: "Call me when you're free.",
      },
      " so we can ",
      {
        wrong: "arrange",
        right: "set up",
        stroke: "double",
        explanationVi:
          "“Set up a meeting” là cách nói tự_nhiên trong công_việc, cũng có nghĩa là sắp lịch họp.",
        exampleEn: "Let's set up a call for Thursday.",
      },
      " a meeting.",
    ],
  },
  {
    id: "lab-error-see-your-point",
    focus: "natural-usage",
    level: "C1",
    word: "I don't quite agree, but I see your point.",
    vi: "Tôi không hẳn đồng_ý, nhưng tôi hiểu ý bạn.",
    parts: [
      "I ",
      {
        wrong: "disagree",
        right: "don't quite agree",
        stroke: "wave",
        explanationVi:
          "“Don't quite agree” làm dịu lời phản_đối mà không biến nó thành lời đồng_ý.",
        exampleEn: "I don't quite agree with that conclusion.",
      },
      ", but I ",
      {
        wrong: "understand your view",
        right: "see your point",
        stroke: "circle",
        explanationVi:
          "“I see your point” cho thấy bạn hiểu lập_luận của người kia, dù ý_kiến vẫn khác.",
        exampleEn: "I see your point, but I'd choose a different route.",
      },
      ".",
    ],
  },
  {
    id: "lab-error-prompt-reply",
    focus: "natural-usage",
    level: "C2",
    word: "We would appreciate a prompt reply because the delay is causing problems.",
    vi: "Mong quý_vị sớm phản_hồi vì sự chậm_trễ đang gây khó_khăn.",
    parts: [
      "We ",
      {
        wrong: "demand",
        right: "would appreciate",
        stroke: "wave",
        explanationVi:
          "“Would appreciate” giữ lời nhắc lịch_sự hơn “demand” khi muốn duy_trì quan_hệ công_việc.",
        exampleEn: "We would appreciate an update today.",
      },
      " ",
      {
        wrong: "a reply soon",
        right: "a prompt reply",
        stroke: "circle",
        explanationVi: "“A prompt reply” vẫn thể_hiện sự khẩn_trương và hợp với thư trang_trọng.",
        exampleEn: "Thank you for your prompt reply.",
      },
      " because the delay is causing problems.",
    ],
  },
  {
    id: "lab-error-sales-fell",
    focus: "ielts-precision",
    level: "B2",
    word: "Sales fell by 30% from 60 to 42 units in June.",
    vi: "Doanh_số tháng 6 giảm 30%, từ 60 xuống 42 sản_phẩm.",
    parts: [
      "Sales ",
      {
        wrong: "went down",
        right: "fell",
        stroke: "wave",
        explanationVi: "“Fell” diễn_đạt mức giảm gọn hơn “went down” khi mô_tả biểu_đồ.",
        exampleEn: "Sales fell in June.",
      },
      {
        wrong: "",
        right: " by 30%",
        stroke: "caret",
        explanationVi: "Thêm “by 30%” để nêu mức thay_đổi: giảm 18 trên mức ban_đầu là 60.",
        exampleEn: "Sales fell by 20% from 50 to 40 units.",
      },
      " from 60 to 42 units in June.",
    ],
  },
  {
    id: "lab-error-north-south",
    focus: "ielts-precision",
    level: "B2",
    word: "The figure for the North rose to 60%, whereas the South's fell to 45%.",
    vi: "Chỉ_số miền Bắc tăng lên 60%, còn miền Nam giảm xuống 45%.",
    parts: [
      "The figure for the North rose to 60%, ",
      {
        wrong: "and",
        right: "whereas",
        stroke: "circle",
        explanationVi:
          "“Whereas” làm rõ hai xu_hướng trái_ngược, thay vì chỉ nối hai số_liệu bằng “and”.",
        exampleEn: "Rent rose, whereas transport costs fell.",
      },
      " the South's ",
      {
        wrong: "went down",
        right: "fell",
        stroke: "wave",
        explanationVi: "“Rose” và “fell” tạo cặp đối_chiếu gọn, dễ theo_dõi trong cùng một câu.",
        exampleEn: "The coastal figure rose, whereas the inland figure fell.",
      },
      " to 45%.",
    ],
  },
  {
    id: "lab-error-online-classes",
    focus: "ielts-precision",
    level: "C1",
    word: "Online classes can help students because they reduce travel costs.",
    vi: "Lớp trực_tuyến có_thể giúp sinh_viên vì giảm chi_phí đi_lại.",
    parts: [
      "Online classes ",
      {
        wrong: "",
        right: "can ",
        stroke: "caret",
        explanationVi:
          "“Can” cho thấy lợi_ích này có_thể xảy ra, chứ không đúng trong mọi trường_hợp.",
        exampleEn: "Online lessons can improve access to education.",
      },
      "help students ",
      {
        wrong: "and",
        right: "because",
        stroke: "circle",
        explanationVi: "“Because” nêu rõ vì sao lớp trực_tuyến có lợi thay vì chỉ liệt_kê hai ý.",
        exampleEn: "Cycling can save money because it uses no fuel.",
      },
      " they reduce travel costs.",
    ],
  },
  {
    id: "lab-error-survey-claims",
    focus: "ielts-precision",
    level: "C2",
    word: "The survey suggests shorter commutes are associated with higher job satisfaction.",
    vi: "Khảo_sát cho thấy quãng_đường đi_làm ngắn hơn có liên_hệ với mức hài_lòng cao hơn.",
    parts: [
      "The survey ",
      {
        wrong: "proves",
        right: "suggests",
        stroke: "wave",
        explanationVi:
          "“Suggests” phù_hợp hơn khi khảo_sát gợi ra một kết_luận nhưng chưa chứng_minh được.",
        exampleEn: "The survey suggests that commuters prefer flexible hours.",
      },
      " shorter commutes ",
      {
        wrong: "cause",
        right: "are associated with",
        stroke: "circle",
        explanationVi:
          "“Are associated with” nêu mối liên_hệ, không khẳng_định rằng yếu_tố này gây ra yếu_tố kia.",
        exampleEn: "Longer commutes are associated with higher travel costs.",
      },
      " higher job satisfaction.",
    ],
  },
];

export const ADDITIONAL_ERROR_EXAMPLES = PRACTICE.map(({ vi, parts, ...card }) => ({
  ...card,
  kind: "error-marking" as const,
  defVi: vi,
  meaningVi: vi,
  segments: parts.map((part) => (typeof part === "string" ? { text: part } : part)),
}));

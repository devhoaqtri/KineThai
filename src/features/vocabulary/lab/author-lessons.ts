import {
  makeTeacherPage,
  type TeacherLessonDraft,
  type TeacherTemplateId,
} from "@/features/teacher-lessons/templates";
import type { AuthorLessonFilter, AuthorLessonLevel, AuthorTopic } from "./author-lesson-filters";

export type AuthorLesson = TeacherLessonDraft & {
  id: string;
  level: AuthorLessonLevel;
  topic: AuthorTopic;
};

type Scene = [template: TeacherTemplateId, fields?: Record<string, string>];

const line = (text: string, emphasis = ""): Scene => ["kinetic", { text, emphasis, entrance: "fade" }];
const translate = (text: string, translation: string): Scene => ["translation", { text, translation }];
const gap = (before: string, answer: string, after: string, note: string): Scene => [
  "gap",
  { before, answer, after, note },
];
const contrast = (first: string, second: string, note: string): Scene => [
  "compare",
  { first, second, note },
];

function sample(
  id: string,
  title: string,
  level: AuthorLessonLevel,
  topic: AuthorTopic,
  ...scenes: Scene[]
): AuthorLesson {
  const pages = scenes.map(([template, fields], index) =>
    makeTeacherPage(`${id}-${index + 1}`, template, fields),
  );
  return { id, title, level, topic, pages };
}

export const AUTHOR_LESSONS = [
  sample(
    "mountain-range", "Name the landscape", "A2", "vocabulary",
    line("What do you call a long line of peaks?", "peaks"),
    ["picture"],
    contrast("A mountain", "A mountain range", "Một ngọn núi khác với cả một dãy_núi."),
    gap("From the train, we saw a", "mountain range", ".", "Dãy_núi là nhiều ngọn núi nối nhau."),
  ),
  sample(
    "save-a-seat", "Could you save me a seat?", "A2", "listening",
    line("Chỗ này đông quá! Nghe xem bạn ấy nhờ gì nhé.", "Nghe"),
    ["listen"],
    contrast("Save me a seat.", "Take a seat.", "Câu đầu nhờ giữ_chỗ, câu sau mời ngồi."),
    gap("Could you save me a", "seat", "near the front?", "Dùng câu này để nhờ giữ_chỗ nhé."),
    translate("Sure. You can sit next to me.", "Được chứ. Bạn ngồi cạnh mình nhé."),
  ),
  sample(
    "arrive-at", "Arrive at or arrive to?", "B1", "grammar",
    line("You're meeting a friend at the station.", "station"),
    ["correction"],
    contrast("Arrive at the station.", "Arrive in London.", "Dùng at cho một địa_điểm, in cho thành_phố hoặc nước."),
    contrast("We got to the station.", "We arrived at the station.", "Cả hai đều đúng: get to, nhưng arrive at."),
    gap("They arrived", "in", "Vietnam yesterday.", "Trước tên nước, dùng in."),
    gap("We arrived", "at", "the hotel after dark.", "Khách_sạn là điểm đến cụ_thể, nên dùng at."),
    line("We arrived home. Trước home, không cần giới_từ.", "home"),
    translate("What time did you arrive at the airport?", "Bạn đến sân_bay lúc mấy giờ?"),
  ),
  sample(
    "daily-habits", "Little things add up", "A1", "conversation",
    line("I read a little every day.", "every"),
    translate("I walk after dinner.", "Tôi đi dạo sau bữa_tối."),
    contrast("Every day", "On Mondays", "Mỗi ngày khác với cứ thứ Hai hằng tuần."),
    gap("I drink tea", "every", "morning.", "Every morning là sáng nào cũng vậy."),
  ),
  sample(
    "library-hours", "What time does it open?", "A1", "conversation",
    line("You want to go to the library.", "library"),
    translate("What time does the library open?", "Thư_viện mở cửa lúc mấy giờ?"),
    ["translation"],
    gap("What time does it", "close", "?", "Hỏi giờ đóng cửa bằng close nhé."),
  ),
  sample(
    "borrow-or-lend", "Borrow vs. lend", "B1", "vocabulary",
    line("You need a friend's book for the weekend.", "book"),
    ["compare"],
    gap("Could I", "borrow", "your book for the weekend?", "Bạn nhận sách, nên dùng borrow."),
    gap("I'll", "lend", "you my copy.", "Bạn cho mượn sách, nên dùng lend."),
    translate("I borrowed it from Minh and lent it to Mai.", "Tôi mượn của Minh rồi cho Mai mượn."),
  ),
  sample(
    "make-a-decision", "Which verb fits a decision?", "B2", "vocabulary",
    line("Có 2 lựa_chọn. Động_từ nào đi với decision nhỉ?", "decision"),
    ["spin"],
    line("Make a decision. Nhớ cả cụm này nhé.", "Make"),
    gap("We need to", "make", "a decision by Friday.", "Đi với decision là make."),
  ),
  sample(
    "depends-on", "What does it depend on?", "B2", "grammar",
    translate("Are we still going out tomorrow?", "Ngày mai mình vẫn đi chơi chứ?"),
    ["gap"],
    contrast("It depends on the weather.", "It depends on whether it rains.", "Sau on có_thể là một cụm danh_từ hoặc mệnh_đề."),
    gap("Our start time depends", "on", "when the bus arrives.", "Trước cả mệnh_đề vẫn giữ on nhé."),
  ),
  sample(
    "decide-family", "From decide to decisive", "C1", "vocabulary",
    line("Cùng một gốc, mỗi từ làm một việc.", "gốc"),
    ["family"],
    contrast("She made a decision.", "She was decisive.", "Decision là quyết_định. Decisive tả người quyết_đoán."),
    gap("The committee was", "indecisive", "and delayed the vote.", "Indecisive là mãi chưa quyết được."),
  ),
  sample(
    "spelling-conscientious", "Spell conscientious", "C1", "vocabulary",
    ["clue", { clue: "Careful and responsible about doing your work well.", answer: "conscientious" }],
    ["spelling", { word: "conscientious", note: "Nhớ sc ở giữa, tious ở cuối nhé." }],
    contrast("Conscience", "Conscientious", "Một bên là lương_tâm, bên kia là làm việc có_tâm."),
    gap("She's a", "conscientious", "editor who checks every detail.", "Thử viết lại từ này mà không nhìn nhé."),
  ),
  sample(
    "equivocal", "An answer that gives nothing away", "C2", "vocabulary",
    line("The reply was: perhaps, under certain conditions.", "perhaps"),
    ["clue", { clue: "Open to multiple readings, often to avoid giving a clear answer.", answer: "equivocal" }],
    contrast("An equivocal reply", "An unequivocal refusal", "Một bên còn mập_mờ, bên kia từ_chối dứt_khoát."),
    gap("Asked for a yes or no, she gave an", "equivocal", "answer.", "Nghe xong vẫn chưa rõ ý cô ấy."),
  ),
  sample(
    "imply-infer", "Imply vs. infer", "C2", "vocabulary",
    line("Người nói gợi ý, người nghe tự suy ra.", "nghe"),
    contrast("The speaker implies.", "The listener infers.", "Imply là ngụ_ý; infer là tự suy ra."),
    gap("Her wording seemed to", "imply", "that the deadline had moved.", "Chính lời cô ấy gợi ra ý đó."),
    gap("From her wording, I could", "infer", "a change of plans.", "Lần này mình là người suy ra."),
  ),
  sample(
    "a-or-an", "A or an?", "A1", "grammar",
    line("Nghe âm đầu, đừng chỉ nhìn chữ đầu nhé.", "âm"),
    gap("I ate", "an", "apple.", "Nếu âm đầu là nguyên_âm, dùng an."),
    contrast("A cat", "An egg", "Cat mở đầu bằng phụ_âm, egg bằng nguyên_âm."),
    gap("I'll be there in", "an", "hour.", "Chữ h trong hour không đọc, nên dùng an."),
  ),
  sample(
    "making-plans", "Make a plan", "B1", "conversation",
    line("Mở lời bằng một lời rủ nhẹ_nhàng nhé.", "rủ"),
    translate("How about meeting after work?", "Hay là mình gặp nhau sau giờ làm?"),
    contrast("How about meeting at six?", "Shall we meet at six?", "Đều là lời rủ: how about meeting, nhưng shall we meet."),
    gap("How about", "meeting", "a little later?", "Sau how about, dùng dạng -ing nhé."),
  ),
  sample(
    "barely-made-it", "Just in time", "B2", "listening",
    line("Nghe xem họ có kịp không nhé.", "kịp"),
    ["listen", { text: "We barely made it before they closed.", meaning: "Tụi mình vừa kịp đến trước khi họ đóng cửa." }],
    contrast("We barely made it.", "We missed it.", "Câu đầu là vừa kịp, câu sau là lỡ mất."),
    gap("We", "barely", "caught the last train.", "Tụi mình vừa kịp chuyến cuối."),
  ),
  sample(
    "soft-disagreement", "Disagree with tact", "C1", "conversation",
    line("Không đồng_ý mà vẫn muốn nói_chuyện tiếp?", "tiếp"),
    contrast("You are wrong.", "I see it a little differently.", "Nói góc nhìn của mình, đừng vội bảo người kia sai."),
    translate("I see your point, but I'm not sure that follows.", "Mình hiểu ý bạn, nhưng chưa chắc có thể kết_luận như vậy."),
    gap("I see it a little", "differently", ".", "Cách nói này nhẹ hơn you’re wrong."),
    line("Nói rõ mình chưa đồng_ý chỗ nào, rồi giải_thích vì sao.", "rõ"),
  ),
] as const;

export function matchingAuthorLessons({ level, topic }: AuthorLessonFilter) {
  return AUTHOR_LESSONS.filter(
    (lesson) =>
      (level === "All" || level === lesson.level) && (topic === "all" || topic === lesson.topic),
  );
}

export function shuffleAuthorLessons(filter: AuthorLessonFilter, random = Math.random) {
  const pool = matchingAuthorLessons(filter);
  for (let i = pool.length - 1; i > 0; i--) {
    const pick = Math.floor(random() * (i + 1));
    [pool[i], pool[pick]] = [pool[pick]!, pool[i]!];
  }
  return pool;
}

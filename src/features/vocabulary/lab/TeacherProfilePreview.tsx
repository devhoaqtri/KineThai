import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, Globe2, Mail, MapPin } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { previewTeacher as teacher } from "./preview-teacher";
import { AuthorDifficultyStrip, AuthorLessonTopics } from "./AuthorLessonTopics";
import "./teacher-profile-preview.css";

const profileRoute = getRouteApi("/teacher/$handle");

export function TeacherProfilePreview() {
  const { teacherLevel } = profileRoute.useSearch();
  const navigate = profileRoute.useNavigate();
  const level = teacherLevel ?? "All";
  return (
    <main className="teacher-profile-preview">
      <div className="teacher-profile-inner">
        <header className="teacher-profile-nav">
          <Link
            to="/feed/beta"
            aria-label="Back to the feed"
            title="Back to the feed"
          >
            <ArrowLeft size={21} aria-hidden="true" />
          </Link>
          <span>Teacher profile</span>
          <small>Preview</small>
        </header>
        <div className="teacher-profile-identity">
          <Avatar className="teacher-profile-avatar" aria-hidden="true">
            <AvatarImage src={teacher.avatarUrl} alt="" />
            <AvatarFallback className="teacher-profile-initials">{teacher.initials}</AvatarFallback>
          </Avatar>
          <div>
            <p className="teacher-profile-specialty">{teacher.language} teacher</p>
            <h1>{teacher.name}</h1>
            <p className="teacher-profile-org">{teacher.organization}</p>
          </div>
        </div>
        <section aria-labelledby="teacher-about">
          <h2 id="teacher-about">About</h2>
          <p>{teacher.bio}</p>
          <p className="teacher-profile-location">
            <MapPin size={16} aria-hidden="true" />
            {teacher.location}
          </p>
        </section>
        <section className="teacher-profile-lessons" aria-labelledby="teacher-lessons">
          <h2 id="teacher-lessons">Lessons</h2>
          <AuthorDifficultyStrip
            level={level}
            onLevelChange={(next) =>
              void navigate({
                search: { teacherLevel: next === "All" ? undefined : next },
                replace: true,
                resetScroll: false,
              })
            }
          />
          <AuthorLessonTopics
            level={level}
            renderTopic={(filter, count, label) =>
              count > 0 ? (
                <Link
                  className="vocab-author-lesson"
                  to="/feed/beta"
                  search={{
                    teacherTopic: filter.topic,
                    teacherLevel: filter.level === "All" ? undefined : filter.level,
                  }}
                >
                  {label}
                </Link>
              ) : (
                <button type="button" disabled className="vocab-author-lesson">
                  {label}
                </button>
              )
            }
          />
        </section>
        <section aria-labelledby="teacher-contact">
          <h2 id="teacher-contact">Contact</h2>
          <ul className="teacher-profile-contact">
            <li>
              <a href={`mailto:${teacher.email}`}>
                <Mail size={18} aria-hidden="true" />
                <span><strong>Email</strong><small>{teacher.email}</small></span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </li>
            <li>
              <a href={teacher.website} target="_blank" rel="noopener noreferrer">
                <Globe2 size={18} aria-hidden="true" />
                <span><strong>Website</strong><small>{new URL(teacher.website).host}</small></span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </li>
          </ul>
        </section>
        <section aria-labelledby="teacher-achievements">
          <h2 id="teacher-achievements">Notable Achievements</h2>
          <ol className="teacher-profile-achievements">
            {teacher.achievements.map(({ year, title, detail }) => (
              <li key={title}>
                <time dateTime={year}>{year}</time>
                <div><h3>{title}</h3><p>{detail}</p></div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}

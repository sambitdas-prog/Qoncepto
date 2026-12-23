export type VideoChapter = {
  time_seconds: number;
  title: string;
};

export type NoteUnit = {
  id: string;
  unit_number: number;
  title: string;
  syllabus_text: string | null;
  important_topics: string[] | null;
  thumbnail_url?: string | null;
  has_pdf?: boolean;
  has_short_notes?: boolean;
};

export type Topic = {
  id: string;
  note_unit_id: string;
  topic_number: string;
  title: string;
  summary: string | null;
  is_important: boolean;
  sort_order: number;
  start_page?: number | null;
  has_video?: boolean;
  has_ppt?: boolean;
  video_title?: string | null;
  video_description?: string | null;
  video_thumbnail_url?: string | null;
  video_chapters?: VideoChapter[];
  video_duration_seconds?: number | null;
  teacher_name?: string | null;
};

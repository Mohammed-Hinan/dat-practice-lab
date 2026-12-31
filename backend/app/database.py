"""SQLite database initialization and persistence operations for DAT Practice Lab."""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

from .auth import hash_password, validate_username, verify_password
from .schemas import (
    AppSettings,
    ExamPaperRecord,
    HistoricalQuestionCreate,
    HistoricalQuestionRecord,
    HistoricalQuestionUpdate,
    PracticeAttemptCreate,
    PracticeAttemptRecord,
    PracticeAttemptUpdate,
    StoredGeneratedQuestion,
    StudyPlanProfile,
    StudyPlanProfileUpdate,
    StudyPlanTask,
    StudyPlanTaskCreate,
    StudyPlanTaskUpdate,
    VisualLearningCreate,
    VisualLearningRecord,
    WeakAreaCreate,
    WeakAreaRecord,
)


def _get_env_gemini_key() -> str:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return key
    for p in [Path(__file__).resolve().parents[1] / ".env", Path(__file__).resolve().parents[2] / ".env"]:
        if p.exists():
            for line in p.read_text().splitlines():
                if line.startswith("GEMINI_API_KEY="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def _default_db_path() -> Path:
    env_path = os.environ.get("DAT_LAB_DB_PATH")
    if env_path:
        return Path(env_path)
    backend_root = Path(__file__).resolve().parents[1]
    repo_root = Path(__file__).resolve().parents[2]
    for root in [repo_root, backend_root]:
        candidate = root / "data" / "dat_practice_lab.db"
        if candidate.exists() and candidate.stat().st_size > 0:
            return candidate

    data_dir = repo_root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir / "dat_practice_lab.db"


DEFAULT_PROFILE_CODE = "HINAN-27"


def normalize_profile_code(raw: Optional[str]) -> str:
    cleaned = "".join(
        ch for ch in str(raw or "").strip().upper() if ch.isalnum() or ch in ("-", "_")
    )[:24]
    if not cleaned or cleaned == "DEFAULT":
        return DEFAULT_PROFILE_CODE
    return cleaned


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_pg_url(url: str) -> str:
    clean = url.strip()
    if clean.startswith("postgres://"):
        return "postgresql://" + clean[len("postgres://") :]
    return clean


def _translate_sql_for_pg(sql: str) -> str:
    """Translate SQLite `?` placeholders (outside quotes) to psycopg `%s`."""
    out: List[str] = []
    in_single = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_single and i + 1 < n and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_single = not in_single
        elif ch == "?" and not in_single:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


def _split_sql_statements(script: str) -> List[str]:
    stmts: List[str] = []
    buf: List[str] = []
    in_single = False
    i = 0
    n = len(script)
    while i < n:
        ch = script[i]
        if ch == "'":
            buf.append(ch)
            if in_single and i + 1 < n and script[i + 1] == "'":
                buf.append("'")
                i += 2
                continue
            in_single = not in_single
        elif ch == ";" and not in_single:
            stmt = "".join(buf).strip()
            if stmt:
                stmts.append(stmt)
            buf = []
        else:
            buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        stmts.append(tail)
    return stmts


class _PgCompatConnection:
    """Thin wrapper giving psycopg3 Connections the same interface as sqlite3.Connection."""

    def __init__(self, raw_conn: Any) -> None:
        self._conn = raw_conn

    def execute(self, sql: str, params: Any = ()) -> Any:
        pg_sql = _translate_sql_for_pg(sql)
        cur = self._conn.cursor()
        if params is None or params == ():
            cur.execute(pg_sql)
        else:
            cur.execute(pg_sql, tuple(params) if isinstance(params, list) else params)
        return cur

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


class Database:
    """Thin, synchronous repository supporting both local SQLite and cloud PostgreSQL."""

    def __init__(
        self,
        db_path: Optional[Path] = None,
        database_url: Optional[str] = None,
    ) -> None:
        env_db_url = (
            os.environ.get("DATABASE_URL") or os.environ.get("DAT_DATABASE_URL") or ""
        ).strip()
        resolved_url = (
            database_url.strip()
            if database_url is not None
            else ("" if db_path is not None else env_db_url)
        )
        self.database_url: Optional[str] = (
            _normalize_pg_url(resolved_url) if resolved_url else None
        )
        self.is_postgres: bool = bool(self.database_url)
        self.db_path = Path(db_path) if db_path else _default_db_path()
        if not self.is_postgres:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_db()

    @contextmanager
    def connect(self) -> Iterator[Any]:
        if self.is_postgres:
            import psycopg
            from psycopg.rows import dict_row

            raw_conn = psycopg.connect(
                self.database_url,
                row_factory=dict_row,
                connect_timeout=15,
            )
            conn: Any = _PgCompatConnection(raw_conn)
        else:
            conn = sqlite3.connect(str(self.db_path), timeout=15.0)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _table_columns(self, conn: Any, table_name: str) -> set[str]:
        if self.is_postgres:
            rows = conn.execute(
                """
                SELECT column_name AS name
                FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = ?
                """,
                (table_name,),
            ).fetchall()
            return {str(r["name"]) for r in rows}
        rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
        return {str(r["name"]) for r in rows}

    def init_db(self) -> None:
        schema_sql = """
                CREATE TABLE IF NOT EXISTS settings (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    payload TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS historical_questions (
                    id TEXT PRIMARY KEY,
                    title TEXT,
                    prompt_text TEXT NOT NULL,
                    year INTEGER,
                    category TEXT NOT NULL,
                    programme_tags TEXT NOT NULL DEFAULT '[]',
                    archetypes TEXT NOT NULL DEFAULT '[]',
                    competencies TEXT NOT NULL DEFAULT '[]',
                    themes TEXT NOT NULL DEFAULT '[]',
                    marks INTEGER,
                    time_minutes INTEGER,
                    source TEXT,
                    notes TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS exam_papers (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    num_questions INTEGER NOT NULL,
                    total_time_minutes INTEGER NOT NULL,
                    difficulty TEXT NOT NULL,
                    paper_strategy TEXT NOT NULL,
                    historical_relevance TEXT NOT NULL,
                    programme_focus TEXT NOT NULL DEFAULT '[]',
                    status TEXT NOT NULL DEFAULT 'not_started',
                    elapsed_seconds INTEGER NOT NULL DEFAULT 0,
                    warnings TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS generated_questions (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    programme_tags TEXT NOT NULL,
                    archetypes TEXT NOT NULL,
                    competencies TEXT NOT NULL,
                    difficulty TEXT NOT NULL,
                    time_minutes INTEGER NOT NULL,
                    total_marks INTEGER NOT NULL,
                    scenario TEXT NOT NULL,
                    subquestions TEXT NOT NULL,
                    constraints TEXT NOT NULL,
                    sketching_requirements TEXT NOT NULL,
                    visual_sketch_prompt TEXT NOT NULL DEFAULT '',
                    visual_negative_prompt TEXT NOT NULL DEFAULT '',
                    evaluation_rubric TEXT NOT NULL,
                    practice_priority INTEGER NOT NULL,
                    priority_reason TEXT NOT NULL,
                    prediction_confidence TEXT NOT NULL,
                    historical_pattern_references TEXT NOT NULL,
                    suggested_time_split TEXT NOT NULL,
                    generation_mode TEXT NOT NULL,
                    exam_paper_id TEXT,
                    question_order INTEGER NOT NULL DEFAULT 1,
                    is_saved INTEGER NOT NULL DEFAULT 0,
                    model_used TEXT NOT NULL DEFAULT '',
                    provider_used TEXT NOT NULL DEFAULT '',
                    practice_priority_score REAL NOT NULL DEFAULT 0.0,
                    historical_evidence TEXT NOT NULL DEFAULT '[]',
                    model_interpretation TEXT NOT NULL DEFAULT '',
                    low_confidence_warning TEXT,
                    forecast_meta TEXT NOT NULL DEFAULT '',
                    image_url TEXT NOT NULL DEFAULT '',
                    exam_tag TEXT NOT NULL DEFAULT '',
                    source_type TEXT NOT NULL DEFAULT '',
                    essence_note TEXT NOT NULL DEFAULT '',
                    raw_llm_response TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (exam_paper_id) REFERENCES exam_papers(id) ON DELETE SET NULL
                );

                CREATE TABLE IF NOT EXISTS practice_attempts (
                    id TEXT PRIMARY KEY,
                    question_id TEXT,
                    question_title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    programme_tags TEXT NOT NULL DEFAULT '[]',
                    exam_paper_id TEXT,
                    time_allocated_minutes INTEGER NOT NULL DEFAULT 30,
                    time_spent_seconds INTEGER NOT NULL DEFAULT 0,
                    self_difficulty TEXT,
                    status TEXT NOT NULL DEFAULT 'completed',
                    notes TEXT NOT NULL DEFAULT '',
                    rubric_revealed INTEGER NOT NULL DEFAULT 0,
                    attempted_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS weak_areas (
                    id TEXT PRIMARY KEY,
                    area_type TEXT NOT NULL,
                    name TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'medium',
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS visual_learning_memory (
                    id TEXT PRIMARY KEY,
                    question_id TEXT,
                    question_title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    archetype TEXT NOT NULL DEFAULT '',
                    older_prompt TEXT NOT NULL DEFAULT '',
                    older_image_url TEXT NOT NULL DEFAULT '',
                    uploaded_image_url TEXT NOT NULL DEFAULT '',
                    new_image_url TEXT NOT NULL DEFAULT '',
                    what_changed TEXT NOT NULL,
                    why_changed TEXT NOT NULL,
                    actionable_guidelines TEXT NOT NULL,
                    negative_guidelines TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_visual_learning_cat ON visual_learning_memory(category);

                CREATE TABLE IF NOT EXISTS visual_library_progress (
                    subject_name TEXT PRIMARY KEY,
                    category_id TEXT NOT NULL,
                    level_1_studied INTEGER NOT NULL DEFAULT 0,
                    level_2_reproduced INTEGER NOT NULL DEFAULT 0,
                    level_3_adapted INTEGER NOT NULL DEFAULT 0,
                    drill_time_seconds INTEGER NOT NULL DEFAULT 0,
                    notes TEXT NOT NULL DEFAULT '',
                    last_practiced_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_visual_lib_cat ON visual_library_progress(category_id);

                CREATE TABLE IF NOT EXISTS part_a_attempts (
                    id TEXT PRIMARY KEY,
                    profile_code TEXT NOT NULL DEFAULT 'HINAN-27',
                    paper_id TEXT NOT NULL,
                    paper_title TEXT NOT NULL,
                    exam TEXT NOT NULL,
                    total_questions INTEGER NOT NULL,
                    attempted_count INTEGER NOT NULL,
                    correct_count INTEGER NOT NULL,
                    wrong_count INTEGER NOT NULL,
                    score REAL NOT NULL,
                    max_score REAL NOT NULL,
                    time_spent_seconds INTEGER NOT NULL,
                    section_breakdown TEXT NOT NULL DEFAULT '{}',
                    topic_breakdown TEXT NOT NULL DEFAULT '{}',
                    question_results TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_part_a_attempts_created ON part_a_attempts(created_at DESC);

                CREATE TABLE IF NOT EXISTS part_a_question_progress (
                    profile_code TEXT NOT NULL,
                    question_id TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    last_answer TEXT NOT NULL DEFAULT '',
                    attempts_count INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (profile_code, question_id)
                );
                CREATE INDEX IF NOT EXISTS idx_part_a_qprog_profile ON part_a_question_progress(profile_code, category);

                CREATE TABLE IF NOT EXISTS part_a_generated_questions (
                    id TEXT PRIMARY KEY,
                    exam TEXT NOT NULL,
                    year INTEGER NOT NULL,
                    section TEXT NOT NULL,
                    category TEXT NOT NULL,
                    subtopic TEXT NOT NULL DEFAULT '',
                    question_type TEXT NOT NULL,
                    question_text TEXT NOT NULL,
                    image_url TEXT NOT NULL DEFAULT '',
                    options TEXT NOT NULL DEFAULT '[]',
                    correct_answer TEXT NOT NULL,
                    marks REAL NOT NULL,
                    negative_marks REAL NOT NULL,
                    explanation TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS profile_saved_questions (
                    profile_code TEXT NOT NULL,
                    question_id TEXT NOT NULL,
                    saved_at TEXT NOT NULL,
                    PRIMARY KEY (profile_code, question_id)
                );
                CREATE INDEX IF NOT EXISTS idx_prof_saved_code ON profile_saved_questions(profile_code, saved_at DESC);

                CREATE TABLE IF NOT EXISTS profile_saved_items (
                    profile_code TEXT NOT NULL,
                    item_type TEXT NOT NULL,
                    item_id TEXT NOT NULL,
                    saved_at TEXT NOT NULL,
                    PRIMARY KEY (profile_code, item_type, item_id)
                );
                CREATE INDEX IF NOT EXISTS idx_prof_saved_items ON profile_saved_items(profile_code, item_type, saved_at DESC);

                CREATE TABLE IF NOT EXISTS study_plan_profiles (
                    profile_code TEXT PRIMARY KEY,
                    daily_hours REAL NOT NULL DEFAULT 3.0,
                    target_exams TEXT NOT NULL DEFAULT 'both',
                    ceed_date TEXT NOT NULL DEFAULT '2027-01-17',
                    nift_date TEXT NOT NULL DEFAULT '2027-01-10',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS study_plan_tasks (
                    id TEXT PRIMARY KEY,
                    profile_code TEXT NOT NULL,
                    plan_date TEXT NOT NULL,
                    title TEXT NOT NULL,
                    track TEXT NOT NULL DEFAULT 'part_a',
                    exam TEXT NOT NULL DEFAULT 'BOTH',
                    category TEXT NOT NULL DEFAULT '',
                    target_minutes INTEGER NOT NULL DEFAULT 20,
                    target_questions INTEGER NOT NULL DEFAULT 10,
                    action_type TEXT NOT NULL DEFAULT 'custom',
                    is_diagnostic INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'pending',
                    source TEXT NOT NULL DEFAULT 'auto',
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_study_tasks_prof_date ON study_plan_tasks(profile_code, plan_date, sort_order);

                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    profile_code TEXT NOT NULL UNIQUE,
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
                CREATE INDEX IF NOT EXISTS idx_part_a_gen_created ON part_a_generated_questions(created_at DESC);
                """
        with self.connect() as conn:
            for stmt in _split_sql_statements(schema_sql):
                conn.execute(stmt)

            # Safe additive migration for existing SQLite or PostgreSQL databases
            part_a_cols = self._table_columns(conn, "part_a_generated_questions")
            if "image_url" not in part_a_cols:
                conn.execute(
                    "ALTER TABLE part_a_generated_questions ADD COLUMN image_url TEXT NOT NULL DEFAULT ''"
                )
            attempt_cols = self._table_columns(conn, "part_a_attempts")
            if "topic_breakdown" not in attempt_cols:
                conn.execute(
                    "ALTER TABLE part_a_attempts ADD COLUMN topic_breakdown TEXT NOT NULL DEFAULT '{}'"
                )
            study_prof_cols = self._table_columns(conn, "study_plan_profiles")
            if "last_plan_date" not in study_prof_cols:
                conn.execute(
                    "ALTER TABLE study_plan_profiles ADD COLUMN last_plan_date TEXT NOT NULL DEFAULT ''"
                )
            if "last_insights_sig" not in study_prof_cols:
                conn.execute(
                    "ALTER TABLE study_plan_profiles ADD COLUMN last_insights_sig TEXT NOT NULL DEFAULT ''"
                )
            if "question_results" not in attempt_cols:
                conn.execute(
                    "ALTER TABLE part_a_attempts ADD COLUMN question_results TEXT NOT NULL DEFAULT '[]'"
                )
            if "profile_code" not in attempt_cols:
                conn.execute(
                    "ALTER TABLE part_a_attempts ADD COLUMN profile_code TEXT NOT NULL DEFAULT 'HINAN-27'"
                )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_part_a_attempts_profile ON part_a_attempts(profile_code, created_at DESC)"
            )
            pa_cols = self._table_columns(conn, "practice_attempts")
            if "profile_code" not in pa_cols:
                conn.execute(
                    "ALTER TABLE practice_attempts ADD COLUMN profile_code TEXT NOT NULL DEFAULT 'HINAN-27'"
                )
            wa_cols = self._table_columns(conn, "weak_areas")
            if "profile_code" not in wa_cols:
                conn.execute(
                    "ALTER TABLE weak_areas ADD COLUMN profile_code TEXT NOT NULL DEFAULT 'HINAN-27'"
                )
            ep_cols = self._table_columns(conn, "exam_papers")
            if "profile_code" not in ep_cols:
                conn.execute(
                    "ALTER TABLE exam_papers ADD COLUMN profile_code TEXT NOT NULL DEFAULT 'SHARED'"
                )
            conn.execute(
                "UPDATE study_plan_profiles SET nift_date = '2027-01-10' WHERE nift_date = '2027-02-07'"
            )
            cols = self._table_columns(conn, "generated_questions")
            if "visual_sketch_prompt" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN visual_sketch_prompt TEXT NOT NULL DEFAULT ''"
                )
            if "visual_negative_prompt" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN visual_negative_prompt TEXT NOT NULL DEFAULT ''"
                )
            if "forecast_meta" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN forecast_meta TEXT NOT NULL DEFAULT ''"
                )
            if "image_url" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN image_url TEXT NOT NULL DEFAULT ''"
                )
            if "exam_tag" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN exam_tag TEXT NOT NULL DEFAULT ''"
                )
            if "source_type" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN source_type TEXT NOT NULL DEFAULT ''"
                )
            if "essence_note" not in cols:
                conn.execute(
                    "ALTER TABLE generated_questions ADD COLUMN essence_note TEXT NOT NULL DEFAULT ''"
                )

    # ------------------------------------------------------------------
    # Settings
    # ------------------------------------------------------------------

    def get_settings(self) -> AppSettings:
        with self.connect() as conn:
            row = conn.execute("SELECT payload FROM settings WHERE id = 1").fetchone()
            if not row:
                default = AppSettings()
                self.save_settings(default)
                return default
            data = json.loads(row["payload"])
            st = AppSettings.model_validate(data)
            env_gemini_key = _get_env_gemini_key()
            if env_gemini_key and not st.gemini_api_key:
                st.gemini_api_key = env_gemini_key
            st.has_gemini_key = bool(st.gemini_api_key)
            st.has_groq_key = bool(st.groq_api_key)
            st.has_custom_key = bool(st.custom_api_key)
            st.has_openai_key = bool(st.openai_api_key)
            return st

    def save_settings(self, settings: AppSettings) -> AppSettings:
        now = utc_now_iso()
        # Retrieve existing settings to preserve secret keys if incoming keys are masked or omitted
        try:
            existing = self.get_settings()
        except Exception:
            existing = None

        if existing:
            secret_fields = ["gemini_api_key", "groq_api_key", "custom_api_key", "openai_api_key"]
            for field in secret_fields:
                incoming_val = getattr(settings, field, "") or ""
                existing_val = getattr(existing, field, "") or ""
                # If incoming is masked ("••••...") or blank while existing has a key, preserve existing
                if incoming_val.startswith("••••") or (not incoming_val and existing_val):
                    setattr(settings, field, existing_val)

            # Preserve working model & token safety if incoming is blank or dangerously low
            if not settings.model and existing.model:
                settings.model = existing.model
            if settings.max_tokens < 1500 and existing.max_tokens >= 1500:
                settings.max_tokens = existing.max_tokens

        settings.has_gemini_key = bool(settings.gemini_api_key)
        settings.has_groq_key = bool(settings.groq_api_key)
        settings.has_custom_key = bool(settings.custom_api_key)
        settings.has_openai_key = bool(settings.openai_api_key)

        payload = settings.model_dump_json()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO settings (id, payload, updated_at)
                VALUES (1, ?, ?)
                ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
                """,
                (payload, now),
            )
        return settings

    # ------------------------------------------------------------------
    # Historical Questions
    # ------------------------------------------------------------------

    def _row_to_historical(self, row: sqlite3.Row) -> HistoricalQuestionRecord:
        return HistoricalQuestionRecord(
            id=row["id"],
            title=row["title"],
            prompt_text=row["prompt_text"],
            year=row["year"],
            category=row["category"],
            programme_tags=json.loads(row["programme_tags"] or "[]"),
            archetypes=json.loads(row["archetypes"] or "[]"),
            competencies=json.loads(row["competencies"] or "[]"),
            themes=json.loads(row["themes"] or "[]"),
            marks=row["marks"],
            time_minutes=row["time_minutes"],
            source=row["source"],
            notes=row["notes"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def list_historical_questions(
        self,
        category: Optional[str] = None,
        programme: Optional[str] = None,
        year: Optional[int] = None,
        search: Optional[str] = None,
    ) -> List[HistoricalQuestionRecord]:
        clauses: List[str] = []
        params: List[Any] = []
        if category:
            clauses.append("category = ?")
            params.append(category)
        if year is not None:
            clauses.append("year = ?")
            params.append(year)
        if search:
            clauses.append("(LOWER(prompt_text) LIKE ? OR LOWER(COALESCE(title,'')) LIKE ? OR LOWER(COALESCE(source,'')) LIKE ?)")
            term = f"%{search.lower()}%"
            params.extend([term, term, term])
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM historical_questions {where} ORDER BY COALESCE(year, 0) DESC, created_at DESC",
                params,
            ).fetchall()
        records = [self._row_to_historical(r) for r in rows]
        if programme:
            records = [r for r in records if programme in r.programme_tags]
        return records

    def create_historical_questions_batch(self, items: List[HistoricalQuestionCreate]) -> int:
        if not items:
            return 0
        now = utc_now_iso()
        with self.connect() as conn:
            for item in items:
                conn.execute(
                    """
                    INSERT INTO historical_questions (
                        id, title, prompt_text, year, category, programme_tags,
                        archetypes, competencies, themes, marks, time_minutes,
                        source, notes, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid.uuid4()),
                        item.title,
                        item.prompt_text.strip(),
                        item.year,
                        item.category,
                        json.dumps(item.programme_tags),
                        json.dumps(item.archetypes),
                        json.dumps(item.competencies),
                        json.dumps(item.themes),
                        item.marks,
                        item.time_minutes,
                        item.source,
                        item.notes,
                        now,
                        now,
                    ),
                )
        return len(items)

    def create_historical_question(self, item: HistoricalQuestionCreate) -> HistoricalQuestionRecord:
        qid = str(uuid.uuid4())
        now = utc_now_iso()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO historical_questions (
                    id, title, prompt_text, year, category, programme_tags,
                    archetypes, competencies, themes, marks, time_minutes,
                    source, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    qid,
                    item.title,
                    item.prompt_text.strip(),
                    item.year,
                    item.category,
                    json.dumps(item.programme_tags),
                    json.dumps(item.archetypes),
                    json.dumps(item.competencies),
                    json.dumps(item.themes),
                    item.marks,
                    item.time_minutes,
                    item.source,
                    item.notes,
                    now,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM historical_questions WHERE id = ?", (qid,)).fetchone()
        return self._row_to_historical(row)

    def update_historical_question(
        self, qid: str, patch: HistoricalQuestionUpdate
    ) -> Optional[HistoricalQuestionRecord]:
        with self.connect() as conn:
            existing = conn.execute("SELECT * FROM historical_questions WHERE id = ?", (qid,)).fetchone()
            if not existing:
                return None
            rec = self._row_to_historical(existing)
            update_data = patch.model_dump(exclude_unset=True)
            merged = rec.model_copy(update=update_data)
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE historical_questions
                SET title=?, prompt_text=?, year=?, category=?, programme_tags=?,
                    archetypes=?, competencies=?, themes=?, marks=?, time_minutes=?,
                    source=?, notes=?, updated_at=?
                WHERE id=?
                """,
                (
                    merged.title,
                    merged.prompt_text.strip(),
                    merged.year,
                    merged.category,
                    json.dumps(merged.programme_tags),
                    json.dumps(merged.archetypes),
                    json.dumps(merged.competencies),
                    json.dumps(merged.themes),
                    merged.marks,
                    merged.time_minutes,
                    merged.source,
                    merged.notes,
                    now,
                    qid,
                ),
            )
            row = conn.execute("SELECT * FROM historical_questions WHERE id = ?", (qid,)).fetchone()
        return self._row_to_historical(row)

    def delete_historical_question(self, qid: str) -> bool:
        with self.connect() as conn:
            cur = conn.execute("DELETE FROM historical_questions WHERE id = ?", (qid,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Generated Questions
    # ------------------------------------------------------------------

    def _saved_ids_for_profile(
        self, conn: sqlite3.Connection, profile_code: Optional[str]
    ) -> Optional[set[str]]:
        if not profile_code:
            return None
        code = normalize_profile_code(profile_code)
        rows = conn.execute(
            "SELECT question_id FROM profile_saved_questions WHERE profile_code = ?",
            (code,),
        ).fetchall()
        return {str(r["question_id"]) for r in rows}

    def _row_to_generated(
        self, row: sqlite3.Row, saved_ids: Optional[set[str]] = None
    ) -> StoredGeneratedQuestion:
        is_saved_val = (
            row["id"] in saved_ids if saved_ids is not None else bool(row["is_saved"])
        )
        return StoredGeneratedQuestion(
            id=row["id"],
            title=row["title"],
            category=row["category"],
            programme_tags=json.loads(row["programme_tags"]),
            archetypes=json.loads(row["archetypes"]),
            competencies=json.loads(row["competencies"]),
            difficulty=row["difficulty"],
            time_minutes=row["time_minutes"],
            total_marks=row["total_marks"],
            scenario=row["scenario"],
            subquestions=json.loads(row["subquestions"]),
            constraints=json.loads(row["constraints"]),
            sketching_requirements=json.loads(row["sketching_requirements"]),
            visual_sketch_prompt=row["visual_sketch_prompt"] if "visual_sketch_prompt" in row.keys() else "",
            visual_negative_prompt=row["visual_negative_prompt"] if "visual_negative_prompt" in row.keys() else "",
            evaluation_rubric=json.loads(row["evaluation_rubric"]),
            practice_priority=row["practice_priority"],
            priority_reason=row["priority_reason"],
            prediction_confidence=row["prediction_confidence"],
            historical_pattern_references=json.loads(row["historical_pattern_references"]),
            suggested_time_split=json.loads(row["suggested_time_split"]),
            generation_mode=row["generation_mode"],
            exam_paper_id=row["exam_paper_id"],
            question_order=row["question_order"],
            is_saved=is_saved_val,
            model_used=row["model_used"],
            provider_used=row["provider_used"],
            practice_priority_score=row["practice_priority_score"],
            historical_evidence=json.loads(row["historical_evidence"] or "[]"),
            model_interpretation=row["model_interpretation"] or "",
            low_confidence_warning=row["low_confidence_warning"],
            forecast_meta=(
                json.loads(row["forecast_meta"])
                if "forecast_meta" in row.keys() and row["forecast_meta"]
                else None
            ),
            image_url=row["image_url"] if "image_url" in row.keys() else "",
            exam_tag=row["exam_tag"] if "exam_tag" in row.keys() else "",
            source_type=row["source_type"] if "source_type" in row.keys() else "",
            essence_note=row["essence_note"] if "essence_note" in row.keys() else "",
            raw_llm_response=row["raw_llm_response"],
            created_at=row["created_at"],
        )

    def save_generated_question(self, q: StoredGeneratedQuestion) -> StoredGeneratedQuestion:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO generated_questions (
                    id, title, category, programme_tags, archetypes, competencies,
                    difficulty, time_minutes, total_marks, scenario, subquestions,
                    constraints, sketching_requirements, visual_sketch_prompt, visual_negative_prompt,
                    evaluation_rubric, practice_priority, priority_reason, prediction_confidence,
                    historical_pattern_references, suggested_time_split,
                    generation_mode, exam_paper_id, question_order, is_saved,
                    model_used, provider_used, practice_priority_score,
                    historical_evidence, model_interpretation, low_confidence_warning,
                    forecast_meta, image_url, exam_tag, source_type, essence_note,
                    raw_llm_response, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    q.id,
                    q.title,
                    q.category,
                    json.dumps(q.programme_tags),
                    json.dumps(q.archetypes),
                    json.dumps(q.competencies),
                    q.difficulty,
                    q.time_minutes,
                    q.total_marks,
                    q.scenario,
                    json.dumps([sq.model_dump() for sq in q.subquestions]),
                    json.dumps(q.constraints),
                    json.dumps(q.sketching_requirements),
                    q.visual_sketch_prompt,
                    q.visual_negative_prompt,
                    json.dumps([r.model_dump() for r in q.evaluation_rubric]),
                    q.practice_priority,
                    q.priority_reason,
                    q.prediction_confidence,
                    json.dumps(q.historical_pattern_references),
                    json.dumps([t.model_dump() for t in q.suggested_time_split]),
                    q.generation_mode,
                    q.exam_paper_id,
                    q.question_order,
                    1 if q.is_saved else 0,
                    q.model_used,
                    q.provider_used,
                    q.practice_priority_score,
                    json.dumps(q.historical_evidence),
                    q.model_interpretation,
                    q.low_confidence_warning,
                    q.forecast_meta.model_dump_json() if q.forecast_meta else "",
                    q.image_url,
                    q.exam_tag,
                    q.source_type,
                    q.essence_note,
                    q.raw_llm_response,
                    q.created_at,
                ),
            )
        return q

    def list_generated_questions(
        self,
        saved_only: bool = False,
        category: Optional[str] = None,
        generation_mode: Optional[str] = None,
        limit: int = 100,
        profile_code: Optional[str] = None,
    ) -> List[StoredGeneratedQuestion]:
        clauses: List[str] = []
        params: List[Any] = []
        code = normalize_profile_code(profile_code) if profile_code else None
        if saved_only:
            if code:
                clauses.append(
                    "id IN (SELECT question_id FROM profile_saved_questions WHERE profile_code = ?)"
                )
                params.append(code)
            else:
                clauses.append("is_saved = 1")
        if category:
            clauses.append("category = ?")
            params.append(category)
        if generation_mode:
            clauses.append("generation_mode = ?")
            params.append(generation_mode)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)
        with self.connect() as conn:
            saved_ids = self._saved_ids_for_profile(conn, code)
            rows = conn.execute(
                f"SELECT * FROM generated_questions {where} ORDER BY created_at DESC LIMIT ?",
                params,
            ).fetchall()
        return [self._row_to_generated(r, saved_ids=saved_ids) for r in rows]

    def get_generated_question(
        self, qid: str, profile_code: Optional[str] = None
    ) -> Optional[StoredGeneratedQuestion]:
        with self.connect() as conn:
            saved_ids = self._saved_ids_for_profile(conn, profile_code)
            row = conn.execute("SELECT * FROM generated_questions WHERE id = ?", (qid,)).fetchone()
        return self._row_to_generated(row, saved_ids=saved_ids) if row else None

    def set_question_saved(
        self,
        qid: str,
        saved: bool,
        profile_code: Optional[str] = None,
        question_payload: Optional[Dict[str, Any]] = None,
    ) -> Optional[StoredGeneratedQuestion]:
        code = normalize_profile_code(profile_code)
        now = utc_now_iso()
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM generated_questions WHERE id = ?", (qid,)).fetchone()
            if not row and question_payload:
                try:
                    data = dict(question_payload)
                    data["id"] = qid
                    data.setdefault("created_at", now)
                    stored = StoredGeneratedQuestion(**data)
                    conn.execute(
                        """
                        INSERT INTO generated_questions (
                            id, title, category, programme_tags, archetypes, competencies,
                            difficulty, time_minutes, total_marks, scenario, subquestions,
                            constraints, sketching_requirements, visual_sketch_prompt, visual_negative_prompt,
                            evaluation_rubric, practice_priority, priority_reason, prediction_confidence,
                            historical_pattern_references, suggested_time_split,
                            generation_mode, exam_paper_id, question_order, is_saved,
                            model_used, provider_used, practice_priority_score,
                            historical_evidence, model_interpretation, low_confidence_warning,
                            forecast_meta, image_url, exam_tag, source_type, essence_note,
                            raw_llm_response, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO NOTHING
                        """,
                        (
                            stored.id,
                            stored.title,
                            stored.category,
                            json.dumps(stored.programme_tags),
                            json.dumps(stored.archetypes),
                            json.dumps(stored.competencies),
                            stored.difficulty,
                            stored.time_minutes,
                            stored.total_marks,
                            stored.scenario,
                            json.dumps([sq.model_dump() for sq in stored.subquestions]),
                            json.dumps(stored.constraints),
                            json.dumps(stored.sketching_requirements),
                            stored.visual_sketch_prompt,
                            stored.visual_negative_prompt,
                            json.dumps([r.model_dump() for r in stored.evaluation_rubric]),
                            stored.practice_priority,
                            stored.priority_reason,
                            stored.prediction_confidence,
                            json.dumps(stored.historical_pattern_references),
                            json.dumps([t.model_dump() for t in stored.suggested_time_split]),
                            stored.generation_mode,
                            stored.exam_paper_id,
                            stored.question_order,
                            1 if saved else 0,
                            stored.model_used,
                            stored.provider_used,
                            stored.practice_priority_score,
                            json.dumps(stored.historical_evidence),
                            stored.model_interpretation,
                            stored.low_confidence_warning,
                            stored.forecast_meta.model_dump_json() if stored.forecast_meta else "",
                            stored.image_url,
                            stored.exam_tag,
                            stored.source_type,
                            stored.essence_note,
                            stored.raw_llm_response,
                            stored.created_at,
                        ),
                    )
                    row = conn.execute(
                        "SELECT * FROM generated_questions WHERE id = ?", (qid,)
                    ).fetchone()
                except Exception:
                    row = None

            if not row:
                return None

            if saved:
                conn.execute(
                    """
                    INSERT INTO profile_saved_questions (profile_code, question_id, saved_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(profile_code, question_id) DO UPDATE SET saved_at = excluded.saved_at
                    """,
                    (code, qid, now),
                )
            else:
                conn.execute(
                    "DELETE FROM profile_saved_questions WHERE profile_code = ? AND question_id = ?",
                    (code, qid),
                )

            conn.execute(
                "UPDATE generated_questions SET is_saved = ? WHERE id = ?",
                (1 if saved else 0, qid),
            )
            row = conn.execute("SELECT * FROM generated_questions WHERE id = ?", (qid,)).fetchone()
            saved_ids = self._saved_ids_for_profile(conn, code)
        return self._row_to_generated(row, saved_ids=saved_ids) if row else None

    def delete_generated_question(self, qid: str, profile_code: Optional[str] = None) -> bool:
        with self.connect() as conn:
            removed_profile_save = False
            if profile_code:
                code = normalize_profile_code(profile_code)
                cur_save = conn.execute(
                    "DELETE FROM profile_saved_questions WHERE profile_code = ? AND question_id = ?",
                    (code, qid),
                )
                removed_profile_save = cur_save.rowcount > 0

            row = conn.execute(
                "SELECT exam_paper_id FROM generated_questions WHERE id = ?", (qid,)
            ).fetchone()
            if not row:
                return removed_profile_save

            still_saved = conn.execute(
                "SELECT 1 FROM profile_saved_questions WHERE question_id = ? LIMIT 1",
                (qid,),
            ).fetchone()
            if row["exam_paper_id"] or still_saved:
                return removed_profile_save or True

            conn.execute("DELETE FROM profile_saved_questions WHERE question_id = ?", (qid,))
            cur = conn.execute("DELETE FROM generated_questions WHERE id = ?", (qid,))
            return cur.rowcount > 0 or removed_profile_save

    # ------------------------------------------------------------------
    # Exam Papers
    # ------------------------------------------------------------------

    def create_exam_paper(
        self, paper: ExamPaperRecord, profile_code: Optional[str] = None
    ) -> ExamPaperRecord:
        pcode = normalize_profile_code(profile_code) if profile_code else "SHARED"
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO exam_papers (
                    id, title, num_questions, total_time_minutes, difficulty,
                    paper_strategy, historical_relevance, programme_focus,
                    status, elapsed_seconds, warnings, created_at, profile_code
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    paper.id,
                    paper.title,
                    paper.num_questions,
                    paper.total_time_minutes,
                    paper.difficulty,
                    paper.paper_strategy,
                    paper.historical_relevance,
                    json.dumps(paper.programme_focus),
                    paper.status,
                    paper.elapsed_seconds,
                    json.dumps(paper.warnings),
                    paper.created_at,
                    pcode,
                ),
            )
        return paper

    def list_exam_papers(
        self, limit: int = 30, profile_code: Optional[str] = None
    ) -> List[ExamPaperRecord]:
        with self.connect() as conn:
            saved_ids = self._saved_ids_for_profile(conn, profile_code)
            if profile_code:
                pcode = normalize_profile_code(profile_code)
                rows = conn.execute(
                    "SELECT * FROM exam_papers WHERE profile_code IN (?, 'SHARED') ORDER BY created_at DESC LIMIT ?",
                    (pcode, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM exam_papers ORDER BY created_at DESC LIMIT ?", (limit,)
                ).fetchall()
            papers: List[ExamPaperRecord] = []
            for r in rows:
                q_rows = conn.execute(
                    "SELECT * FROM generated_questions WHERE exam_paper_id = ? ORDER BY question_order ASC",
                    (r["id"],),
                ).fetchall()
                papers.append(
                    ExamPaperRecord(
                        id=r["id"],
                        title=r["title"],
                        num_questions=r["num_questions"],
                        total_time_minutes=r["total_time_minutes"],
                        difficulty=r["difficulty"],
                        paper_strategy=r["paper_strategy"],
                        historical_relevance=r["historical_relevance"],
                        programme_focus=json.loads(r["programme_focus"] or "[]"),
                        status=r["status"],
                        elapsed_seconds=r["elapsed_seconds"],
                        warnings=json.loads(r["warnings"] or "[]"),
                        created_at=r["created_at"],
                        questions=[self._row_to_generated(qr, saved_ids=saved_ids) for qr in q_rows],
                    )
                )
        return papers

    def get_exam_paper(
        self, paper_id: str, profile_code: Optional[str] = None
    ) -> Optional[ExamPaperRecord]:
        with self.connect() as conn:
            saved_ids = self._saved_ids_for_profile(conn, profile_code)
            if profile_code:
                pcode = normalize_profile_code(profile_code)
                r = conn.execute(
                    "SELECT * FROM exam_papers WHERE id = ? AND profile_code IN (?, 'SHARED')",
                    (paper_id, pcode),
                ).fetchone()
            else:
                r = conn.execute("SELECT * FROM exam_papers WHERE id = ?", (paper_id,)).fetchone()
            if not r:
                return None
            q_rows = conn.execute(
                "SELECT * FROM generated_questions WHERE exam_paper_id = ? ORDER BY question_order ASC",
                (paper_id,),
            ).fetchall()
        return ExamPaperRecord(
            id=r["id"],
            title=r["title"],
            num_questions=r["num_questions"],
            total_time_minutes=r["total_time_minutes"],
            difficulty=r["difficulty"],
            paper_strategy=r["paper_strategy"],
            historical_relevance=r["historical_relevance"],
            programme_focus=json.loads(r["programme_focus"] or "[]"),
            status=r["status"],
            elapsed_seconds=r["elapsed_seconds"],
            warnings=json.loads(r["warnings"] or "[]"),
            created_at=r["created_at"],
            questions=[self._row_to_generated(qr, saved_ids=saved_ids) for qr in q_rows],
        )

    def update_exam_paper_state(
        self,
        paper_id: str,
        status: Optional[str] = None,
        elapsed_seconds: Optional[int] = None,
        profile_code: Optional[str] = None,
    ) -> Optional[ExamPaperRecord]:
        with self.connect() as conn:
            if profile_code:
                pcode = normalize_profile_code(profile_code)
                r = conn.execute(
                    "SELECT * FROM exam_papers WHERE id = ? AND profile_code IN (?, 'SHARED')",
                    (paper_id, pcode),
                ).fetchone()
            else:
                r = conn.execute("SELECT * FROM exam_papers WHERE id = ?", (paper_id,)).fetchone()
            if not r:
                return None
            new_status = status if status is not None else r["status"]
            new_elapsed = elapsed_seconds if elapsed_seconds is not None else r["elapsed_seconds"]
            conn.execute(
                "UPDATE exam_papers SET status = ?, elapsed_seconds = ? WHERE id = ?",
                (new_status, new_elapsed, paper_id),
            )
        return self.get_exam_paper(paper_id, profile_code=profile_code)

    def delete_exam_paper(self, paper_id: str, profile_code: Optional[str] = None) -> bool:
        with self.connect() as conn:
            if profile_code:
                pcode = normalize_profile_code(profile_code)
                row = conn.execute(
                    "SELECT id FROM exam_papers WHERE id = ? AND profile_code = ?",
                    (paper_id, pcode),
                ).fetchone()
                if not row:
                    return False
            conn.execute("DELETE FROM generated_questions WHERE exam_paper_id = ?", (paper_id,))
            cur = conn.execute("DELETE FROM exam_papers WHERE id = ?", (paper_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Practice Attempts
    # ------------------------------------------------------------------

    def _row_to_attempt(self, row: sqlite3.Row) -> PracticeAttemptRecord:
        return PracticeAttemptRecord(
            id=row["id"],
            question_id=row["question_id"],
            question_title=row["question_title"],
            category=row["category"],
            programme_tags=json.loads(row["programme_tags"] or "[]"),
            exam_paper_id=row["exam_paper_id"],
            time_allocated_minutes=row["time_allocated_minutes"],
            time_spent_seconds=row["time_spent_seconds"],
            self_difficulty=row["self_difficulty"],
            status=row["status"],
            notes=row["notes"] or "",
            rubric_revealed=bool(row["rubric_revealed"]),
            attempted_at=row["attempted_at"],
        )

    def create_practice_attempt(
        self, item: PracticeAttemptCreate, profile_code: Optional[str] = None
    ) -> PracticeAttemptRecord:
        aid = str(uuid.uuid4())
        now = utc_now_iso()
        pcode = normalize_profile_code(profile_code)
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO practice_attempts (
                    id, profile_code, question_id, question_title, category, programme_tags,
                    exam_paper_id, time_allocated_minutes, time_spent_seconds,
                    self_difficulty, status, notes, rubric_revealed, attempted_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    aid,
                    pcode,
                    item.question_id,
                    item.question_title,
                    item.category,
                    json.dumps(item.programme_tags),
                    item.exam_paper_id,
                    item.time_allocated_minutes,
                    item.time_spent_seconds,
                    item.self_difficulty,
                    item.status,
                    item.notes,
                    1 if item.rubric_revealed else 0,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM practice_attempts WHERE id = ?", (aid,)).fetchone()
        return self._row_to_attempt(row)

    def list_practice_attempts(
        self,
        category: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 200,
        profile_code: Optional[str] = None,
    ) -> List[PracticeAttemptRecord]:
        clauses: List[str] = ["profile_code = ?"]
        params: List[Any] = [normalize_profile_code(profile_code)]
        if category:
            clauses.append("category = ?")
            params.append(category)
        if status:
            clauses.append("status = ?")
            params.append(status)
        where = f"WHERE {' AND '.join(clauses)}"
        params.append(limit)
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM practice_attempts {where} ORDER BY attempted_at DESC LIMIT ?",
                params,
            ).fetchall()
        return [self._row_to_attempt(r) for r in rows]

    def update_practice_attempt(
        self, aid: str, patch: PracticeAttemptUpdate, profile_code: Optional[str] = None
    ) -> Optional[PracticeAttemptRecord]:
        with self.connect() as conn:
            if profile_code:
                existing = conn.execute(
                    "SELECT * FROM practice_attempts WHERE id = ? AND profile_code = ?",
                    (aid, normalize_profile_code(profile_code)),
                ).fetchone()
            else:
                existing = conn.execute("SELECT * FROM practice_attempts WHERE id = ?", (aid,)).fetchone()
            if not existing:
                return None
            rec = self._row_to_attempt(existing)
            merged = rec.model_copy(update=patch.model_dump(exclude_unset=True))
            conn.execute(
                """
                UPDATE practice_attempts
                SET time_spent_seconds=?, self_difficulty=?, status=?, notes=?, rubric_revealed=?
                WHERE id=?
                """,
                (
                    merged.time_spent_seconds,
                    merged.self_difficulty,
                    merged.status,
                    merged.notes,
                    1 if merged.rubric_revealed else 0,
                    aid,
                ),
            )
            row = conn.execute("SELECT * FROM practice_attempts WHERE id = ?", (aid,)).fetchone()
        return self._row_to_attempt(row)

    def delete_practice_attempt(self, aid: str, profile_code: Optional[str] = None) -> bool:
        with self.connect() as conn:
            if profile_code:
                cur = conn.execute(
                    "DELETE FROM practice_attempts WHERE id = ? AND profile_code = ?",
                    (aid, normalize_profile_code(profile_code)),
                )
            else:
                cur = conn.execute("DELETE FROM practice_attempts WHERE id = ?", (aid,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Weak Areas (Manual Student Flags)
    # ------------------------------------------------------------------

    def list_weak_areas(self, profile_code: Optional[str] = None) -> List[WeakAreaRecord]:
        with self.connect() as conn:
            if profile_code:
                rows = conn.execute(
                    "SELECT * FROM weak_areas WHERE profile_code = ? ORDER BY created_at DESC",
                    (normalize_profile_code(profile_code),),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM weak_areas ORDER BY created_at DESC").fetchall()
        return [
            WeakAreaRecord(
                id=r["id"],
                area_type=r["area_type"],
                name=r["name"],
                severity=r["severity"],
                notes=r["notes"],
                created_at=r["created_at"],
            )
            for r in rows
        ]

    def create_weak_area(
        self, item: WeakAreaCreate, profile_code: Optional[str] = None
    ) -> WeakAreaRecord:
        wid = str(uuid.uuid4())
        now = utc_now_iso()
        pcode = normalize_profile_code(profile_code)
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO weak_areas (id, profile_code, area_type, name, severity, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (wid, pcode, item.area_type, item.name, item.severity, item.notes, now),
            )
            row = conn.execute("SELECT * FROM weak_areas WHERE id = ?", (wid,)).fetchone()
        return WeakAreaRecord(
            id=row["id"],
            area_type=row["area_type"],
            name=row["name"],
            severity=row["severity"],
            notes=row["notes"],
            created_at=row["created_at"],
        )

    def delete_weak_area(self, wid: str, profile_code: Optional[str] = None) -> bool:
        with self.connect() as conn:
            if profile_code:
                cur = conn.execute(
                    "DELETE FROM weak_areas WHERE id = ? AND profile_code = ?",
                    (wid, normalize_profile_code(profile_code)),
                )
            else:
                cur = conn.execute("DELETE FROM weak_areas WHERE id = ?", (wid,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Study Plan Profile & Daily Checklist Tasks
    # ------------------------------------------------------------------

    def get_study_plan_profile(self, profile_code: Optional[str] = None) -> StudyPlanProfile:
        code = normalize_profile_code(profile_code)
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM study_plan_profiles WHERE profile_code = ?",
                (code,),
            ).fetchone()
        if not row:
            return StudyPlanProfile(profile_code=code, updated_at=utc_now_iso())
        return StudyPlanProfile(
            profile_code=row["profile_code"],
            daily_hours=float(row["daily_hours"]),
            target_exams=row["target_exams"],
            ceed_date=row["ceed_date"] or "2027-01-17",
            nift_date=row["nift_date"] or "2027-01-10",
            updated_at=row["updated_at"],
        )

    def upsert_study_plan_profile(
        self, patch: StudyPlanProfileUpdate, profile_code: Optional[str] = None
    ) -> StudyPlanProfile:
        code = normalize_profile_code(profile_code)
        current = self.get_study_plan_profile(code)
        merged = current.model_copy(update=patch.model_dump(exclude_unset=True))
        now = utc_now_iso()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO study_plan_profiles (
                    profile_code, daily_hours, target_exams, ceed_date, nift_date, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(profile_code) DO UPDATE SET
                    daily_hours = excluded.daily_hours,
                    target_exams = excluded.target_exams,
                    ceed_date = excluded.ceed_date,
                    nift_date = excluded.nift_date,
                    updated_at = excluded.updated_at
                """,
                (
                    code,
                    float(merged.daily_hours),
                    merged.target_exams,
                    merged.ceed_date,
                    merged.nift_date,
                    now,
                ),
            )
        return self.get_study_plan_profile(code)

    def get_study_plan_insights_state(
        self, profile_code: Optional[str] = None
    ) -> tuple[str, str]:
        code = normalize_profile_code(profile_code)
        with self.connect() as conn:
            row = conn.execute(
                "SELECT last_plan_date, last_insights_sig FROM study_plan_profiles WHERE profile_code = ?",
                (code,),
            ).fetchone()
        if not row:
            return ("", "")
        return (str(row["last_plan_date"] or ""), str(row["last_insights_sig"] or ""))

    def set_study_plan_insights_state(
        self, plan_date: str, insights_sig: str, profile_code: Optional[str] = None
    ) -> None:
        code = normalize_profile_code(profile_code)
        prof = self.get_study_plan_profile(code)
        now = utc_now_iso()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO study_plan_profiles (
                    profile_code, daily_hours, target_exams, ceed_date, nift_date, updated_at,
                    last_plan_date, last_insights_sig
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(profile_code) DO UPDATE SET
                    last_plan_date = excluded.last_plan_date,
                    last_insights_sig = excluded.last_insights_sig
                """,
                (
                    code,
                    float(prof.daily_hours),
                    prof.target_exams,
                    prof.ceed_date,
                    prof.nift_date,
                    now,
                    plan_date[:10],
                    insights_sig,
                ),
            )

    def _row_to_study_task(self, row: sqlite3.Row) -> StudyPlanTask:
        return StudyPlanTask(
            id=row["id"],
            profile_code=row["profile_code"],
            plan_date=row["plan_date"],
            title=row["title"],
            track=row["track"],
            exam=row["exam"],
            category=row["category"],
            target_minutes=int(row["target_minutes"]),
            target_questions=int(row["target_questions"]),
            action_type=row["action_type"],
            is_diagnostic=bool(row["is_diagnostic"]),
            status=row["status"],
            source=row["source"],
            sort_order=int(row["sort_order"]),
            notes=row["notes"] or "",
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def list_study_plan_tasks(
        self, plan_date: str, profile_code: Optional[str] = None
    ) -> List[StudyPlanTask]:
        code = normalize_profile_code(profile_code)
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM study_plan_tasks
                WHERE profile_code = ? AND plan_date = ?
                ORDER BY sort_order ASC, created_at ASC
                """,
                (code, plan_date),
            ).fetchall()
        return [self._row_to_study_task(r) for r in rows]

    def save_study_plan_tasks_batch(self, tasks: List[StudyPlanTask]) -> None:
        if not tasks:
            return
        with self.connect() as conn:
            for t in tasks:
                conn.execute(
                    """
                    INSERT INTO study_plan_tasks (
                        id, profile_code, plan_date, title, track, exam, category,
                        target_minutes, target_questions, action_type, is_diagnostic,
                        status, source, sort_order, notes, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        profile_code = excluded.profile_code,
                        plan_date = excluded.plan_date,
                        title = excluded.title,
                        track = excluded.track,
                        exam = excluded.exam,
                        category = excluded.category,
                        target_minutes = excluded.target_minutes,
                        target_questions = excluded.target_questions,
                        action_type = excluded.action_type,
                        is_diagnostic = excluded.is_diagnostic,
                        status = excluded.status,
                        source = excluded.source,
                        sort_order = excluded.sort_order,
                        notes = excluded.notes,
                        updated_at = excluded.updated_at
                    """,
                    (
                        t.id,
                        normalize_profile_code(t.profile_code),
                        t.plan_date,
                        t.title,
                        t.track,
                        t.exam,
                        t.category,
                        t.target_minutes,
                        t.target_questions,
                        t.action_type,
                        1 if t.is_diagnostic else 0,
                        t.status,
                        t.source,
                        t.sort_order,
                        t.notes,
                        t.created_at or utc_now_iso(),
                        t.updated_at or utc_now_iso(),
                    ),
                )

    def clear_pending_auto_tasks(
        self,
        plan_date: str,
        profile_code: Optional[str] = None,
        keep_completed: bool = True,
        keep_manual: bool = True,
    ) -> None:
        code = normalize_profile_code(profile_code)
        clauses = ["profile_code = ?", "plan_date = ?"]
        if keep_completed:
            clauses.append("status NOT IN ('completed', 'skipped')")
        if keep_manual:
            clauses.append("source != 'manual'")
        with self.connect() as conn:
            conn.execute(f"DELETE FROM study_plan_tasks WHERE {' AND '.join(clauses)}", (code, plan_date))

    def create_study_plan_task(
        self, item: StudyPlanTaskCreate, default_date: str, profile_code: Optional[str] = None
    ) -> StudyPlanTask:
        code = normalize_profile_code(profile_code)
        pdate = (item.plan_date or default_date)[:10]
        existing = self.list_study_plan_tasks(pdate, code)
        next_order = (max((t.sort_order for t in existing), default=-1) + 1)
        now = utc_now_iso()
        tid = str(uuid.uuid4())
        task = StudyPlanTask(
            id=tid,
            profile_code=code,
            plan_date=pdate,
            title=item.title.strip(),
            track=item.track,
            exam=item.exam,
            category=item.category,
            target_minutes=item.target_minutes,
            target_questions=item.target_questions,
            action_type=item.action_type,
            is_diagnostic=item.is_diagnostic,
            status="pending",
            source="manual",
            sort_order=next_order,
            notes=item.notes,
            created_at=now,
            updated_at=now,
        )
        self.save_study_plan_tasks_batch([task])
        return task

    def update_study_plan_task(
        self, task_id: str, patch: StudyPlanTaskUpdate, profile_code: Optional[str] = None
    ) -> Optional[StudyPlanTask]:
        code = normalize_profile_code(profile_code)
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM study_plan_tasks WHERE id = ? AND profile_code = ?",
                (task_id, code),
            ).fetchone()
            if not row:
                return None
            cur = self._row_to_study_task(row)
            patch_dict = patch.model_dump(exclude_unset=True)
            content_keys = {
                "title",
                "track",
                "exam",
                "category",
                "target_minutes",
                "target_questions",
                "action_type",
                "notes",
            }
            next_source = "manual" if any(k in patch_dict for k in content_keys) else cur.source
            merged = cur.model_copy(update={**patch_dict, "source": next_source})
            now = utc_now_iso()
            conn.execute(
                """
                UPDATE study_plan_tasks
                SET title=?, track=?, exam=?, category=?, target_minutes=?, target_questions=?,
                    action_type=?, status=?, source=?, sort_order=?, notes=?, updated_at=?
                WHERE id=? AND profile_code=?
                """,
                (
                    merged.title,
                    merged.track,
                    merged.exam,
                    merged.category,
                    merged.target_minutes,
                    merged.target_questions,
                    merged.action_type,
                    merged.status,
                    merged.source,
                    merged.sort_order,
                    merged.notes,
                    now,
                    task_id,
                    code,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM study_plan_tasks WHERE id = ? AND profile_code = ?",
                (task_id, code),
            ).fetchone()
        return self._row_to_study_task(updated) if updated else None

    def delete_study_plan_task(
        self, task_id: str, profile_code: Optional[str] = None
    ) -> bool:
        code = normalize_profile_code(profile_code)
        with self.connect() as conn:
            cur = conn.execute(
                "DELETE FROM study_plan_tasks WHERE id = ? AND profile_code = ?",
                (task_id, code),
            )
            return cur.rowcount > 0

    def _iso_to_local_date(self, iso_str: str, tz_offset_minutes: int) -> str:
        raw = str(iso_str or "").strip()
        if not raw:
            return ""
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            local_dt = dt - timedelta(minutes=tz_offset_minutes)
            return local_dt.date().isoformat()
        except Exception:
            return raw[:10]

    def get_daily_receipt_summary(
        self,
        receipt_date: str,
        profile_code: Optional[str] = None,
        tz_offset_minutes: int = -330,
    ) -> Dict[str, Any]:
        code = normalize_profile_code(profile_code)
        target_date = receipt_date[:10]
        prof = self.get_study_plan_profile(code)
        offset = max(-840, min(840, int(tz_offset_minutes)))

        items: List[Dict[str, Any]] = []
        active_dates_set = set()
        task_minutes = 0
        cbt_minutes = 0
        sketch_minutes = 0

        with self.connect() as conn:
            task_rows = conn.execute(
                """
                SELECT title, track, exam, category, target_minutes, plan_date, status
                FROM study_plan_tasks
                WHERE profile_code = ? AND status = 'completed'
                ORDER BY sort_order ASC, updated_at ASC
                """,
                (code,),
            ).fetchall()

            completed_tasks_count = 0
            for r in task_rows:
                pdate = str(r["plan_date"] or "")[:10]
                if pdate:
                    active_dates_set.add(pdate)
                if pdate == target_date:
                    completed_tasks_count += 1
                    mins = max(1, int(r["target_minutes"] or 0))
                    task_minutes += mins
                    detail = str(r["category"] or r["exam"] or r["track"] or "Task").strip()
                    items.append(
                        {
                            "label": str(r["title"]),
                            "detail": detail,
                            "minutes": mins,
                            "kind": "task",
                        }
                    )

            cbt_rows = conn.execute(
                """
                SELECT paper_title, exam, attempted_count, correct_count, score, max_score,
                       time_spent_seconds, created_at
                FROM part_a_attempts
                WHERE profile_code = ?
                ORDER BY created_at ASC
                """,
                (code,),
            ).fetchall()

            cbt_mocks_count = 0
            cbt_q_total = 0
            for r in cbt_rows:
                ldate = self._iso_to_local_date(r["created_at"], offset)
                if ldate:
                    active_dates_set.add(ldate)
                if ldate == target_date:
                    cbt_mocks_count += 1
                    attempted = int(r["attempted_count"] or 0)
                    correct = int(r["correct_count"] or 0)
                    cbt_q_total += attempted
                    mins = max(1, round(int(r["time_spent_seconds"] or 0) / 60)) if int(r["time_spent_seconds"] or 0) > 0 else 15
                    cbt_minutes += mins
                    items.append(
                        {
                            "label": f"{r['exam']} CBT · {r['paper_title']}",
                            "detail": f"{correct}/{attempted} right",
                            "minutes": mins,
                            "kind": "cbt",
                        }
                    )

            prog_rows = conn.execute(
                """
                SELECT category, status, updated_at
                FROM part_a_question_progress
                WHERE profile_code = ?
                """,
                (code,),
            ).fetchall()

            part_a_questions_count = 0
            part_a_correct_count = 0
            pa_by_cat: Dict[str, Dict[str, int]] = {}
            for r in prog_rows:
                ldate = self._iso_to_local_date(r["updated_at"], offset)
                if ldate:
                    active_dates_set.add(ldate)
                if ldate == target_date:
                    part_a_questions_count += 1
                    is_correct = str(r["status"] or "").lower() == "correct"
                    if is_correct:
                        part_a_correct_count += 1
                    cat = str(r["category"] or "Part A Drill").strip() or "Part A Drill"
                    bucket = pa_by_cat.setdefault(cat, {"total": 0, "correct": 0})
                    bucket["total"] += 1
                    if is_correct:
                        bucket["correct"] += 1

            # Summarize standalone Part A drill topics if more Qs were practiced than covered by CBTs
            if part_a_questions_count > 0:
                extra_qs = max(0, part_a_questions_count - cbt_q_total)
                if extra_qs > 0 or cbt_mocks_count == 0:
                    sorted_cats = sorted(pa_by_cat.items(), key=lambda kv: kv[1]["total"], reverse=True)
                    for cat, stats in sorted_cats[:3]:
                        est_mins = max(2, round(stats["total"] * 1.3))
                        items.append(
                            {
                                "label": f"Part A · {cat}",
                                "detail": f"{stats['correct']}/{stats['total']} right",
                                "minutes": est_mins,
                                "kind": "part_a",
                            }
                        )
                    if len(sorted_cats) > 3:
                        rest_total = sum(s["total"] for _, s in sorted_cats[3:])
                        rest_correct = sum(s["correct"] for _, s in sorted_cats[3:])
                        items.append(
                            {
                                "label": f"Part A · {len(sorted_cats) - 3} more topics",
                                "detail": f"{rest_correct}/{rest_total} right",
                                "minutes": max(2, round(rest_total * 1.3)),
                                "kind": "part_a",
                            }
                        )

            pb_rows = conn.execute(
                """
                SELECT question_title, category, time_spent_seconds, attempted_at
                FROM practice_attempts
                WHERE profile_code = ?
                ORDER BY attempted_at ASC
                """,
                (code,),
            ).fetchall()

            sketches_logged_count = 0
            for r in pb_rows:
                ldate = self._iso_to_local_date(r["attempted_at"], offset)
                if ldate:
                    active_dates_set.add(ldate)
                if ldate == target_date:
                    sketches_logged_count += 1
                    secs = int(r["time_spent_seconds"] or 0)
                    mins = max(5, round(secs / 60)) if secs > 0 else 15
                    sketch_minutes += mins
                    items.append(
                        {
                            "label": str(r["question_title"] or "Studio Sketch"),
                            "detail": str(r["category"] or "Part B Sketch"),
                            "minutes": mins,
                            "kind": "sketch",
                        }
                    )

        drill_extra_qs = max(0, part_a_questions_count - cbt_q_total)
        drill_minutes = max(2, round(drill_extra_qs * 1.3)) if drill_extra_qs > 0 else 0
        logged_work_minutes = cbt_minutes + sketch_minutes + drill_minutes
        total_minutes = max(task_minutes, logged_work_minutes)

        return {
            "receipt_date": target_date,
            "profile": prof,
            "completed_tasks_count": completed_tasks_count,
            "part_a_questions_count": part_a_questions_count,
            "part_a_correct_count": part_a_correct_count,
            "cbt_mocks_count": cbt_mocks_count,
            "sketches_logged_count": sketches_logged_count,
            "total_minutes": total_minutes,
            "items": items,
            "active_dates": sorted(active_dates_set),
        }

    def get_calendar_month_summary(
        self,
        year: int,
        month: int,
        profile_code: Optional[str] = None,
        tz_offset_minutes: int = -330,
    ) -> Dict[str, Any]:
        from datetime import date as _date

        code = normalize_profile_code(profile_code)
        prof = self.get_study_plan_profile(code)
        offset = max(-840, min(840, int(tz_offset_minutes)))
        safe_y = max(2020, min(2040, int(year)))
        safe_m = max(1, min(12, int(month)))
        first_day = _date(safe_y, safe_m, 1)
        win_start = (first_day - timedelta(days=7)).isoformat()
        win_end = (first_day + timedelta(days=45)).isoformat()

        buckets: Dict[str, Dict[str, Any]] = {}

        def _ensure(d: str) -> Dict[str, Any]:
            if d not in buckets:
                buckets[d] = {
                    "date": d,
                    "completed_tasks_count": 0,
                    "part_a_questions_count": 0,
                    "part_a_correct_count": 0,
                    "cbt_mocks_count": 0,
                    "sketches_logged_count": 0,
                    "total_minutes": 0,
                    "items": [],
                    "_task_mins": 0,
                    "_cbt_mins": 0,
                    "_sketch_mins": 0,
                    "_cbt_q": 0,
                    "_pa_cats": {},
                }
            return buckets[d]

        with self.connect() as conn:
            task_rows = conn.execute(
                """
                SELECT title, track, exam, category, target_minutes, plan_date
                FROM study_plan_tasks
                WHERE profile_code = ? AND status = 'completed'
                  AND plan_date >= ? AND plan_date <= ?
                ORDER BY sort_order ASC, updated_at ASC
                """,
                (code, win_start, win_end),
            ).fetchall()

            for r in task_rows:
                pdate = str(r["plan_date"] or "")[:10]
                if not pdate:
                    continue
                b = _ensure(pdate)
                mins = max(1, int(r["target_minutes"] or 0))
                b["completed_tasks_count"] += 1
                b["_task_mins"] += mins
                b["items"].append(
                    {
                        "label": str(r["title"]),
                        "detail": str(r["category"] or r["exam"] or r["track"] or "Task").strip(),
                        "minutes": mins,
                        "kind": "task",
                    }
                )

            cbt_rows = conn.execute(
                """
                SELECT paper_title, exam, attempted_count, correct_count,
                       time_spent_seconds, created_at
                FROM part_a_attempts
                WHERE profile_code = ?
                ORDER BY created_at ASC
                """,
                (code,),
            ).fetchall()

            for r in cbt_rows:
                ldate = self._iso_to_local_date(r["created_at"], offset)
                if not ldate or ldate < win_start or ldate > win_end:
                    continue
                b = _ensure(ldate)
                attempted = int(r["attempted_count"] or 0)
                correct = int(r["correct_count"] or 0)
                mins = (
                    max(1, round(int(r["time_spent_seconds"] or 0) / 60))
                    if int(r["time_spent_seconds"] or 0) > 0
                    else 15
                )
                b["cbt_mocks_count"] += 1
                b["_cbt_q"] += attempted
                b["_cbt_mins"] += mins
                b["items"].append(
                    {
                        "label": f"{r['exam']} CBT · {r['paper_title']}",
                        "detail": f"{correct}/{attempted} right",
                        "minutes": mins,
                        "kind": "cbt",
                    }
                )

            prog_rows = conn.execute(
                """
                SELECT category, status, updated_at
                FROM part_a_question_progress
                WHERE profile_code = ?
                """,
                (code,),
            ).fetchall()

            for r in prog_rows:
                ldate = self._iso_to_local_date(r["updated_at"], offset)
                if not ldate or ldate < win_start or ldate > win_end:
                    continue
                b = _ensure(ldate)
                b["part_a_questions_count"] += 1
                is_correct = str(r["status"] or "").lower() == "correct"
                if is_correct:
                    b["part_a_correct_count"] += 1
                cat = str(r["category"] or "Part A Drill").strip() or "Part A Drill"
                cat_stat = b["_pa_cats"].setdefault(cat, {"total": 0, "correct": 0})
                cat_stat["total"] += 1
                if is_correct:
                    cat_stat["correct"] += 1

            pb_rows = conn.execute(
                """
                SELECT question_title, category, time_spent_seconds, attempted_at
                FROM practice_attempts
                WHERE profile_code = ?
                ORDER BY attempted_at ASC
                """,
                (code,),
            ).fetchall()

            for r in pb_rows:
                ldate = self._iso_to_local_date(r["attempted_at"], offset)
                if not ldate or ldate < win_start or ldate > win_end:
                    continue
                b = _ensure(ldate)
                secs = int(r["time_spent_seconds"] or 0)
                mins = max(5, round(secs / 60)) if secs > 0 else 15
                b["sketches_logged_count"] += 1
                b["_sketch_mins"] += mins
                b["items"].append(
                    {
                        "label": str(r["question_title"] or "Studio Sketch"),
                        "detail": str(r["category"] or "Part B Sketch"),
                        "minutes": mins,
                        "kind": "sketch",
                    }
                )

        days_out: Dict[str, Dict[str, Any]] = {}
        for d, b in buckets.items():
            pa_total = b["part_a_questions_count"]
            extra_qs = max(0, pa_total - b["_cbt_q"])
            if pa_total > 0 and (extra_qs > 0 or b["cbt_mocks_count"] == 0):
                sorted_cats = sorted(
                    b["_pa_cats"].items(), key=lambda kv: kv[1]["total"], reverse=True
                )
                for cat, stats in sorted_cats[:3]:
                    b["items"].append(
                        {
                            "label": f"Part A · {cat}",
                            "detail": f"{stats['correct']}/{stats['total']} right",
                            "minutes": max(2, round(stats["total"] * 1.3)),
                            "kind": "part_a",
                        }
                    )
                if len(sorted_cats) > 3:
                    rest_total = sum(s["total"] for _, s in sorted_cats[3:])
                    rest_correct = sum(s["correct"] for _, s in sorted_cats[3:])
                    b["items"].append(
                        {
                            "label": f"Part A · {len(sorted_cats) - 3} more topics",
                            "detail": f"{rest_correct}/{rest_total} right",
                            "minutes": max(2, round(rest_total * 1.3)),
                            "kind": "part_a",
                        }
                    )

            drill_mins = max(2, round(extra_qs * 1.3)) if extra_qs > 0 else 0
            logged_mins = b["_cbt_mins"] + b["_sketch_mins"] + drill_mins
            days_out[d] = {
                "date": b["date"],
                "completed_tasks_count": b["completed_tasks_count"],
                "part_a_questions_count": b["part_a_questions_count"],
                "part_a_correct_count": b["part_a_correct_count"],
                "cbt_mocks_count": b["cbt_mocks_count"],
                "sketches_logged_count": b["sketches_logged_count"],
                "total_minutes": max(b["_task_mins"], logged_mins),
                "items": b["items"],
            }

        return {
            "year": safe_y,
            "month": safe_m,
            "profile": prof,
            "days": days_out,
        }

    # ------------------------------------------------------------------
    # Per-User Saved Part A, Historical & DNA Questions
    # ------------------------------------------------------------------

    def get_saved_items(self, profile_code: Optional[str] = None) -> Dict[str, Any]:
        code = normalize_profile_code(profile_code)
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT item_type, item_id FROM profile_saved_items
                WHERE profile_code = ?
                ORDER BY saved_at DESC
                """,
                (code,),
            ).fetchall()
        out: Dict[str, Any] = {
            "profile_code": code,
            "part_a_ids": [],
            "historical_ids": [],
            "dna_ids": [],
        }
        for r in rows:
            t = r["item_type"]
            iid = str(r["item_id"])
            if t == "part_a":
                out["part_a_ids"].append(iid)
            elif t == "historical":
                out["historical_ids"].append(iid)
            elif t == "dna":
                out["dna_ids"].append(iid)
        return out

    def set_saved_item(
        self,
        item_type: str,
        item_id: str,
        saved: bool,
        profile_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        code = normalize_profile_code(profile_code)
        now = utc_now_iso()
        with self.connect() as conn:
            if saved:
                conn.execute(
                    """
                    INSERT INTO profile_saved_items (profile_code, item_type, item_id, saved_at)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(profile_code, item_type, item_id) DO UPDATE SET saved_at = excluded.saved_at
                    """,
                    (code, item_type, item_id, now),
                )
            else:
                conn.execute(
                    """
                    DELETE FROM profile_saved_items
                    WHERE profile_code = ? AND item_type = ? AND item_id = ?
                    """,
                    (code, item_type, item_id),
                )
        return self.get_saved_items(code)

    def sync_saved_items(
        self,
        part_a_ids: List[str],
        historical_ids: List[str],
        dna_ids: List[str],
        profile_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        code = normalize_profile_code(profile_code)
        now = utc_now_iso()
        with self.connect() as conn:
            for item_type, ids in (
                ("part_a", part_a_ids),
                ("historical", historical_ids),
                ("dna", dna_ids),
            ):
                for iid in ids:
                    clean = str(iid or "").strip()
                    if not clean:
                        continue
                    conn.execute(
                        """
                        INSERT INTO profile_saved_items (profile_code, item_type, item_id, saved_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(profile_code, item_type, item_id) DO NOTHING
                        """,
                        (code, item_type, clean, now),
                    )
        return self.get_saved_items(code)

    # ------------------------------------------------------------------
    # Visual Learning Memory (Continuous Student Exemplar Adaptation)
    # ------------------------------------------------------------------

    def save_visual_learning(self, item: VisualLearningCreate) -> VisualLearningRecord:
        lid = str(uuid.uuid4())
        now = utc_now_iso()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO visual_learning_memory (
                    id, question_id, question_title, category, archetype,
                    older_prompt, older_image_url, uploaded_image_url, new_image_url,
                    what_changed, why_changed, actionable_guidelines, negative_guidelines, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    lid,
                    item.question_id,
                    item.question_title,
                    item.category,
                    item.archetype,
                    item.older_prompt,
                    item.older_image_url,
                    item.uploaded_image_url,
                    item.new_image_url,
                    item.what_changed,
                    item.why_changed,
                    item.actionable_guidelines,
                    item.negative_guidelines,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM visual_learning_memory WHERE id = ?", (lid,)).fetchone()
        return VisualLearningRecord(
            id=row["id"],
            question_id=row["question_id"],
            question_title=row["question_title"],
            category=row["category"],
            archetype=row["archetype"],
            older_prompt=row["older_prompt"],
            older_image_url=row["older_image_url"],
            uploaded_image_url=row["uploaded_image_url"],
            new_image_url=row["new_image_url"],
            what_changed=row["what_changed"],
            why_changed=row["why_changed"],
            actionable_guidelines=row["actionable_guidelines"],
            negative_guidelines=row["negative_guidelines"],
            created_at=row["created_at"],
        )

    def list_visual_learning(
        self, category: Optional[str] = None, limit: int = 50
    ) -> List[VisualLearningRecord]:
        with self.connect() as conn:
            if category:
                rows = conn.execute(
                    "SELECT * FROM visual_learning_memory WHERE category = ? ORDER BY created_at DESC LIMIT ?",
                    (category, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM visual_learning_memory ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        return [
            VisualLearningRecord(
                id=r["id"],
                question_id=r["question_id"],
                question_title=r["question_title"],
                category=r["category"],
                archetype=r["archetype"],
                older_prompt=r["older_prompt"],
                older_image_url=r["older_image_url"],
                uploaded_image_url=r["uploaded_image_url"],
                new_image_url=r["new_image_url"],
                what_changed=r["what_changed"],
                why_changed=r["why_changed"],
                actionable_guidelines=r["actionable_guidelines"],
                negative_guidelines=r["negative_guidelines"],
                created_at=r["created_at"],
            )
            for r in rows
        ]

    def get_active_learned_rules_for_category(
        self, category: str, limit: int = 4
    ) -> List[VisualLearningRecord]:
        return self.list_visual_learning(category=category, limit=limit)

    def delete_visual_learning(self, record_id: str) -> bool:
        with self.connect() as conn:
            cur = conn.execute("DELETE FROM visual_learning_memory WHERE id = ?", (record_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Visual Library Progression & Catalogue Operations
    # ------------------------------------------------------------------

    def get_visual_library_progress(self) -> Dict[str, Dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute("SELECT * FROM visual_library_progress").fetchall()
        return {
            r["subject_name"]: {
                "subject_name": r["subject_name"],
                "category_id": r["category_id"],
                "level_1_studied": bool(r["level_1_studied"]),
                "level_2_reproduced": bool(r["level_2_reproduced"]),
                "level_3_adapted": bool(r["level_3_adapted"]),
                "drill_time_seconds": r["drill_time_seconds"],
                "notes": r["notes"],
                "last_practiced_at": r["last_practiced_at"],
            }
            for r in rows
        }

    def update_visual_library_progress(
        self,
        subject_name: str,
        category_id: str,
        level_1_studied: Optional[bool] = None,
        level_2_reproduced: Optional[bool] = None,
        level_3_adapted: Optional[bool] = None,
        drill_time_seconds: Optional[int] = None,
        notes: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        with self.connect() as conn:
            existing = conn.execute(
                "SELECT * FROM visual_library_progress WHERE subject_name = ?",
                (subject_name,),
            ).fetchone()

            l1 = int(level_1_studied) if level_1_studied is not None else (existing["level_1_studied"] if existing else 0)
            l2 = int(level_2_reproduced) if level_2_reproduced is not None else (existing["level_2_reproduced"] if existing else 0)
            l3 = int(level_3_adapted) if level_3_adapted is not None else (existing["level_3_adapted"] if existing else 0)
            drill_time = drill_time_seconds if drill_time_seconds is not None else (existing["drill_time_seconds"] if existing else 0)
            n = notes if notes is not None else (existing["notes"] if existing else "")

            conn.execute(
                """
                INSERT INTO visual_library_progress (
                    subject_name, category_id, level_1_studied, level_2_reproduced, level_3_adapted, drill_time_seconds, notes, last_practiced_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(subject_name) DO UPDATE SET
                    level_1_studied = excluded.level_1_studied,
                    level_2_reproduced = excluded.level_2_reproduced,
                    level_3_adapted = excluded.level_3_adapted,
                    drill_time_seconds = excluded.drill_time_seconds,
                    notes = excluded.notes,
                    last_practiced_at = excluded.last_practiced_at
                """,
                (subject_name, category_id, l1, l2, l3, drill_time, n, now),
            )

        return {
            "subject_name": subject_name,
            "category_id": category_id,
            "level_1_studied": bool(l1),
            "level_2_reproduced": bool(l2),
            "level_3_adapted": bool(l3),
            "drill_time_seconds": drill_time,
            "notes": n,
            "last_practiced_at": now,
        }

    def get_visual_library_catalogue(self) -> Dict[str, Any]:
        """Loads catalogue with user progress merged in and calculated mastery stats."""
        catalogue_path = Path(__file__).resolve().parents[1] / "data" / "visual_library_catalogue.json"
        if not catalogue_path.exists():
            catalogue_path = Path(__file__).resolve().parents[2] / "data" / "visual_library_catalogue.json"

        if not catalogue_path.exists():
            return {"error": "Visual library catalogue not found", "categories": []}

        with open(catalogue_path, "r", encoding="utf-8") as f:
            catalogue = json.load(f)

        progress = self.get_visual_library_progress()

        total_subjects = 0
        total_l1 = 0
        total_l2 = 0
        total_l3 = 0

        for cat in catalogue.get("categories", []):
            cat_subjects = 0
            cat_l1 = 0
            cat_l2 = 0
            cat_l3 = 0
            for group in cat.get("subgroups", []):
                for item in group.get("items", []):
                    cat_subjects += 1
                    s_name = item.get("name", "")
                    user_prog = progress.get(s_name, {
                        "level_1_studied": False,
                        "level_2_reproduced": False,
                        "level_3_adapted": False,
                        "drill_time_seconds": 0,
                        "notes": "",
                    })
                    item["user_progress"] = user_prog
                    if user_prog["level_1_studied"]:
                        cat_l1 += 1
                    if user_prog["level_2_reproduced"]:
                        cat_l2 += 1
                    if user_prog["level_3_adapted"]:
                        cat_l3 += 1

            cat["stats"] = {
                "total_items": cat_subjects,
                "l1_count": cat_l1,
                "l2_count": cat_l2,
                "l3_count": cat_l3,
                "mastery_percent": round((cat_l1 * 0.2 + cat_l2 * 0.4 + cat_l3 * 0.4) / max(1, cat_subjects) * 100, 1),
            }
            total_subjects += cat_subjects
            total_l1 += cat_l1
            total_l2 += cat_l2
            total_l3 += cat_l3

        catalogue["global_stats"] = {
            "total_subjects": total_subjects,
            "studied_recognition": total_l1,
            "reproduced_memory": total_l2,
            "adapted_exam": total_l3,
            "overall_mastery_percent": round((total_l1 * 0.2 + total_l2 * 0.4 + total_l3 * 0.4) / max(1, total_subjects) * 100, 1),
        }

        return catalogue

    def get_visual_library_daily_workout(self) -> List[Dict[str, Any]]:
        """Returns 3 curated items across categories prioritizing unpracticed subjects."""
        catalogue_data = self.get_visual_library_catalogue()
        categories = catalogue_data.get("categories", [])
        if not categories:
            return []

        import random

        # Target 3 distinct tiers:
        # 1: Human figures or hands (high priority character/gesture)
        # 2: Everyday objects or mechanisms or transport
        # 3: Scenarios, environments, or biomimicry
        tier_1_cats = [c for c in categories if c["id"] in ("human_figures", "hands_and_interactions")]
        tier_2_cats = [c for c in categories if c["id"] in ("everyday_objects", "mechanisms_and_components", "transportation_and_mobility")]
        tier_3_cats = [c for c in categories if c["id"] in ("storytelling_and_scenarios", "environment_and_architecture", "nature_and_biomimicry")]

        workout = []
        for tier_pool in [tier_1_cats, tier_2_cats, tier_3_cats]:
            if not tier_pool:
                tier_pool = categories
            selected_cat = random.choice(tier_pool)
            all_items = []
            for g in selected_cat.get("subgroups", []):
                for it in g.get("items", []):
                    all_items.append((it, selected_cat))

            # Prioritize uncompleted Level 2
            unpracticed = [x for x in all_items if not x[0].get("user_progress", {}).get("level_2_reproduced")]
            chosen, cat_ref = random.choice(unpracticed) if unpracticed else random.choice(all_items)

            workout.append({
                "subject": chosen,
                "category_id": cat_ref["id"],
                "category_name": cat_ref["name"],
                "curated_sheets": cat_ref.get("curated_sheets", []),
            })

        return workout

    def reset_visual_library_progress(self) -> bool:
        with self.connect() as conn:
            conn.execute("DELETE FROM visual_library_progress")
        return True

    # ------------------------------------------------------------------
    # Part A (CEED & NIFT GAT) CBT Attempts
    # ------------------------------------------------------------------

    def _upsert_progress_in_conn(
        self,
        conn: sqlite3.Connection,
        pcode: str,
        items: List[Dict[str, Any]],
    ) -> int:
        count = 0
        now = utc_now_iso()
        for it in items:
            qid = str(it.get("question_id") or "").strip()
            if not qid:
                continue
            status = str(it.get("status") or "revealed").strip().lower()
            if status not in ("correct", "wrong", "revealed"):
                status = "revealed"
            category = str(it.get("category") or "").strip()
            last_answer = str(it.get("last_answer") or "").strip()
            updated_at = str(it.get("updated_at") or now)
            conn.execute(
                """
                INSERT INTO part_a_question_progress (
                    profile_code, question_id, category, status, last_answer, attempts_count, updated_at
                ) VALUES (?, ?, ?, ?, ?, 1, ?)
                ON CONFLICT(profile_code, question_id) DO UPDATE SET
                    category = CASE WHEN excluded.category != '' THEN excluded.category ELSE part_a_question_progress.category END,
                    status = excluded.status,
                    last_answer = excluded.last_answer,
                    attempts_count = part_a_question_progress.attempts_count + 1,
                    updated_at = excluded.updated_at
                """,
                (pcode, qid, category, status, last_answer, updated_at),
            )
            count += 1
        return count

    def upsert_part_a_progress(
        self, items: List[Dict[str, Any]], profile_code: Optional[str] = None
    ) -> Dict[str, Any]:
        pcode = normalize_profile_code(profile_code)
        with self.connect() as conn:
            self._upsert_progress_in_conn(conn, pcode, items)
        return self.list_part_a_progress(profile_code=pcode)

    def list_part_a_progress(self, profile_code: Optional[str] = None) -> Dict[str, Any]:
        pcode = normalize_profile_code(profile_code)
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT question_id, category, status, last_answer, attempts_count, updated_at
                FROM part_a_question_progress
                WHERE profile_code = ?
                """,
                (pcode,),
            ).fetchall()
        by_question: Dict[str, Dict[str, Any]] = {}
        by_category: Dict[str, Dict[str, int]] = {}
        for r in rows:
            st = r["status"]
            cat = r["category"] or "General"
            by_question[r["question_id"]] = {
                "question_id": r["question_id"],
                "category": cat,
                "status": st,
                "last_answer": r["last_answer"],
                "attempts_count": r["attempts_count"],
                "updated_at": r["updated_at"],
            }
            if cat not in by_category:
                by_category[cat] = {"practiced": 0, "correct": 0, "wrong": 0, "revealed": 0}
            by_category[cat]["practiced"] += 1
            if st == "correct":
                by_category[cat]["correct"] += 1
            elif st == "wrong":
                by_category[cat]["wrong"] += 1
            else:
                by_category[cat]["revealed"] += 1
        return {
            "profile_code": pcode,
            "by_question": by_question,
            "by_category": by_category,
        }

    def save_part_a_attempt(
        self, attempt: Dict[str, Any], profile_code: Optional[str] = None
    ) -> Dict[str, Any]:
        pcode = normalize_profile_code(profile_code or attempt.get("profile_code"))
        attempt_id = attempt.get("id") or str(uuid.uuid4())
        created_at = attempt.get("created_at") or utc_now_iso()
        q_results = attempt.get("question_results", []) or []
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO part_a_attempts (
                    id, profile_code, paper_id, paper_title, exam, total_questions,
                    attempted_count, correct_count, wrong_count,
                    score, max_score, time_spent_seconds, section_breakdown,
                    topic_breakdown, question_results, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO NOTHING
                """,
                (
                    attempt_id,
                    pcode,
                    attempt["paper_id"],
                    attempt["paper_title"],
                    attempt["exam"],
                    attempt["total_questions"],
                    attempt["attempted_count"],
                    attempt["correct_count"],
                    attempt["wrong_count"],
                    attempt["score"],
                    attempt["max_score"],
                    attempt["time_spent_seconds"],
                    json.dumps(attempt.get("section_breakdown", {})),
                    json.dumps(attempt.get("topic_breakdown", {})),
                    json.dumps(q_results),
                    created_at,
                ),
            )
            progress_batch: List[Dict[str, Any]] = []
            for qr in q_results:
                st = str(qr.get("status") or "").lower()
                if st in ("correct", "wrong"):
                    progress_batch.append({
                        "question_id": qr.get("question_id"),
                        "category": qr.get("category") or "",
                        "status": st,
                        "last_answer": qr.get("user_answer") or "",
                    })
            if progress_batch:
                self._upsert_progress_in_conn(conn, pcode, progress_batch)
        return {**attempt, "id": attempt_id, "profile_code": pcode, "created_at": created_at}

    def list_part_a_attempts(
        self, limit: int = 30, profile_code: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        pcode = normalize_profile_code(profile_code)
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM part_a_attempts WHERE profile_code = ? ORDER BY created_at DESC LIMIT ?",
                (pcode, limit),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "profile_code": r["profile_code"] if "profile_code" in r.keys() else pcode,
                "paper_id": r["paper_id"],
                "paper_title": r["paper_title"],
                "exam": r["exam"],
                "total_questions": r["total_questions"],
                "attempted_count": r["attempted_count"],
                "correct_count": r["correct_count"],
                "wrong_count": r["wrong_count"],
                "score": r["score"],
                "max_score": r["max_score"],
                "time_spent_seconds": r["time_spent_seconds"],
                "section_breakdown": json.loads(r["section_breakdown"] or "{}"),
                "topic_breakdown": json.loads(r["topic_breakdown"] or "{}"),
                "question_results": json.loads(r["question_results"] or "[]"),
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def sync_profile_data(
        self,
        profile_code: Optional[str],
        progress_items: List[Dict[str, Any]],
        attempts: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        pcode = normalize_profile_code(profile_code)
        for a in attempts:
            if a.get("id") and a.get("paper_id"):
                self.save_part_a_attempt(a, profile_code=pcode)
        if progress_items:
            self.upsert_part_a_progress(progress_items, profile_code=pcode)
        return {
            "profile_code": pcode,
            "progress": self.list_part_a_progress(profile_code=pcode),
            "attempts": self.list_part_a_attempts(profile_code=pcode),
        }

    def save_part_a_generated_questions(self, questions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        saved: List[Dict[str, Any]] = []
        with self.connect() as conn:
            for q in questions:
                qid = q.get("id") or f"parta-ai-{uuid.uuid4().hex[:10]}"
                created_at = q.get("created_at") or utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO part_a_generated_questions (
                        id, exam, year, section, category, subtopic, question_type,
                        question_text, image_url, options, correct_answer, marks, negative_marks,
                        explanation, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        exam = excluded.exam,
                        year = excluded.year,
                        section = excluded.section,
                        category = excluded.category,
                        subtopic = excluded.subtopic,
                        question_type = excluded.question_type,
                        question_text = excluded.question_text,
                        image_url = excluded.image_url,
                        options = excluded.options,
                        correct_answer = excluded.correct_answer,
                        marks = excluded.marks,
                        negative_marks = excluded.negative_marks,
                        explanation = excluded.explanation
                    """,
                    (
                        qid,
                        q["exam"],
                        int(q.get("year", 2027)),
                        q["section"],
                        q["category"],
                        q.get("subtopic", ""),
                        q["question_type"],
                        q["question_text"],
                        q.get("image_url", ""),
                        json.dumps(q.get("options", [])),
                        str(q["correct_answer"]),
                        float(q.get("marks", 1)),
                        float(q.get("negative_marks", 0)),
                        q.get("explanation", ""),
                        created_at,
                    ),
                )
                saved.append({**q, "id": qid, "is_ai_generated": True, "created_at": created_at})
        return saved

    def list_part_a_generated_questions(self, limit: int = 200) -> List[Dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM part_a_generated_questions ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [
            {
                "id": r["id"],
                "exam": r["exam"],
                "year": r["year"],
                "section": r["section"],
                "category": r["category"],
                "subtopic": r["subtopic"],
                "question_type": r["question_type"],
                "question_text": r["question_text"],
                "image_url": r["image_url"] if "image_url" in r.keys() and r["image_url"] else None,
                "options": json.loads(r["options"] or "[]"),
                "correct_answer": r["correct_answer"],
                "marks": r["marks"],
                "negative_marks": r["negative_marks"],
                "explanation": r["explanation"],
                "is_ai_generated": True,
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    # ------------------------------------------------------------------
    # User Accounts (Username & Password Auth)
    # ------------------------------------------------------------------

    def create_user_account(
        self,
        username: str,
        password: str,
        display_name: str = "",
        legacy_code: str = "",
    ) -> Dict[str, Any]:
        clean_username = validate_username(username)
        if len(password or "") < 6:
            raise ValueError("Password must be at least 6 characters.")
        clean_display = (display_name or "").strip()[:48] or clean_username

        with self.connect() as conn:
            existing = conn.execute(
                "SELECT id FROM users WHERE username = ?", (clean_username,)
            ).fetchone()
            if existing:
                raise ValueError("This username is already taken. Try logging in instead.")

            desired_code = ""
            if legacy_code and legacy_code.strip():
                if os.environ.get("DAT_ALLOW_LEGACY_IMPORT", "").strip().lower() != "true":
                    raise ValueError(
                        "Legacy study code import is disabled on public signup for account security."
                    )
                desired_code = normalize_profile_code(legacy_code)
                taken = conn.execute(
                    "SELECT id FROM users WHERE profile_code = ?", (desired_code,)
                ).fetchone()
                if taken:
                    raise ValueError(
                        f"Study code '{desired_code}' is already linked to an account."
                    )

            if not desired_code:
                candidate = normalize_profile_code(f"U-{clean_username}")
                taken = conn.execute(
                    "SELECT id FROM users WHERE profile_code = ?", (candidate,)
                ).fetchone()
                desired_code = (
                    f"{candidate[:18]}-{uuid.uuid4().hex[:4].upper()}" if taken else candidate
                )

            salt_hex, pw_hash = hash_password(password)
            uid = str(uuid.uuid4())
            created_at = utc_now_iso()
            conn.execute(
                """
                INSERT INTO users (
                    id, username, display_name, profile_code, password_salt, password_hash, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (uid, clean_username, clean_display, desired_code, salt_hex, pw_hash, created_at),
            )

        return {
            "id": uid,
            "username": clean_username,
            "display_name": clean_display,
            "profile_code": desired_code,
            "created_at": created_at,
        }

    def authenticate_user(self, username: str, password: str) -> Optional[Dict[str, Any]]:
        try:
            clean_username = validate_username(username)
        except ValueError:
            return None
        with self.connect() as conn:
            row = conn.execute(
                """
                SELECT id, username, display_name, profile_code, password_salt, password_hash, created_at
                FROM users
                WHERE username = ?
                """,
                (clean_username,),
            ).fetchone()
        if not row:
            return None
        if not verify_password(password or "", row["password_salt"], row["password_hash"]):
            return None
        return {
            "id": row["id"],
            "username": row["username"],
            "display_name": row["display_name"],
            "profile_code": row["profile_code"],
            "created_at": row["created_at"],
        }

    def get_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self.connect() as conn:
            row = conn.execute(
                """
                SELECT id, username, display_name, profile_code, created_at
                FROM users
                WHERE id = ?
                """,
                (user_id,),
            ).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "username": row["username"],
            "display_name": row["display_name"],
            "profile_code": row["profile_code"],
            "created_at": row["created_at"],
        }


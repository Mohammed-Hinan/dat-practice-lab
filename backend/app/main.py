"""FastAPI backend application for DAT Practice Lab."""

from __future__ import annotations

from collections import Counter, defaultdict, deque
import html
import logging
import os
import re
import threading
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel, Field

from .database import Database, normalize_profile_code
from .drawthings_service import DrawThingsService
from .historical_analyser import classify_question_text
from .llm_service import LLMService, sanitize_secret_text
from .ollama_provider import LLMProviderError
from .prediction_engine import compute_analytics_and_predictions
from .question_bank import (
    export_historical_to_csv,
    parse_bulk_text,
    parse_csv_import,
    parse_json_import,
)
from .forecast_2027_engine import Forecast2027Engine
from .nid_2026_patterns import NID_2026_BENCHMARK_QUESTIONS, NID_2027_PATTERN_SPECS
from .question_generator import QuestionGenerator
from .schemas import (
    AnalyticsOverviewResponse,
    AppSettings,
    BulkImportCommitRequest,
    BulkParseRequest,
    BulkParseResponse,
    CalendarMonthResponse,
    CraftSketchPromptRequest,
    CraftSketchPromptResponse,
    DailyReceiptResponse,
    DrawThingsEssenceResponse,
    DrawThingsGenerateRequest,
    DrawThingsGenerateResponse,
    DrawThingsStatus,
    ExamPaperCreateRequest,
    ExamPaperRecord,
    Forecast2027GenerateRequest,
    Forecast2027GenerateResponse,
    GenerateQuestionsRequest,
    GenerateQuestionsResponse,
    HistoricalQuestionCreate,
    HistoricalQuestionRecord,
    HistoricalQuestionUpdate,
    LLMConnectionStatus,
    LLMTestRequest,
    PracticeAttemptCreate,
    PracticeAttemptRecord,
    PracticeAttemptUpdate,
    SavedItemToggleRequest,
    SavedItemsResponse,
    SavedItemsSyncRequest,
    StoredGeneratedQuestion,
    StudyPlanProfile,
    StudyPlanProfileUpdate,
    StudyPlanRegenerateRequest,
    StudyPlanSyncRequest,
    StudyPlanTask,
    StudyPlanTaskCreate,
    StudyPlanTaskUpdate,
    StudyPlanTodayResponse,
    VisualDeltaAnalysis,
    VisualLearningRecord,
    VisualLibraryProgressUpdate,
    WeakAreaCreate,
    WeakAreaRecord,
    YearPaperOpenRequest,
)
from .taxonomy import (
    ARCHETYPES,
    CATEGORIES,
    CATEGORY_DEFINITIONS,
    DNERD_REFERENCE_METADATA,
    PREPARATION_PROFILES,
    PROGRAMME_TAGS,
    RECURRING_THEMES,
    STANDARD_COMPETENCIES,
)


logger = logging.getLogger("dat_practice_lab")

_DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://dat-practice-lab-frontend.vercel.app",
]


class _SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter per client IP and bucket."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: Dict[tuple[str, str], deque[float]] = defaultdict(deque)

    def check(self, key: str, bucket: str, max_requests: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[(key, bucket)]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Too many requests. Please wait a minute before trying again.",
                )
            q.append(now)


def _sanitize_svg(raw_svg: str) -> str:
    """Strip executable tags, event handlers, and dangerous URIs from AI-generated SVG."""
    svg = (raw_svg or "").strip()
    if not svg.startswith("<svg") or "</svg>" not in svg:
        return ""
    svg = re.sub(r"<\s*(script|foreignObject|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*/\s*\1\s*>", "", svg, flags=re.IGNORECASE)
    svg = re.sub(r"<\s*(script|foreignObject|iframe|object|embed)\b[^>]*/>", "", svg, flags=re.IGNORECASE)
    svg = re.sub(r"\son[a-z]+\s*=\s*(['\"]).*?\1", "", svg, flags=re.IGNORECASE | re.DOTALL)
    svg = re.sub(r"\son[a-z]+\s*=\s*[^\s>]+", "", svg, flags=re.IGNORECASE)
    svg = re.sub(r"(?i)(?:javascript|vbscript|data\s*:\s*text/html)\s*:", "", svg)
    if "<svg" not in svg or "</svg>" not in svg:
        return ""
    return svg


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=24)
    password: str = Field(..., min_length=6, max_length=128)
    display_name: str = Field(default="", max_length=48)
    legacy_code: str = Field(default="", max_length=24)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=48)
    password: str = Field(..., min_length=1, max_length=128)


class DrawThingsTestBody(BaseModel):
    base_url: Optional[str] = None


class SaveToggleBody(BaseModel):
    saved: bool
    question: Optional[Dict[str, Any]] = None


class ExamPaperPatch(BaseModel):
    status: Optional[str] = None
    elapsed_seconds: Optional[int] = None


class PartAGenerateRequest(BaseModel):
    category: Optional[str] = Field(default=None, max_length=120)
    exam: str = Field(default="ALL", max_length=16)
    count: int = Field(default=5, ge=1, le=8)


class PartASprintRequest(BaseModel):
    exam: str = Field(default="CEED", max_length=16)


def create_app(db_instance: Optional[Database] = None) -> FastAPI:
    app = FastAPI(
        title="DAT Practice Lab API",
        version="1.0.0",
        description="AI-powered NID/CEED/NIFT DAT examination preparation backend.",
    )

    env_origins = [
        o.strip()
        for o in (os.environ.get("DAT_CORS_ORIGINS") or "").split(",")
        if o.strip()
    ]
    allowed_origins = list(dict.fromkeys([*_DEFAULT_ALLOWED_ORIGINS, *env_origins]))

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_origin_regex=r"^https://dat-practice-lab-frontend(?:-[a-z0-9-]+)?\.vercel\.app$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Profile-Code"],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if request.url.path.startswith("/api/settings") or request.url.path.startswith("/api/auth/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    limiter = _SlidingWindowRateLimiter()
    auth_rate_limit = int(os.environ.get("DAT_AUTH_RATE_LIMIT", "30"))
    ai_rate_limit = int(os.environ.get("DAT_AI_RATE_LIMIT", "25"))

    def _client_ip(request: Request) -> str:
        trust_proxy = os.environ.get("DAT_TRUST_PROXY") == "true" or os.environ.get("RENDER") == "true"
        if trust_proxy:
            xff = request.headers.get("x-forwarded-for") or ""
            if xff.strip():
                return xff.split(",")[0].strip()
        return request.client.host if request.client else "unknown"

    def _is_local_caller(request: Request) -> bool:
        host = _client_ip(request)
        return host in ("127.0.0.1", "::1", "localhost", "testclient")

    def _allow_remote_settings_write(request: Request) -> bool:
        if os.environ.get("DAT_ALLOW_SETTINGS_WRITE") == "true":
            return True
        return _is_local_caller(request)

    def _safe_error_detail(exc: Exception, settings: AppSettings) -> str:
        secrets = [
            settings.gemini_api_key,
            settings.groq_api_key,
            settings.custom_api_key,
            settings.openai_api_key,
        ]
        return sanitize_secret_text(str(exc), extra_secrets=secrets)

    db = db_instance or Database()
    from .curated_papers import ensure_curated_papers
    try:
        ensure_curated_papers(db)
    except Exception as exc:
        logger.warning(f"Failed to ensure curated papers: {exc}")
    if db.is_postgres:
        try:
            existing_hist = db.list_historical_questions()
            if not existing_hist:
                from pathlib import Path as _Path
                import json as _json

                repo_root = _Path(__file__).resolve().parent.parent.parent
                seed_file = repo_root / "data" / "dnerd_nid_mdes_235.json"
                if seed_file.is_file():
                    raw = _json.loads(seed_file.read_text(encoding="utf-8"))
                    items = raw.get("questions", []) if isinstance(raw, dict) else []
                    batch: List[HistoricalQuestionCreate] = []
                    for it in items:
                        prompt_txt = str(it.get("prompt_text") or "").strip()
                        if len(prompt_txt) < 10:
                            continue
                        cls = classify_question_text(prompt_txt, explicit_category=it.get("category"))
                        batch.append(
                            HistoricalQuestionCreate(
                                title=it.get("title") or prompt_txt.splitlines()[0][:88],
                                prompt_text=prompt_txt,
                                year=it.get("year"),
                                category=it.get("category") or "Design aptitude",
                                programme_tags=it.get("programme_tags") or [],
                                archetypes=it.get("archetypes") or cls["archetypes"],
                                competencies=it.get("competencies") or cls["competencies"],
                                themes=it.get("themes") or cls["themes"],
                                marks=it.get("marks"),
                                time_minutes=it.get("time_minutes"),
                                source=it.get("source"),
                                notes=it.get("notes"),
                            )
                        )
                    db.create_historical_questions_batch(batch)
        except Exception as exc:
            logger.warning(f"Failed to seed historical questions on Postgres: {exc}")
    llm_service = LLMService()
    drawthings_service = DrawThingsService()
    generator = QuestionGenerator(db=db, llm_service=llm_service)
    forecast_2027 = Forecast2027Engine(db=db, llm_service=llm_service)

    app.state.db = db
    app.state.llm_service = llm_service
    app.state.drawthings_service = drawthings_service
    app.state.generator = generator
    app.state.forecast_2027 = forecast_2027

    def require_auth(request: Request) -> Dict[str, Any]:
        from .auth import verify_access_token

        auth_hdr = request.headers.get("authorization") or ""
        if not auth_hdr.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Authentication required.")
        tok = auth_hdr[7:].strip()
        claims = verify_access_token(tok)
        if not claims:
            raise HTTPException(status_code=401, detail="Session expired or invalid.")
        user = db.get_user_by_id(str(claims["uid"]))
        if not user:
            raise HTTPException(status_code=401, detail="Session expired or invalid.")
        request.state.user = user
        return user

    def _profile_code(request: Request) -> str:
        user = getattr(request.state, "user", None)
        if user is None:
            user = require_auth(request)
        return normalize_profile_code(str(user["profile_code"]))

    protected = APIRouter(dependencies=[Depends(require_auth)])

    @app.post("/api/auth/register")
    def auth_register(body: RegisterRequest, request: Request) -> Dict[str, Any]:
        from .auth import create_access_token

        limiter.check(_client_ip(request), "auth", max_requests=auth_rate_limit, window_seconds=60)
        try:
            user = db.create_user_account(
                username=body.username,
                password=body.password,
                display_name=body.display_name,
                legacy_code=body.legacy_code,
            )
        except ValueError as exc:
            msg = str(exc)
            status = 409 if "already" in msg.lower() else 400
            raise HTTPException(status_code=status, detail=msg) from exc
        return {"token": create_access_token(user), "user": user}

    @app.post("/api/auth/login")
    def auth_login(body: LoginRequest, request: Request) -> Dict[str, Any]:
        from .auth import create_access_token

        limiter.check(_client_ip(request), "auth", max_requests=auth_rate_limit, window_seconds=60)
        user = db.authenticate_user(body.username, body.password)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid username or password.")
        return {"token": create_access_token(user), "user": user}

    @app.get("/api/auth/me")
    def auth_me(request: Request) -> Dict[str, Any]:
        user = require_auth(request)
        return {"user": user}

    # ------------------------------------------------------------------
    # Health & Taxonomy
    # ------------------------------------------------------------------

    @app.get("/api/health")
    def health() -> Dict[str, Any]:
        return {"status": "ok"}

    @app.get("/api/taxonomy")
    def get_taxonomy() -> Dict[str, Any]:
        return {
            "categories": CATEGORIES,
            "category_definitions": CATEGORY_DEFINITIONS,
            "programme_tags": PROGRAMME_TAGS,
            "archetypes": ARCHETYPES,
            "preparation_profiles": list(PREPARATION_PROFILES.values()),
            "recurring_themes": RECURRING_THEMES,
            "competencies": STANDARD_COMPETENCIES,
            "dnerd_reference": DNERD_REFERENCE_METADATA,
        }

    # ------------------------------------------------------------------
    # Settings & Local LLM Connection
    # ------------------------------------------------------------------

    def _mask_sensitive_settings(settings: AppSettings) -> AppSettings:
        masked = settings.model_copy()
        masked.has_gemini_key = bool(settings.gemini_api_key)
        masked.has_groq_key = bool(settings.groq_api_key)
        masked.has_custom_key = bool(settings.custom_api_key)
        masked.has_openai_key = bool(settings.openai_api_key)
        masked.gemini_api_key = ""
        masked.groq_api_key = ""
        masked.custom_api_key = ""
        masked.openai_api_key = ""
        return masked

    @protected.get("/api/settings", response_model=AppSettings)
    def get_settings() -> AppSettings:
        return _mask_sensitive_settings(db.get_settings())

    @protected.put("/api/settings", response_model=AppSettings)
    def update_settings(payload: AppSettings, request: Request) -> AppSettings:
        if not _allow_remote_settings_write(request):
            # Remote users can update student study preferences (profiles, weights),
            # while host API keys and provider URLs remain protected.
            current = db.get_settings()
            guarded = payload.model_copy(
                update={
                    "provider": current.provider,
                    "ollama_base_url": current.ollama_base_url,
                    "lmstudio_base_url": current.lmstudio_base_url,
                    "custom_base_url": current.custom_base_url,
                    "gemini_api_key": current.gemini_api_key,
                    "groq_api_key": current.groq_api_key,
                    "custom_api_key": current.custom_api_key,
                    "openai_api_key": current.openai_api_key,
                    "drawthings_base_url": current.drawthings_base_url,
                    "drawthings_enabled": current.drawthings_enabled,
                    "model": current.model,
                    "gemini_text_model": current.gemini_text_model,
                    "groq_model": current.groq_model,
                    "sketch_provider": current.sketch_provider,
                }
            )
            saved = db.save_settings(guarded)
            return _mask_sensitive_settings(saved)
        saved = db.save_settings(payload)
        return _mask_sensitive_settings(saved)

    @protected.get("/api/llm/status", response_model=LLMConnectionStatus)
    async def llm_status() -> LLMConnectionStatus:
        settings = db.get_settings()
        return await llm_service.test_connection(settings)

    @protected.post("/api/llm/test", response_model=LLMConnectionStatus)
    async def test_llm_connection(req: LLMTestRequest, request: Request) -> LLMConnectionStatus:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        raw_url = (req.base_url or "").strip()
        api_key = req.api_key or ""
        is_masked_or_empty = api_key.startswith("••••") or not api_key

        # Never forward saved API keys to an arbitrary caller-supplied URL
        if req.provider == "gemini":
            canonical = "https://generativelanguage.googleapis.com/v1beta/openai"
            if raw_url and raw_url.rstrip("/") != canonical:
                raise HTTPException(status_code=400, detail="Custom base_url is not allowed for Gemini provider.")
            effective_url = canonical
            if is_masked_or_empty:
                api_key = settings.gemini_api_key
        elif req.provider == "groq":
            canonical = "https://api.groq.com/openai/v1"
            if raw_url and raw_url.rstrip("/") != canonical:
                raise HTTPException(status_code=400, detail="Custom base_url is not allowed for Groq provider.")
            effective_url = canonical
            if is_masked_or_empty:
                api_key = settings.groq_api_key
        elif req.provider == "custom_openai":
            effective_url = raw_url or settings.custom_base_url
            if is_masked_or_empty:
                if effective_url.rstrip("/") != settings.custom_base_url.rstrip("/"):
                    api_key = ""
                else:
                    api_key = settings.custom_api_key
        else:
            effective_url = raw_url or None
            if is_masked_or_empty:
                api_key = ""

        return await llm_service.test_connection(
            settings=settings,
            provider=req.provider,
            override_url=effective_url,
            override_api_key=api_key,
            override_model=req.model,
        )

    # ------------------------------------------------------------------
    # Local Draw Things Sketch Reference Engine
    # ------------------------------------------------------------------

    @protected.get("/api/drawthings/status", response_model=DrawThingsStatus)
    async def drawthings_status() -> DrawThingsStatus:
        settings = db.get_settings()
        return await drawthings_service.test_connection(settings)

    @protected.post("/api/drawthings/test", response_model=DrawThingsStatus)
    async def test_drawthings(body: DrawThingsTestBody, request: Request) -> DrawThingsStatus:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        if body.base_url and not _allow_remote_settings_write(request):
            raise HTTPException(status_code=403, detail="Changing local image endpoint is restricted on hosted deployments.")
        return await drawthings_service.test_connection(settings, override_url=body.base_url)

    @protected.get("/api/drawthings/essence", response_model=DrawThingsEssenceResponse)
    def get_drawthings_essence() -> DrawThingsEssenceResponse:
        return drawthings_service.get_essence_metadata()

    @protected.post("/api/drawthings/craft-prompt", response_model=CraftSketchPromptResponse)
    async def craft_drawthings_prompt(
        req: CraftSketchPromptRequest,
        request: Request,
    ) -> CraftSketchPromptResponse:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        return await drawthings_service.craft_visual_prompt(
            settings=settings,
            llm_service=llm_service,
            req=req,
            db=db,
        )

    @protected.post("/api/drawthings/generate", response_model=DrawThingsGenerateResponse)
    async def generate_drawthings_sketch(
        req: DrawThingsGenerateRequest,
        request: Request,
    ) -> DrawThingsGenerateResponse:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        try:
            return await drawthings_service.generate_reference_sketch(
                settings=settings,
                req=req,
                db=db,
                llm_service=llm_service,
            )
        except LLMProviderError as exc:
            logger.warning("DrawThings/image generation error: %s", _safe_error_detail(exc, settings))
            raise HTTPException(status_code=503, detail=_safe_error_detail(exc, settings)) from exc

    @protected.get("/api/drawthings/learned-rules", response_model=List[VisualLearningRecord])
    def list_learned_rules(
        category: Optional[str] = None,
        limit: int = Query(default=30, ge=1, le=100),
    ) -> List[VisualLearningRecord]:
        return db.list_visual_learning(category=category, limit=limit)

    @protected.delete("/api/drawthings/learned-rules/{rule_id}")
    def delete_learned_rule(rule_id: str) -> Dict[str, bool]:
        ok = db.delete_visual_learning(rule_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Learned rule not found.")
        return {"deleted": True}

    @protected.get("/api/sketches/{filename}")
    def get_saved_sketch(filename: str):
        if "/" in filename or "\\" in filename or ".." in filename:
            raise HTTPException(status_code=400, detail="Invalid sketch filename.")
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if ext not in ("png", "jpg", "jpeg", "webp"):
            raise HTTPException(status_code=400, detail="Invalid sketch filename extension.")
        base_dir = drawthings_service.sketches_dir.resolve()
        path = (base_dir / filename).resolve()
        if not path.is_relative_to(base_dir) or not path.is_file():
            raise HTTPException(status_code=404, detail="Sketch not found.")
        media_type = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext}"
        return FileResponse(path, media_type=media_type)

    # ------------------------------------------------------------------
    # Dashboard
    # ------------------------------------------------------------------

    @protected.get("/api/dashboard")
    def get_dashboard(request: Request) -> Dict[str, Any]:
        settings = db.get_settings()
        historical = db.list_historical_questions()
        attempts = db.list_practice_attempts(limit=500, profile_code=_profile_code(request))
        weak_areas = db.list_weak_areas(profile_code=_profile_code(request))
        recent_questions = db.list_generated_questions(limit=8, profile_code=_profile_code(request))
        saved_questions_count = len(db.list_generated_questions(saved_only=True, limit=500, profile_code=_profile_code(request)))
        exam_papers_count = len(db.list_exam_papers(limit=100, profile_code=_profile_code(request)))

        analytics = compute_analytics_and_predictions(
            historical_records=historical,
            attempts=attempts,
            weak_areas=weak_areas,
            settings=settings,
        )

        completed = [a for a in attempts if a.status == "completed"]
        skipped = [a for a in attempts if a.status == "skipped"]
        total_seconds = sum(a.time_spent_seconds for a in attempts)
        cat_attempts = Counter(a.category for a in completed)

        category_coverage = [
            {
                "category": cp.category,
                "attempted": cat_attempts.get(cp.category, 0),
                "historical_count": cp.historical_count,
                "priority_score": cp.practice_priority_score,
                "is_under_practised": cp.is_under_practised,
                "is_flagged_weak": cp.is_flagged_weak,
            }
            for cp in analytics.category_priorities
        ]
        # Order alphabetically/canonical for chart clarity
        cat_order = {c: i for i, c in enumerate(CATEGORIES)}
        category_coverage.sort(key=lambda x: cat_order.get(x["category"], 99))

        under_practised = [c for c in analytics.category_priorities if c.is_under_practised or c.is_flagged_weak]
        top_cat = analytics.category_priorities[0] if analytics.category_priorities else None
        top_theme = analytics.theme_priorities[0] if analytics.theme_priorities else None

        recommended_session = {
            "category": top_cat.category if top_cat else "Problem identification",
            "theme_id": top_theme.theme_id if top_theme else None,
            "theme_label": top_theme.label if top_theme else "Public Infrastructure & Everyday Problems",
            "suggested_mode": "balanced_random",
            "suggested_time_minutes": 20,
            "reason": (
                f"Prioritise '{top_cat.category}' ({top_cat.reason}) paired with theme "
                f"'{top_theme.label}' (priority {top_theme.practice_priority_score:.0f}/100)."
                if top_cat and top_theme
                else "Start a balanced 30-minute DAT Prelims session across all seven categories."
            ),
        }

        return {
            "stats": {
                "total_attempts": len(attempts),
                "completed_attempts": len(completed),
                "skipped_attempts": len(skipped),
                "total_practice_seconds": total_seconds,
                "saved_questions_count": saved_questions_count,
                "historical_questions_count": len(historical),
                "exam_papers_count": exam_papers_count,
                "categories_covered": sum(1 for c in CATEGORIES if cat_attempts.get(c, 0) > 0),
                "total_categories": len(CATEGORIES),
            },
            "category_coverage": category_coverage,
            "weak_and_under_practised": [c.model_dump() for c in under_practised[:4]],
            "manual_weak_areas": [w.model_dump() for w in weak_areas],
            "recent_questions": [q.model_dump() for q in recent_questions],
            "top_themes": [t.model_dump() for t in analytics.theme_priorities[:5]],
            "confidence_level": analytics.confidence_level,
            "low_confidence_warning": analytics.low_confidence_warning,
            "active_profiles": [
                PREPARATION_PROFILES[p] for p in analytics.active_profiles if p in PREPARATION_PROFILES
            ],
            "recommended_session": recommended_session,
        }

    # ------------------------------------------------------------------
    # Question Generation & Saved Questions
    # ------------------------------------------------------------------

    @protected.post("/api/questions/generate", response_model=GenerateQuestionsResponse)
    async def generate_questions(req: GenerateQuestionsRequest, request: Request) -> GenerateQuestionsResponse:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        try:
            return await generator.generate_questions(req)
        except LLMProviderError as exc:
            logger.warning("Question generation error: %s", _safe_error_detail(exc, settings))
            raise HTTPException(status_code=503, detail=_safe_error_detail(exc, settings)) from exc

    @protected.get("/api/questions/track-info")
    def get_track_info() -> Dict[str, Any]:
        from .part_b_tracks import CEED_SKILLS, NIFT_SKILLS, load_part_b_past_papers

        past = load_part_b_past_papers()
        ceed_counts: Dict[str, int] = {}
        nift_counts: Dict[str, int] = {}
        for q in past:
            sk = str(q.get("skill", ""))
            if q.get("exam") == "CEED":
                ceed_counts[sk] = ceed_counts.get(sk, 0) + 1
            elif q.get("exam") == "NIFT":
                nift_counts[sk] = nift_counts.get(sk, 0) + 1
        return {
            "ceed_skills": [{**s, "past_count": ceed_counts.get(s["skill"], 0)} for s in CEED_SKILLS],
            "nift_skills": [{**s, "past_count": nift_counts.get(s["skill"], 0)} for s in NIFT_SKILLS],
            "total_past_ceed": sum(ceed_counts.values()),
            "total_past_nift": sum(nift_counts.values()),
        }

    @protected.get("/api/questions", response_model=List[StoredGeneratedQuestion])
    def list_generated_questions(
        request: Request,
        saved_only: bool = False,
        category: Optional[str] = None,
        limit: int = Query(default=100, ge=1, le=500),
    ) -> List[StoredGeneratedQuestion]:
        return db.list_generated_questions(
            saved_only=saved_only,
            category=category,
            limit=limit,
            profile_code=_profile_code(request),
        )

    @protected.get("/api/questions/{question_id}", response_model=StoredGeneratedQuestion)
    def get_generated_question(question_id: str, request: Request) -> StoredGeneratedQuestion:
        q = db.get_generated_question(question_id, profile_code=_profile_code(request))
        if not q:
            raise HTTPException(status_code=404, detail="Generated question not found.")
        return q

    @protected.patch("/api/questions/{question_id}/save", response_model=StoredGeneratedQuestion)
    def toggle_save_question(
        question_id: str, body: SaveToggleBody, request: Request
    ) -> StoredGeneratedQuestion:
        q = db.set_question_saved(
            question_id,
            body.saved,
            profile_code=_profile_code(request),
            question_payload=body.question,
        )
        if not q:
            raise HTTPException(status_code=404, detail="Generated question not found.")
        return q

    @protected.delete("/api/questions/{question_id}")
    def delete_generated_question(question_id: str, request: Request) -> Dict[str, bool]:
        ok = db.delete_generated_question(question_id, profile_code=_profile_code(request))
        if not ok:
            raise HTTPException(status_code=404, detail="Generated question not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # NID M.Des 2027 Forecast (Grounded on 2026 Q1-Q5 + AIR-2 Answers)
    # ------------------------------------------------------------------

    @protected.get("/api/forecast-2027/patterns")
    def get_forecast_2027_patterns() -> Dict[str, Any]:
        patterns_summary = [
            {
                "pattern_id": pid,
                "label": spec["label"],
                "category": spec["category"],
                "inspired_by_2026": spec["inspired_by_2026"],
                "nid_vs_ceed_note": spec["nid_vs_ceed_note"],
                "seed_count": len(spec["fresh_2027_seeds"]),
            }
            for pid, spec in NID_2027_PATTERN_SPECS.items()
        ]
        return {
            "benchmark_2026": NID_2026_BENCHMARK_QUESTIONS,
            "patterns": patterns_summary,
        }

    @protected.get("/api/forecast-2027/questions", response_model=List[StoredGeneratedQuestion])
    def list_forecast_2027_questions(
        limit: int = Query(default=100, ge=1, le=500),
    ) -> List[StoredGeneratedQuestion]:
        return db.list_generated_questions(generation_mode="forecast_2027", limit=limit)

    @protected.post("/api/forecast-2027/generate", response_model=Forecast2027GenerateResponse)
    async def generate_forecast_2027_questions(
        req: Forecast2027GenerateRequest,
        request: Request,
    ) -> Forecast2027GenerateResponse:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        try:
            return await forecast_2027.generate(req)
        except LLMProviderError as exc:
            logger.warning("Forecast 2027 error: %s", _safe_error_detail(exc, settings))
            raise HTTPException(status_code=503, detail=_safe_error_detail(exc, settings)) from exc

    @protected.delete("/api/forecast-2027/questions/{question_id}")
    def delete_forecast_2027_question(question_id: str, request: Request) -> Dict[str, bool]:
        ok = db.delete_generated_question(question_id, profile_code=_profile_code(request))
        if not ok:
            raise HTTPException(status_code=404, detail="Forecast question not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Mode D — Exam Simulator
    # ------------------------------------------------------------------

    @protected.post("/api/exams/generate", response_model=ExamPaperRecord)
    async def generate_exam_paper(req: ExamPaperCreateRequest, request: Request) -> ExamPaperRecord:
        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        settings = db.get_settings()
        try:
            return await generator.generate_exam_paper(req, profile_code=_profile_code(request))
        except LLMProviderError as exc:
            logger.warning("Exam paper generation error: %s", _safe_error_detail(exc, settings))
            raise HTTPException(status_code=503, detail=_safe_error_detail(exc, settings)) from exc

    @protected.get("/api/exams/year-catalog")
    def get_exam_year_catalog() -> Dict[str, Any]:
        import re as _re
        from .part_a_store import build_part_a_cbt_papers
        from .part_b_tracks import list_part_b_year_papers_meta

        part_a_papers = build_part_a_cbt_papers()
        part_b_papers = list_part_b_year_papers_meta()

        # Index year-wise Part A CBT papers
        part_a_items: List[Dict[str, Any]] = []
        for p in part_a_papers:
            qs = p.get("questions") or []
            yrs = sorted({int(q.get("year")) for q in qs if isinstance(q.get("year"), int)})
            if len(yrs) == 1:
                yr = yrs[0]
            else:
                m = _re.search(r"\b(20\d{2})\b", str(p.get("title") or ""))
                yr = int(m.group(1)) if m else None
            if yr is None:
                continue
            part_a_items.append(
                {
                    "paper_id": p["id"],
                    "exam": str(p.get("exam") or "CEED").upper(),
                    "year": yr,
                    "title": p["title"],
                    "duration_minutes": int(p.get("duration_minutes") or 60),
                    "question_count": len(qs),
                    "total_marks": int(p.get("total_marks") or len(qs)),
                    "has_diagrams": bool(p.get("has_diagrams")),
                    "marking_summary": str(p.get("marking_summary") or ""),
                }
            )

        years_by_exam: Dict[str, set[int]] = {
            "NIFT": set(),
            "CEED": set(),
            "UCEED": set(),
        }
        for item in part_a_items:
            years_by_exam.setdefault(item["exam"], set()).add(item["year"])
        for item in part_b_papers:
            years_by_exam.setdefault(item["exam"], set()).add(item["year"])

        return {
            "exams": [
                {
                    "id": "NIFT",
                    "label": "NIFT (GAT + CAT)",
                    "years": sorted(years_by_exam.get("NIFT", set()), reverse=True),
                },
                {
                    "id": "CEED",
                    "label": "CEED (Part A + Part B)",
                    "years": sorted(years_by_exam.get("CEED", set()), reverse=True),
                },
                {
                    "id": "UCEED",
                    "label": "UCEED (Part A CBT)",
                    "years": sorted(years_by_exam.get("UCEED", set()), reverse=True),
                },
                {
                    "id": "NID",
                    "label": "NID DAT / Custom CAT",
                    "years": [],
                },
            ],
            "part_a_year_papers": sorted(
                part_a_items, key=lambda x: (x["exam"], -x["year"], x["title"])
            ),
            "part_b_year_papers": part_b_papers,
        }

    @protected.post("/api/exams/open-year-paper", response_model=ExamPaperRecord)
    def open_year_exam_paper(
        req: YearPaperOpenRequest, request: Request
    ) -> ExamPaperRecord:
        from .part_b_tracks import build_part_b_year_paper_record

        pcode = _profile_code(request)
        pid = f"year-{pcode.lower()}-{req.exam.lower()}-{req.year}"
        existing = db.get_exam_paper(pid, profile_code=pcode)
        if existing:
            return existing

        assembled = build_part_b_year_paper_record(req.exam, req.year, pid)
        if not assembled:
            raise HTTPException(
                status_code=404,
                detail=f"No {req.exam} {req.year} Part B / CAT paper questions available.",
            )
        db.create_exam_paper(assembled, profile_code=pcode)
        for q in assembled.questions:
            db.save_generated_question(q)
        return db.get_exam_paper(pid, profile_code=pcode) or assembled

    @protected.get("/api/exams", response_model=List[ExamPaperRecord])
    def list_exam_papers(request: Request) -> List[ExamPaperRecord]:
        return db.list_exam_papers(profile_code=_profile_code(request))

    @protected.get("/api/exams/{paper_id}", response_model=ExamPaperRecord)
    def get_exam_paper(paper_id: str, request: Request) -> ExamPaperRecord:
        paper = db.get_exam_paper(paper_id, profile_code=_profile_code(request))
        if not paper:
            raise HTTPException(status_code=404, detail="Exam paper not found.")
        return paper

    @protected.patch("/api/exams/{paper_id}", response_model=ExamPaperRecord)
    def patch_exam_paper(paper_id: str, body: ExamPaperPatch, request: Request) -> ExamPaperRecord:
        paper = db.update_exam_paper_state(
            paper_id,
            status=body.status,
            elapsed_seconds=body.elapsed_seconds,
            profile_code=_profile_code(request),
        )
        if not paper:
            raise HTTPException(status_code=404, detail="Exam paper not found.")
        return paper

    @protected.delete("/api/exams/{paper_id}")
    def delete_exam_paper(paper_id: str, request: Request) -> Dict[str, bool]:
        ok = db.delete_exam_paper(paper_id, profile_code=_profile_code(request))
        if not ok:
            raise HTTPException(status_code=404, detail="Exam paper not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Historical Question Bank
    # ------------------------------------------------------------------

    @protected.get("/api/historical", response_model=List[HistoricalQuestionRecord])
    def list_historical(
        category: Optional[str] = None,
        programme: Optional[str] = None,
        year: Optional[int] = None,
        search: Optional[str] = None,
    ) -> List[HistoricalQuestionRecord]:
        return db.list_historical_questions(category=category, programme=programme, year=year, search=search)

    @protected.post("/api/historical", response_model=HistoricalQuestionRecord)
    def create_historical(item: HistoricalQuestionCreate) -> HistoricalQuestionRecord:
        # Enrich archetypes/themes/competencies if left empty by manual entry
        cls = classify_question_text(item.prompt_text, explicit_category=item.category)
        enriched = item.model_copy(
            update={
                "archetypes": item.archetypes or cls["archetypes"],
                "themes": item.themes or cls["themes"],
                "competencies": item.competencies or cls["competencies"],
                "title": item.title or item.prompt_text.strip().splitlines()[0][:88],
            }
        )
        return db.create_historical_question(enriched)

    @protected.put("/api/historical/{question_id}", response_model=HistoricalQuestionRecord)
    def update_historical(question_id: str, patch: HistoricalQuestionUpdate) -> HistoricalQuestionRecord:
        updated = db.update_historical_question(question_id, patch)
        if not updated:
            raise HTTPException(status_code=404, detail="Historical question not found.")
        return updated

    @protected.delete("/api/historical/{question_id}")
    def delete_historical(question_id: str) -> Dict[str, bool]:
        ok = db.delete_historical_question(question_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Historical question not found.")
        return {"deleted": True}

    @protected.post("/api/historical/parse", response_model=BulkParseResponse)
    def parse_historical_bulk(req: BulkParseRequest) -> BulkParseResponse:
        if req.format == "csv":
            return parse_csv_import(req.content, default_source=req.default_source)
        if req.format == "json":
            return parse_json_import(req.content, default_source=req.default_source)
        return parse_bulk_text(req.content, default_source=req.default_source)

    @protected.post("/api/historical/import", response_model=List[HistoricalQuestionRecord])
    def commit_historical_import(req: BulkImportCommitRequest) -> List[HistoricalQuestionRecord]:
        created: List[HistoricalQuestionRecord] = []
        for item in req.questions:
            cls = classify_question_text(item.prompt_text, explicit_category=item.category)
            enriched = item.model_copy(
                update={
                    "archetypes": item.archetypes or cls["archetypes"],
                    "themes": item.themes or cls["themes"],
                    "competencies": item.competencies or cls["competencies"],
                    "title": item.title or item.prompt_text.strip().splitlines()[0][:88],
                }
            )
            created.append(db.create_historical_question(enriched))
        return created

    @protected.get("/api/historical/export")
    def export_historical(format: str = Query(default="json", pattern="^(json|csv)$")):
        records = db.list_historical_questions()
        if format == "csv":
            return PlainTextResponse(
                content=export_historical_to_csv(records),
                media_type="text/csv",
                headers={"Content-Disposition": "attachment; filename=nid_historical_questions.csv"},
            )
        return [r.model_dump() for r in records]

    # ------------------------------------------------------------------
    # Trends & Predictions Analytics
    # ------------------------------------------------------------------

    @protected.get("/api/analytics/overview", response_model=AnalyticsOverviewResponse)
    def analytics_overview(request: Request) -> AnalyticsOverviewResponse:
        settings = db.get_settings()
        return compute_analytics_and_predictions(
            historical_records=db.list_historical_questions(),
            attempts=db.list_practice_attempts(limit=500, profile_code=_profile_code(request)),
            weak_areas=db.list_weak_areas(profile_code=_profile_code(request)),
            settings=settings,
        )

    # ------------------------------------------------------------------
    # Practice History & Weak Areas
    # ------------------------------------------------------------------

    @protected.get("/api/attempts", response_model=List[PracticeAttemptRecord])
    def list_attempts(
        request: Request,
        category: Optional[str] = None,
        status: Optional[str] = None,
    ) -> List[PracticeAttemptRecord]:
        return db.list_practice_attempts(category=category, status=status, profile_code=_profile_code(request))

    @protected.post("/api/attempts", response_model=PracticeAttemptRecord)
    def create_attempt(item: PracticeAttemptCreate, request: Request) -> PracticeAttemptRecord:
        return db.create_practice_attempt(item, profile_code=_profile_code(request))

    @protected.patch("/api/attempts/{attempt_id}", response_model=PracticeAttemptRecord)
    def update_attempt(
        attempt_id: str, patch: PracticeAttemptUpdate, request: Request
    ) -> PracticeAttemptRecord:
        updated = db.update_practice_attempt(attempt_id, patch, profile_code=_profile_code(request))
        if not updated:
            raise HTTPException(status_code=404, detail="Practice attempt not found.")
        return updated

    @protected.delete("/api/attempts/{attempt_id}")
    def delete_attempt(attempt_id: str, request: Request) -> Dict[str, bool]:
        ok = db.delete_practice_attempt(attempt_id, profile_code=_profile_code(request))
        if not ok:
            raise HTTPException(status_code=404, detail="Practice attempt not found.")
        return {"deleted": True}

    @protected.get("/api/weak-areas", response_model=List[WeakAreaRecord])
    def list_weak_areas(request: Request) -> List[WeakAreaRecord]:
        return db.list_weak_areas(profile_code=_profile_code(request))

    @protected.post("/api/weak-areas", response_model=WeakAreaRecord)
    def create_weak_area(item: WeakAreaCreate, request: Request) -> WeakAreaRecord:
        return db.create_weak_area(item, profile_code=_profile_code(request))

    @protected.delete("/api/weak-areas/{weak_id}")
    def delete_weak_area(weak_id: str, request: Request) -> Dict[str, bool]:
        ok = db.delete_weak_area(weak_id, profile_code=_profile_code(request))
        if not ok:
            raise HTTPException(status_code=404, detail="Weak area not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Adaptive Today Study Plan & Section Readiness
    # ------------------------------------------------------------------

    def _compute_today_payload(pcode: str, plan_date: str, auto_populate: bool = True) -> StudyPlanTodayResponse:
        from .study_planner import (
            compute_insights_signature,
            compute_section_readiness,
            compute_today_score_strategy,
            generate_daily_tasks,
        )

        prof = db.get_study_plan_profile(pcode)
        prog = db.list_part_a_progress(profile_code=pcode)
        pa_attempts = db.list_part_a_attempts(profile_code=pcode)
        pb_attempts = db.list_practice_attempts(limit=400, profile_code=pcode)
        w_areas = db.list_weak_areas(profile_code=pcode)
        readiness = compute_section_readiness(
            part_a_progress=prog.get("by_question") or {},
            part_a_attempts=pa_attempts,
            part_b_attempts=pb_attempts,
            weak_areas=w_areas,
            target_exams=prof.target_exams,
            ceed_date=prof.ceed_date,
            nift_date=prof.nift_date,
            today_iso=plan_date,
        )
        current_sig = compute_insights_signature(prof, readiness, plan_date)
        strategy = compute_today_score_strategy(prof, readiness)
        tasks = db.list_study_plan_tasks(plan_date, pcode)
        last_date, last_sig = db.get_study_plan_insights_state(pcode)
        auto_synced = False

        if auto_populate:
            if not tasks:
                tasks = generate_daily_tasks(prof, readiness, plan_date)
                db.save_study_plan_tasks_batch(tasks)
                db.set_study_plan_insights_state(plan_date, current_sig, pcode)
            elif last_date != plan_date or last_sig != current_sig:
                db.clear_pending_auto_tasks(
                    plan_date,
                    profile_code=pcode,
                    keep_completed=True,
                    keep_manual=True,
                )
                kept = db.list_study_plan_tasks(plan_date, pcode)
                reserved_min = sum(t.target_minutes for t in kept)
                next_order = max((t.sort_order for t in kept), default=-1) + 1
                completed_keys = {
                    f"{t.track}:{t.category}"
                    for t in kept
                    if t.status == "completed" and t.category
                }
                new_tasks = generate_daily_tasks(
                    prof,
                    readiness,
                    plan_date,
                    existing_reserved_minutes=reserved_min,
                    start_sort_order=next_order,
                    completed_keys=completed_keys,
                )
                db.save_study_plan_tasks_batch(new_tasks)
                db.set_study_plan_insights_state(plan_date, current_sig, pcode)
                tasks = db.list_study_plan_tasks(plan_date, pcode)
                auto_synced = bool(last_sig)

        return StudyPlanTodayResponse(
            plan_date=plan_date,
            profile=prof,
            part_a_topics=readiness["part_a_topics"],
            part_b_topics=readiness["part_b_topics"],
            readiness_summary=readiness["summary"],
            tasks=tasks,
            strategy_phase=strategy["phase"],
            strategy_headline=strategy["headline"],
            gat_focus=strategy["gat_focus"],
            cat_focus=strategy["cat_focus"],
            auto_synced_from_insights=auto_synced,
        )

    @protected.get("/api/study-plan/today", response_model=StudyPlanTodayResponse)
    def get_study_plan_today(
        request: Request,
        date_str: Optional[str] = Query(default=None, alias="date"),
    ) -> StudyPlanTodayResponse:
        from datetime import date as _date

        pdate = (date_str or _date.today().isoformat())[:10]
        return _compute_today_payload(_profile_code(request), pdate, auto_populate=True)

    @protected.put("/api/study-plan/profile", response_model=StudyPlanProfile)
    def update_study_plan_profile(
        patch: StudyPlanProfileUpdate, request: Request
    ) -> StudyPlanProfile:
        return db.upsert_study_plan_profile(patch, profile_code=_profile_code(request))

    @protected.post("/api/study-plan/regenerate", response_model=StudyPlanTodayResponse)
    def regenerate_study_plan(
        req: StudyPlanRegenerateRequest, request: Request
    ) -> StudyPlanTodayResponse:
        from datetime import date as _date
        from .study_planner import (
            compute_insights_signature,
            compute_section_readiness,
            generate_daily_tasks,
        )

        pcode = _profile_code(request)
        pdate = (req.plan_date or _date.today().isoformat())[:10]
        db.clear_pending_auto_tasks(
            pdate,
            profile_code=pcode,
            keep_completed=req.keep_completed,
            keep_manual=req.keep_manual,
        )
        kept = db.list_study_plan_tasks(pdate, pcode)
        reserved_min = sum(t.target_minutes for t in kept)
        next_order = (max((t.sort_order for t in kept), default=-1) + 1)

        prof = db.get_study_plan_profile(pcode)
        prog = db.list_part_a_progress(profile_code=pcode)
        pa_attempts = db.list_part_a_attempts(profile_code=pcode)
        pb_attempts = db.list_practice_attempts(limit=400, profile_code=pcode)
        w_areas = db.list_weak_areas(profile_code=pcode)
        readiness = compute_section_readiness(
            part_a_progress=prog.get("by_question") or {},
            part_a_attempts=pa_attempts,
            part_b_attempts=pb_attempts,
            weak_areas=w_areas,
            target_exams=prof.target_exams,
            ceed_date=prof.ceed_date,
            nift_date=prof.nift_date,
            today_iso=pdate,
        )
        completed_keys = {
            f"{t.track}:{t.category}"
            for t in kept
            if t.status == "completed" and t.category
        }
        new_tasks = generate_daily_tasks(
            prof,
            readiness,
            pdate,
            existing_reserved_minutes=reserved_min,
            start_sort_order=next_order,
            completed_keys=completed_keys,
        )
        db.save_study_plan_tasks_batch(new_tasks)
        db.set_study_plan_insights_state(
            pdate, compute_insights_signature(prof, readiness, pdate), pcode
        )
        return _compute_today_payload(pcode, pdate, auto_populate=False)

    @protected.post("/api/study-plan/tasks", response_model=StudyPlanTask)
    def create_study_plan_task(
        item: StudyPlanTaskCreate, request: Request
    ) -> StudyPlanTask:
        from datetime import date as _date

        return db.create_study_plan_task(
            item,
            default_date=_date.today().isoformat(),
            profile_code=_profile_code(request),
        )

    @protected.patch("/api/study-plan/tasks/{task_id}", response_model=StudyPlanTask)
    def update_study_plan_task(
        task_id: str, patch: StudyPlanTaskUpdate, request: Request
    ) -> StudyPlanTask:
        updated = db.update_study_plan_task(task_id, patch, profile_code=_profile_code(request))
        if not updated:
            raise HTTPException(status_code=404, detail="Study task not found.")
        return updated

    @protected.delete("/api/study-plan/tasks/{task_id}")
    def delete_study_plan_task(task_id: str, request: Request) -> Dict[str, bool]:
        ok = db.delete_study_plan_task(task_id, profile_code=_profile_code(request))
        if not ok:
            raise HTTPException(status_code=404, detail="Study task not found.")
        return {"deleted": True}

    @protected.post("/api/study-plan/sync", response_model=StudyPlanTodayResponse)
    def sync_study_plan(req: StudyPlanSyncRequest, request: Request) -> StudyPlanTodayResponse:
        from datetime import date as _date

        pcode = _profile_code(request)
        pdate = (req.plan_date or _date.today().isoformat())[:10]
        if req.profile:
            db.upsert_study_plan_profile(
                StudyPlanProfileUpdate(
                    daily_hours=req.profile.daily_hours,
                    target_exams=req.profile.target_exams,
                    ceed_date=req.profile.ceed_date,
                    nift_date=req.profile.nift_date,
                ),
                profile_code=pcode,
            )
        existing = db.list_study_plan_tasks(pdate, pcode)
        if not existing and req.tasks:
            fixed = [t.model_copy(update={"profile_code": pcode, "plan_date": pdate}) for t in req.tasks]
            db.save_study_plan_tasks_batch(fixed)
        return _compute_today_payload(pcode, pdate, auto_populate=True)

    @protected.get("/api/study-plan/daily-receipt", response_model=DailyReceiptResponse)
    def get_daily_receipt(
        request: Request,
        date_str: Optional[str] = Query(default=None, alias="date"),
        tz_offset: int = Query(default=-330),
    ) -> DailyReceiptResponse:
        from datetime import date as _date

        rdate = (date_str or _date.today().isoformat())[:10]
        summary = db.get_daily_receipt_summary(
            rdate,
            profile_code=_profile_code(request),
            tz_offset_minutes=tz_offset,
        )
        return DailyReceiptResponse(**summary)

    @protected.get("/api/study-plan/calendar-month", response_model=CalendarMonthResponse)
    def get_calendar_month(
        request: Request,
        year: Optional[int] = Query(default=None),
        month: Optional[int] = Query(default=None),
        tz_offset: int = Query(default=-330),
    ) -> CalendarMonthResponse:
        from datetime import date as _date

        today = _date.today()
        y = year if year is not None else today.year
        m = month if month is not None else today.month
        summary = db.get_calendar_month_summary(
            y,
            m,
            profile_code=_profile_code(request),
            tz_offset_minutes=tz_offset,
        )
        return CalendarMonthResponse(**summary)

    # ------------------------------------------------------------------
    # Per-User Saved Part A, Historical & DNA Bookmarks
    # ------------------------------------------------------------------

    @protected.get("/api/saved-items", response_model=SavedItemsResponse)
    def get_saved_items(request: Request) -> Dict[str, Any]:
        return db.get_saved_items(profile_code=_profile_code(request))

    @protected.put("/api/saved-items", response_model=SavedItemsResponse)
    def toggle_saved_item(body: SavedItemToggleRequest, request: Request) -> Dict[str, Any]:
        return db.set_saved_item(
            item_type=body.item_type,
            item_id=body.item_id,
            saved=body.saved,
            profile_code=_profile_code(request),
        )

    @protected.post("/api/saved-items/sync", response_model=SavedItemsResponse)
    def sync_saved_items(body: SavedItemsSyncRequest, request: Request) -> Dict[str, Any]:
        return db.sync_saved_items(
            part_a_ids=body.part_a_ids,
            historical_ids=body.historical_ids,
            dna_ids=body.dna_ids,
            profile_code=_profile_code(request),
        )

    # ------------------------------------------------------------------
    # Visual Library System
    # ------------------------------------------------------------------
    @protected.get("/api/visual-library/catalogue")
    def get_visual_library_catalogue() -> Dict[str, Any]:
        return db.get_visual_library_catalogue()

    @protected.post("/api/visual-library/progress")
    def update_visual_library_progress(req: VisualLibraryProgressUpdate) -> Dict[str, Any]:
        return db.update_visual_library_progress(
            subject_name=req.subject_name,
            category_id=req.category_id,
            level_1_studied=req.level_1_studied,
            level_2_reproduced=req.level_2_reproduced,
            level_3_adapted=req.level_3_adapted,
            drill_time_seconds=req.drill_time_seconds,
            notes=req.notes,
        )

    @protected.get("/api/insights/readiness")
    def get_readiness_insights(
        request: Request,
        date_str: Optional[str] = Query(default=None, alias="date"),
    ) -> Dict[str, Any]:
        from datetime import date as _date
        from .study_planner import compute_readiness_insights

        pcode = _profile_code(request)
        pdate = (date_str or _date.today().isoformat())[:10]
        prof = db.get_study_plan_profile(pcode)
        prog = db.list_part_a_progress(profile_code=pcode)
        pa_attempts = db.list_part_a_attempts(profile_code=pcode)
        pb_attempts = db.list_practice_attempts(limit=400, profile_code=pcode)
        w_areas = db.list_weak_areas(profile_code=pcode)
        return compute_readiness_insights(
            profile=prof,
            part_a_progress=prog.get("by_question") or {},
            part_a_attempts=pa_attempts,
            part_b_attempts=pb_attempts,
            weak_areas=w_areas,
            today_iso=pdate,
        )

    # ------------------------------------------------------------------
    # Part A (CEED Part A & NIFT GAT) CBT Exam & Prep Lab
    # ------------------------------------------------------------------

    @protected.get("/api/part-a/present-gk")
    def get_present_gk_overview(request: Request) -> Dict[str, Any]:
        from .part_a_store import build_present_gk_overview

        pcode = _profile_code(request)
        prog = db.list_part_a_progress(profile_code=pcode)
        return build_present_gk_overview(prog.get("by_question") or {})

    @protected.get("/api/part-a/questions")
    def list_part_a_questions(
        exam: Optional[str] = None,
        section: Optional[str] = None,
        question_type: Optional[str] = None,
        year: Optional[int] = None,
        category: Optional[str] = None,
        authentic_only: bool = False,
    ) -> List[Dict[str, Any]]:
        from .part_a_store import filter_part_a_questions
        return filter_part_a_questions(
            exam=exam,
            section=section,
            question_type=question_type,
            year=year,
            category=category,
            authentic_only=authentic_only,
            generated_questions=None if authentic_only else db.list_part_a_generated_questions(),
        )

    @protected.get("/api/part-a/categories")
    def list_part_a_categories() -> List[Dict[str, Any]]:
        from .part_a_store import build_part_a_category_summary
        return build_part_a_category_summary(
            generated_questions=db.list_part_a_generated_questions()
        )

    @protected.post("/api/part-a/generate")
    async def generate_part_a_questions(payload: PartAGenerateRequest, request: Request) -> List[Dict[str, Any]]:
        from .part_a_store import (
            PART_A_BATCH_JSON_SCHEMA,
            build_part_a_generation_prompts,
        )

        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        category = payload.category
        exam = str(payload.exam or "ALL").upper()
        count = max(1, min(8, int(payload.count or 5)))

        settings = db.get_settings()
        sys_p, usr_p, resolved_cat = build_part_a_generation_prompts(
            category=category,
            exam=exam,
            count=count,
        )
        try:
            data, raw_text, _ = await llm_service.generate_custom_json(
                settings=settings,
                system_prompt=sys_p,
                user_prompt=usr_p,
                json_schema=PART_A_BATCH_JSON_SCHEMA,
                max_tokens=2800,
            )
        except LLMProviderError as exc:
            raise HTTPException(status_code=503, detail=_safe_error_detail(exc, settings)) from exc

        import json as _json
        raw_qs = data.get("questions") if isinstance(data, dict) else None
        if not isinstance(raw_qs, list) or not raw_qs:
            # Handle models returning a top-level JSON array or single question object
            try:
                stripped = raw_text.strip().strip("`")
                if stripped.startswith("json"):
                    stripped = stripped[4:].strip()
                parsed_raw = _json.loads(stripped)
                if isinstance(parsed_raw, list):
                    raw_qs = parsed_raw
                elif isinstance(parsed_raw, dict) and isinstance(parsed_raw.get("questions"), list):
                    raw_qs = parsed_raw["questions"]
            except Exception:
                pass
        if (not isinstance(raw_qs, list) or not raw_qs) and isinstance(data, dict) and (data.get("question_text") or data.get("question")):
            raw_qs = [data]
        if not isinstance(raw_qs, list) or not raw_qs:
            raise HTTPException(status_code=502, detail="AI did not return valid Part A questions.")

        normalized: List[Dict[str, Any]] = []
        for q in raw_qs[:count]:
            qt = str(q.get("question_type") or "MCQ").upper()
            if qt not in ("NAT", "MSQ", "MCQ"):
                qt = "MCQ"
            ex = str(q.get("exam") or q.get("exam_style") or ("NIFT" if exam == "NIFT" else "CEED")).upper()
            ex = "NIFT" if "NIFT" in ex else "CEED"
            marks = 4 if (ex == "CEED" and qt in ("NAT", "MSQ")) else (3 if ex == "CEED" else 1)
            neg = 1 if (ex == "CEED" and qt == "MSQ") else (0.5 if (ex == "CEED" and qt == "MCQ") else (0.25 if ex == "NIFT" else 0))
            opts = q.get("options") if isinstance(q.get("options"), list) else []
            if qt == "NAT":
                opts = []
            else:
                opts = [re.sub(r"^\s*\(?[A-Da-d]\)?[\.\)\:]\s*", "", str(o)).strip() for o in opts]
            q_txt = str(q.get("question_text") or q.get("question") or "").strip()
            if not q_txt:
                continue
            from urllib.parse import quote as _url_quote
            safe_svg = _sanitize_svg(str(q.get("diagram_svg") or ""))
            img_url = f"data:image/svg+xml;utf8,{_url_quote(safe_svg)}" if safe_svg else ""
            normalized.append({
                "exam": ex,
                "year": 2027,
                "section": str(q.get("section") or resolved_cat),
                "category": resolved_cat,
                "subtopic": str(q.get("subtopic") or "AI Practice"),
                "question_type": qt,
                "question_text": q_txt,
                "image_url": img_url,
                "options": [str(o) for o in opts],
                "correct_answer": str(q.get("correct_answer") or "").strip(),
                "marks": marks,
                "negative_marks": neg,
                "explanation": str(q.get("explanation") or "").strip(),
            })

        return db.save_part_a_generated_questions(normalized)

    @protected.get("/api/part-a/predicted-mock")
    def get_predicted_part_a_mock(exam: str = "CEED") -> Dict[str, Any]:
        from .part_a_store import build_predicted_part_a_mock
        return build_predicted_part_a_mock(
            exam=exam,
            generated_questions=db.list_part_a_generated_questions(),
        )

    @protected.post("/api/part-a/predicted-mock/generate")
    async def generate_predicted_part_a_sprint(payload: PartASprintRequest, request: Request) -> Dict[str, Any]:
        import asyncio as _asyncio
        import json as _json
        from urllib.parse import quote as _url_quote
        from .part_a_store import (
            PART_A_BATCH_JSON_SCHEMA,
            build_predicted_sprint_prompts,
        )

        limiter.check(_client_ip(request), "ai", max_requests=ai_rate_limit, window_seconds=60)
        exam = "NIFT" if str(payload.exam or "CEED").upper() == "NIFT" else "CEED"
        settings = db.get_settings()
        batches = build_predicted_sprint_prompts(exam=exam)

        async def run_batch(b: Dict[str, Any]) -> List[Dict[str, Any]]:
            for attempt in range(3):
                try:
                    data, raw_text, _ = await llm_service.generate_custom_json(
                        settings=settings,
                        system_prompt=b["system_prompt"],
                        user_prompt=b["user_prompt"],
                        json_schema=PART_A_BATCH_JSON_SCHEMA,
                        max_tokens=2800,
                    )
                    raw_qs = data.get("questions") if isinstance(data, dict) else None
                    if not isinstance(raw_qs, list) or not raw_qs:
                        stripped = raw_text.strip().strip("`")
                        if stripped.startswith("json"):
                            stripped = stripped[4:].strip()
                        pr = _json.loads(stripped)
                        raw_qs = pr if isinstance(pr, list) else pr.get("questions", [])

                    out: List[Dict[str, Any]] = []
                    for q in (raw_qs or [])[: b["count"]]:
                        qt = str(q.get("question_type") or b["qtype"]).upper()
                        if qt not in ("NAT", "MSQ", "MCQ"):
                            qt = b["qtype"]
                        marks = 4 if (exam == "CEED" and qt in ("NAT", "MSQ")) else (3 if exam == "CEED" else 1)
                        neg = 1 if (exam == "CEED" and qt == "MSQ") else (0.5 if (exam == "CEED" and qt == "MCQ") else (0.25 if exam == "NIFT" else 0))
                        opts = [] if qt == "NAT" else [re.sub(r"^\s*\(?[A-Da-d]\)?[\.\)\:]\s*", "", str(o)).strip() for o in (q.get("options") or [])]
                        q_txt = str(q.get("question_text") or q.get("question") or "").strip()
                        if not q_txt:
                            continue
                        safe_svg = _sanitize_svg(str(q.get("diagram_svg") or ""))
                        img_url = f"data:image/svg+xml;utf8,{_url_quote(safe_svg)}" if safe_svg else ""
                        sec_val = str(q.get("section") or b["section"])
                        if exam == "NIFT" and b["label"] == "Communication & GK":
                            sub_l = str(q.get("subtopic") or "").lower()
                            if any(k in sub_l for k in ("gk", "textile", "heritage", "craft", "culture", "award", "history")):
                                sec_val = "GK & Textile Affairs"
                            else:
                                sec_val = "Communication & English"
                        out.append({
                            "exam": exam,
                            "year": 2027,
                            "section": sec_val,
                            "category": b["categories"][0],
                            "subtopic": str(q.get("subtopic") or "Predicted 2027"),
                            "question_type": qt,
                            "question_text": q_txt,
                            "image_url": img_url,
                            "options": opts,
                            "correct_answer": str(q.get("correct_answer") or "").strip(),
                            "marks": marks,
                            "negative_marks": neg,
                            "explanation": str(q.get("explanation") or "").strip(),
                        })
                    return out
                except LLMProviderError:
                    if attempt < 2:
                        await _asyncio.sleep(2 * (attempt + 1))
                    else:
                        return []
                except Exception:
                    return []
            return []

        results = await _asyncio.gather(*(run_batch(b) for b in batches))
        flat: List[Dict[str, Any]] = [q for grp in results for q in grp]
        if not flat:
            raise HTTPException(status_code=503, detail="AI service is temporarily busy. Please try the Instant Predicted Mock or retry in a moment.")

        saved = db.save_part_a_generated_questions(flat)
        if exam == "CEED":
            sections = [s for s in ("NAT", "MSQ", "MCQ") if any(q["question_type"] == s for q in saved)]
            return {
                "id": f"predicted-sprint-ceed-{len(saved)}",
                "title": f"CEED 2027 Fresh AI Predicted Sprint ({len(saved)} Qs)",
                "exam": "CEED",
                "description": "Brand-new on-demand predicted questions generated from 2019–2026 CEED Part A patterns.",
                "duration_minutes": max(15, round(len(saved) * 1.5)),
                "sections": sections or ["NAT", "MSQ", "MCQ"],
                "group_by": "question_type",
                "marking_summary": "NAT: +4 / 0  •  MSQ: +4 / -1  •  MCQ: +3 / -0.5",
                "has_diagrams": any(bool(q.get("image_url")) for q in saved),
                "questions": saved,
                "total_marks": sum(q["marks"] for q in saved),
            }

        sections_nift = [s for s in ("Quantitative Ability", "Analytical Ability", "Communication & English", "GK & Textile Affairs") if any(q["section"] == s for q in saved)]
        return {
            "id": f"predicted-sprint-nift-{len(saved)}",
            "title": f"NIFT 2027 Fresh AI Predicted Sprint ({len(saved)} Qs)",
            "exam": "NIFT",
            "description": "Brand-new on-demand predicted NIFT GAT questions modeled on past papers.",
            "duration_minutes": max(15, len(saved)),
            "sections": sections_nift or ["Quantitative Ability", "Analytical Ability", "Communication & English", "GK & Textile Affairs"],
            "group_by": "section",
            "marking_summary": "MCQ: +1 / -0.25",
            "has_diagrams": any(bool(q.get("image_url")) for q in saved),
            "questions": saved,
            "total_marks": sum(q["marks"] for q in saved),
        }

    @protected.get("/api/part-a/papers")
    def list_part_a_papers() -> List[Dict[str, Any]]:
        from .part_a_store import build_part_a_cbt_papers
        return build_part_a_cbt_papers()

    @protected.get("/api/part-a/study-notes")
    def list_part_a_study_notes() -> List[Dict[str, Any]]:
        from .part_a_store import STUDY_PREP_GUIDES
        return STUDY_PREP_GUIDES

    @protected.get("/api/part-a/attempts")
    def list_part_a_attempts(request: Request) -> List[Dict[str, Any]]:
        return db.list_part_a_attempts(profile_code=_profile_code(request))

    @protected.post("/api/part-a/attempts")
    def create_part_a_attempt(payload: Dict[str, Any], request: Request) -> Dict[str, Any]:
        return db.save_part_a_attempt(payload, profile_code=_profile_code(request))

    @protected.get("/api/part-a/progress")
    def get_part_a_progress(request: Request) -> Dict[str, Any]:
        return db.list_part_a_progress(profile_code=_profile_code(request))

    @protected.post("/api/part-a/progress")
    def save_part_a_progress(payload: Dict[str, Any], request: Request) -> Dict[str, Any]:
        items = payload.get("items") if isinstance(payload, dict) else None
        if not isinstance(items, list):
            items = [payload] if isinstance(payload, dict) and payload.get("question_id") else []
        return db.upsert_part_a_progress(items, profile_code=_profile_code(request))

    @protected.post("/api/part-a/progress/sync")
    def sync_part_a_progress(payload: Dict[str, Any], request: Request) -> Dict[str, Any]:
        p_items = payload.get("progress_items") if isinstance(payload.get("progress_items"), list) else []
        attempts = payload.get("attempts") if isinstance(payload.get("attempts"), list) else []
        return db.sync_profile_data(_profile_code(request), p_items, attempts)

    @protected.get("/api/visual-library/daily-workout")
    def get_visual_library_daily_workout() -> List[Dict[str, Any]]:
        return db.get_visual_library_daily_workout()

    @protected.post("/api/visual-library/reset-progress")
    def reset_visual_library_progress() -> Dict[str, bool]:
        ok = db.reset_visual_library_progress()
        return {"reset": ok}

    # ------------------------------------------------------------------
    # Live Community Presence Tracker (Strict Real Live Sessions Only)
    # ------------------------------------------------------------------
    _active_clients: Dict[str, float] = {}

    @protected.post("/api/presence/ping")
    async def presence_ping(request: Request) -> Dict[str, Any]:
        now = time.time()
        client_id = None
        try:
            body = await request.json()
            if isinstance(body, dict):
                client_id = body.get("client_id")
        except Exception:
            pass

        if not client_id:
            client_id = _profile_code(request) or _client_ip(request)

        _active_clients[str(client_id)[:64]] = now

        # Prune inactive sessions older than 75s (heartbeat is every 20s)
        cutoff = now - 75
        expired = [cid for cid, last in _active_clients.items() if last < cutoff]
        for cid in expired:
            _active_clients.pop(cid, None)

        real_count = max(1, len(_active_clients))

        return {
            "live_count": real_count,
            "real_connected": real_count,
            "timestamp": now,
        }

    @protected.get("/api/presence")
    async def get_presence(request: Request) -> Dict[str, Any]:
        return await presence_ping(request)

    app.include_router(protected)

    return app


app = create_app()

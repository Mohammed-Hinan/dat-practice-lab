"""Comprehensive backend & local-LLM wire-protocol test suite for DAT Practice Lab."""

from __future__ import annotations

import base64
import io
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, Dict, List

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.database import Database
from app.llm_service import LLMProviderError as _LLMError, validate_endpoint, validate_local_endpoint
from app.main import _sanitize_svg, create_app
from app.ollama_provider import LLMProviderError
from app.prediction_engine import allocate_categories_mode_a, allocate_categories_mode_b
from app.question_bank import export_historical_to_csv
from app.schemas import HistoricalQuestionRecord
from app.taxonomy import CATEGORIES


class _AuthedClient:
    """Thin TestClient wrapper attaching a registered Bearer token to requests."""

    def __init__(self, raw: TestClient, token: str, user: Dict[str, Any]):
        self.raw = raw
        self.token = token
        self.user = user

    def _hdrs(self, extra=None):
        h = {"Authorization": f"Bearer {self.token}"}
        if extra:
            h.update(extra)
        return h

    def get(self, url, **kwargs):
        kwargs["headers"] = self._hdrs(kwargs.get("headers"))
        return self.raw.get(url, **kwargs)

    def post(self, url, **kwargs):
        kwargs["headers"] = self._hdrs(kwargs.get("headers"))
        return self.raw.post(url, **kwargs)

    def put(self, url, **kwargs):
        kwargs["headers"] = self._hdrs(kwargs.get("headers"))
        return self.raw.put(url, **kwargs)

    def patch(self, url, **kwargs):
        kwargs["headers"] = self._hdrs(kwargs.get("headers"))
        return self.raw.patch(url, **kwargs)

    def delete(self, url, **kwargs):
        kwargs["headers"] = self._hdrs(kwargs.get("headers"))
        return self.raw.delete(url, **kwargs)


def _make_authed_client(app, username: str = "tester_one") -> _AuthedClient:
    raw = TestClient(app)
    res = raw.post(
        "/api/auth/register",
        json={"username": username, "password": "strongpassword123", "display_name": username},
    )
    assert res.status_code == 200, res.text
    data = res.json()
    return _AuthedClient(raw=raw, token=data["token"], user=data["user"])


def _make_valid_llm_question(
    category: str,
    title: str,
    scenario: str | None = None,
    time_minutes: int = 30,
) -> str:
    payload = {
        "title": title,
        "category": category,
        "programme_tags": ["Strategic Design Management", "Universal Design"],
        "archetypes": ["Problem identification", "Human-centred design"],
        "competencies": ["Observation", "Empathy", "Problem framing", "Visual communication"],
        "difficulty": "Medium",
        "time_minutes": time_minutes,
        "total_marks": 20,
        "scenario": scenario
        or (
            f"At a busy suburban railway foot-over-bridge during evening peak hours ({title}), "
            "commuters carrying heavy bags, elderly passengers, and street hawkers share a narrow "
            "wet staircase with poor signage and erratic lighting."
        ),
        "subquestions": [
            {
                "label": "A",
                "instruction": "Identify five distinct usability, safety, or communication problems affecting different stakeholders in this space.",
                "marks": 10,
                "deliverables": ["Five numbered observations", "Brief stakeholder mapping"],
            },
            {
                "label": "B",
                "instruction": "Select the most urgent problem, justify your prioritisation, and sketch a practical low-maintenance intervention.",
                "marks": 10,
                "deliverables": ["One annotated sketch", "Short implementation rationale"],
            },
        ],
        "constraints": [
            "Intervention must not require structural demolition",
            "Must work during power outages",
        ],
        "sketching_requirements": [
            "Include at least one perspective or cutaway annotated sketch showing human scale"
        ],
        "visual_sketch_prompt": "eye-level 1-point perspective of suburban Indian railway footbridge during rain, commuters holding umbrellas, elderly passenger gripping handrail",
        "evaluation_rubric": [
            {"criterion": "Depth of observation & stakeholder empathy", "marks": 5},
            {"criterion": "Prioritisation logic & problem framing", "marks": 5},
            {"criterion": "Practicality & constraint sensitivity", "marks": 5},
            {"criterion": "Clarity of visual & written communication", "marks": 5},
        ],
        "practice_priority": 4,
        "priority_reason": "Addresses recurring public-infrastructure and inclusive design competencies.",
        "prediction_confidence": "Low",
        "historical_pattern_references": [],
        "suggested_time_split": [
            {"activity": "Understand scenario & stakeholders", "minutes": 4},
            {"activity": "Identify & prioritise issues", "minutes": 6},
            {"activity": "Sketch & annotate intervention", "minutes": 15},
            {"activity": "Refine & verify constraints", "minutes": max(1, time_minutes - 25)},
        ],
    }
    return json.dumps(payload)


def _extract_requested_category(user_prompt: str) -> str:
    for c in CATEGORIES:
        if f"Required Category (exact string): {c}" in user_prompt:
            return c
    return "Design aptitude"


def _start_local_mock_server(handler_cls):
    server = HTTPServer(("127.0.0.1", 0), handler_cls)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def test_local_endpoint_guard_blocks_cloud_apis():
    assert validate_local_endpoint("http://localhost:11434") == "http://localhost:11434"
    assert validate_local_endpoint("http://127.0.0.1:1234/v1") == "http://127.0.0.1:1234/v1"
    with pytest.raises(LLMProviderError):
        validate_local_endpoint("ftp://invalid.endpoint.internal")
    with pytest.raises(LLMProviderError):
        validate_local_endpoint("not_a_valid_url")


def test_mode_a_all_seven_categories_and_multi_category():
    allocated_all = allocate_categories_mode_a(list(CATEGORIES), len(CATEGORIES))
    assert len(allocated_all) == len(CATEGORIES)
    assert set(allocated_all) == set(CATEGORIES)
    assert "Logos, Symbols & Signs" in allocated_all

    allocated_two = allocate_categories_mode_a(["Problem identification", "Design aptitude"], 4)
    assert len(allocated_two) == 4
    assert allocated_two.count("Problem identification") == 2
    assert allocated_two.count("Design aptitude") == 2


def test_mode_b_completely_balanced_distribution():
    allocated = allocate_categories_mode_b(len(CATEGORIES), "completely_balanced", [])
    assert len(allocated) == len(CATEGORIES)
    assert set(allocated) == set(CATEGORIES)


def test_empty_historical_bank_produces_low_confidence_warning(tmp_path: Path):
    db = Database(tmp_path / "test.db")
    client = _make_authed_client(create_app(db_instance=db))

    res = client.get("/api/analytics/overview")
    assert res.status_code == 200
    data = res.json()
    assert data["confidence_level"] == "Low"
    assert data["low_confidence_warning"] is not None
    assert "No historical NID M.Des questions" in data["low_confidence_warning"]
    assert data["dataset_summary"]["total_records"] == 0


def test_historical_bulk_csv_json_import_edit_and_prediction_scoring(tmp_path: Path):
    db = Database(tmp_path / "hist.db")
    client = _make_authed_client(create_app(db_instance=db))

    # 1. CSV import with unknown year & marks preserved as None
    csv_text = (
        "title,prompt_text,year,category,programme_tags,marks,source\n"
        "Monsoon Commuter Shelter,Observe commuters waiting at a rain-swept bus stop and identify 5 problems then sketch an intervention.,2024,Problem identification,Universal Design; Strategic Design Management,20,Past Paper\n"
        "Wordless Tea Stall Story,Create a 5-frame storyboard without dialogue showing a stray dog helping an elderly vendor at a railway tea stall.,,Storyboard,Animation Film Design,,Memory Recall\n"
        "Bamboo Kitchen Organizer,Explain three properties of split bamboo and redesign a compact spice rack for small urban kitchens.,2023,Product sketch,Product Design,25,Archive\n"
    )
    parse_csv = client.post("/api/historical/parse", json={"format": "csv", "content": csv_text})
    assert parse_csv.status_code == 200
    drafts = parse_csv.json()["drafts"]
    assert len(drafts) == 3
    assert drafts[1]["year"] is None
    assert drafts[1]["marks"] is None
    saved_csv = client.post("/api/historical/import", json={"questions": drafts}).json()
    assert len(saved_csv) == 3

    # 2. Bulk text import with inline tags
    bulk_text = (
        "[2022] [Category: Composition] Design a wordless civic poster raising awareness about water conservation in apartment complexes.\n\n"
        "[2021] Redesign a foldable walking cane for elderly commuters navigating crowded metro stations."
    )
    parse_txt = client.post("/api/historical/parse", json={"format": "text", "content": bulk_text})
    assert parse_txt.status_code == 200
    txt_drafts = parse_txt.json()["drafts"]
    assert len(txt_drafts) == 2
    assert txt_drafts[0]["year"] == 2022
    assert txt_drafts[0]["category"] == "Composition"
    client.post("/api/historical/import", json={"questions": txt_drafts})

    # 3. JSON import to reach >= 10 dated questions across >= 3 years -> Medium confidence
    json_items = [
        {
            "prompt_text": f"Analyse everyday accessibility and public infrastructure friction in a civic facility variant {i}, identify 5 issues and sketch an inclusive service kiosk.",
            "year": 2020 + (i % 5),
            "category": CATEGORIES[i % len(CATEGORIES)],
            "programme_tags": ["Universal Design", "Strategic Design Management"],
            "marks": 20,
            "source": "Verified Compilation",
        }
        for i in range(8)
    ]
    parse_json = client.post(
        "/api/historical/parse",
        json={"format": "json", "content": json.dumps(json_items)},
    )
    assert parse_json.status_code == 200
    client.post("/api/historical/import", json={"questions": parse_json.json()["drafts"]})

    # Edit one record
    edit_res = client.put(
        f"/api/historical/{saved_csv[1]['id']}",
        json={"notes": "Verified from student notebook"},
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["notes"] == "Verified from student notebook"

    # Verify CSV export
    exp = client.get("/api/historical/export?format=csv")
    assert exp.status_code == 200
    assert "Monsoon Commuter Shelter" in exp.text

    # Analytics reflects 13 records across 5 distinct years -> Medium confidence, non-zero scores
    ana = client.get("/api/analytics/overview").json()
    assert ana["dataset_summary"]["total_records"] == 13
    assert ana["dataset_summary"]["distinct_years"] >= 4
    assert ana["confidence_level"] in ("Medium", "High")
    assert ana["theme_priorities"][0]["practice_priority_score"] > 50


def test_real_http_ollama_and_lmstudio_wire_protocols_plus_originality_retry(tmp_path: Path):
    """Spins up real local HTTP servers speaking Ollama and OpenAI/LM Studio JSON protocols."""
    ollama_state = {"chat_calls": 0}

    class OllamaMockHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def do_GET(self):
            if self.path == "/api/tags":
                body = json.dumps({"models": [{"name": "qwen2.5:7b"}, {"name": "llama3.1:8b"}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            req = json.loads(self.rfile.read(length).decode())
            if self.path == "/api/chat":
                ollama_state["chat_calls"] += 1
                n = ollama_state["chat_calls"]
                user_msg = req["messages"][1]["content"]
                cat = _extract_requested_category(user_msg)
                # Call 1 returns invalid JSON to verify schema retry
                if n == 1:
                    content = "{ broken json not valid"
                # Call 3 deliberately duplicates Call 2 to verify originality retry!
                elif n == 3:
                    content = _make_valid_llm_question(
                        cat,
                        "Monsoon Railway Footbridge Audit",
                        scenario="Commuters and elderly passengers navigating a wet suburban railway footbridge with erratic lighting and hawker stalls blocking stairs.",
                    )
                else:
                    unique_scenarios = [
                        f"A rural primary health centre vaccination morning ({n}) where multilingual mothers, nurses, and cold-chain staff coordinate under limited shade.",
                        f"A compact urban hostel laundry terrace ({n}) shared by 60 design students during humid monsoon weeks with limited drying space.",
                        f"A heritage terracotta artisan workshop ({n}) adapting traditional clay cooling vessels for modern small-apartment balconies.",
                        f"A night-shift interstate bus terminal canteen ({n}) serving drowsy travellers, drivers, and elderly passengers with zero digital signage.",
                        f"A crowded municipal public library children's reading corner ({n}) transitioning between quiet study and tactile storytelling sessions.",
                        f"An electric cargo tricycle fleet ({n}) delivering fragile glass milk bottles through narrow historic lanes at dawn.",
                        f"A coastal fishermen's dry-dock repair yard ({n}) repurposing discarded nylon nets into modular community shade structures.",
                        f"A steep hill-station school walkway ({n}) navigated daily by young children carrying heavy schoolbags in fog and rain.",
                        f"A busy city flower market auction yard ({n}) at 5 AM managing perishable marigold crates, wet stone floors, and handcart traffic.",
                        f"A neighbourhood tailoring collective ({n}) sorting fabric offcuts into durable school pouches without industrial machinery.",
                    ]
                    title = "Monsoon Railway Footbridge Audit" if n == 2 else f"Original NID Challenge #{n} ({cat})"
                    scen = (
                        "Commuters and elderly passengers navigating a wet suburban railway footbridge with erratic lighting and hawker stalls blocking stairs."
                        if n == 2
                        else unique_scenarios[n % len(unique_scenarios)]
                    )
                    content = _make_valid_llm_question(cat, title, scenario=scen)

                resp = json.dumps({"message": {"role": "assistant", "content": content}}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(resp)
                return
            self.send_response(404)
            self.end_headers()

    class LMStudioMockHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def do_GET(self):
            if self.path == "/v1/models":
                body = json.dumps({"data": [{"id": "qwen2.5-7b-instruct"}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            req = json.loads(self.rfile.read(length).decode())
            if self.path == "/v1/chat/completions":
                user_msg = req["messages"][1]["content"]
                cat = _extract_requested_category(user_msg)
                content = _make_valid_llm_question(
                    cat,
                    f"LM Studio {cat} Examination Prompt",
                    scenario="Inside a quiet regional botanical conservatory, a visiting illustrator drops a sketchbook into a koi pond while a caretaker watches.",
                )
                resp = json.dumps(
                    {"choices": [{"message": {"role": "assistant", "content": content}}]}
                ).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(resp)
                return
            self.send_response(404)
            self.end_headers()

    ollama_srv, ollama_port = _start_local_mock_server(OllamaMockHandler)
    lms_srv, lms_port = _start_local_mock_server(LMStudioMockHandler)

    try:
        db = Database(tmp_path / "wire.db")
        client = _make_authed_client(create_app(db_instance=db))

        # Configure real localhost ports for Ollama and LM Studio
        cfg = client.get("/api/settings").json()
        cfg["provider"] = "ollama"
        cfg["ollama_base_url"] = f"http://127.0.0.1:{ollama_port}"
        cfg["lmstudio_base_url"] = f"http://127.0.0.1:{lms_port}/v1"
        cfg["model"] = "qwen2.5:7b"
        client.put("/api/settings", json=cfg)

        # 1. Verify Ollama discovery over real HTTP
        st_ol = client.post("/api/llm/test", json={"provider": "ollama"}).json()
        assert st_ol["connected"] is True
        assert "qwen2.5:7b" in st_ol["models"]

        # 2. Verify LM Studio discovery over real HTTP
        st_lm = client.post("/api/llm/test", json={"provider": "lmstudio"}).json()
        assert st_lm["connected"] is True
        assert "qwen2.5-7b-instruct" in st_lm["models"]

        # 3. Generate 2 questions: Call 1 triggers JSON retry, Call 2 saves title,
        #    Call 3 duplicates Call 2 -> triggers originality retry -> Call 4 returns unique question!
        gen2 = client.post(
            "/api/questions/generate",
            json={
                "mode": "category",
                "categories": ["Problem identification", "Product sketch"],
                "count": 2,
                "time_minutes": 30,
            },
        )
        assert gen2.status_code == 200
        qs = gen2.json()["questions"]
        assert len(qs) == 2
        assert qs[0]["title"] != qs[1]["title"]
        assert ollama_state["chat_calls"] == 4  # 1 broken JSON + 1 valid + 1 duplicate rejected + 1 original!

        # 4. Generate all categories (including Logos, Symbols & Signs) via Mode A
        gen_all = client.post(
            "/api/questions/generate",
            json={"mode": "category", "categories": list(CATEGORIES), "count": len(CATEGORIES), "time_minutes": 20},
        )
        assert gen_all.status_code == 200
        assert {q["category"] for q in gen_all.json()["questions"]} == set(CATEGORIES)

        # 5. Generate complete 3-question Exam Simulator paper
        exam = client.post(
            "/api/exams/generate",
            json={
                "num_questions": 3,
                "total_time_minutes": 90,
                "difficulty": "Mixed",
                "category_distribution": "balanced",
                "paper_strategy": "prediction_oriented",
                "historical_relevance": "high",
            },
        )
        assert exam.status_code == 200
        paper = exam.json()
        assert len(paper["questions"]) == 3
        assert sum(q["time_minutes"] for q in paper["questions"]) == 90

        # 6. Switch to LM Studio and generate a Storyboard prompt over real HTTP
        cfg["provider"] = "lmstudio"
        cfg["model"] = "qwen2.5-7b-instruct"
        client.put("/api/settings", json=cfg)
        lm_res = client.post(
            "/api/questions/generate",
            json={"mode": "category", "categories": ["Storyboard"], "count": 1, "time_minutes": 30},
        )
        assert lm_res.status_code == 200
        assert lm_res.json()["questions"][0]["provider_used"] == "lmstudio"
        assert lm_res.json()["questions"][0]["category"] == "Storyboard"
    finally:
        ollama_srv.shutdown()
        lms_srv.shutdown()


def test_persistence_across_restart_for_practice_history(tmp_path: Path):
    db_file = tmp_path / "persist.db"
    c1 = _make_authed_client(create_app(db_instance=Database(db_file)), username="persist_user")

    create = c1.post(
        "/api/attempts",
        json={
            "question_title": "Hospital OPD Wayfinding Challenge",
            "category": "Problem identification",
            "programme_tags": ["Information Design"],
            "time_allocated_minutes": 30,
            "time_spent_seconds": 1620,
            "self_difficulty": "Medium",
            "status": "completed",
            "notes": "Finished sketch on time",
            "rubric_revealed": True,
        },
    )
    assert create.status_code == 200

    # Re-instantiate with same SQLite file and sign in again to verify persistence after restart
    raw2 = TestClient(create_app(db_instance=Database(db_file)))
    login2 = raw2.post(
        "/api/auth/login",
        json={"username": "persist_user", "password": "strongpassword123"},
    )
    assert login2.status_code == 200
    c2 = _AuthedClient(raw=raw2, token=login2.json()["token"], user=login2.json()["user"])
    attempts = c2.get("/api/attempts").json()
    assert len(attempts) == 1
    assert attempts[0]["question_title"] == "Hospital OPD Wayfinding Challenge"
    assert attempts[0]["time_spent_seconds"] == 1620


def test_offline_usability_when_llm_disconnected(tmp_path: Path):
    db = Database(tmp_path / "offline.db")
    client = _make_authed_client(create_app(db_instance=db))

    settings = client.get("/api/settings").json()
    settings["provider"] = "ollama"
    settings["ollama_base_url"] = "http://127.0.0.1:19999"
    settings["model"] = "qwen2.5:7b"
    client.put("/api/settings", json=settings)

    status = client.get("/api/llm/status").json()
    assert status["connected"] is False

    gen = client.post("/api/questions/generate", json={"mode": "balanced_random", "count": 1})
    assert gen.status_code == 503
    assert "offline" in gen.json()["detail"].lower() or "unreachable" in gen.json()["detail"].lower()

    assert client.get("/api/dashboard").status_code == 200
    assert client.get("/api/historical").status_code == 200
    assert client.get("/api/attempts").status_code == 200
    assert client.get("/api/analytics/overview").status_code == 200


def test_drawthings_http_sketch_generation_and_serving(tmp_path: Path):
    import base64

    # Minimal valid 1x1 PNG bytes
    tiny_png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    )
    tiny_b64 = base64.b64encode(tiny_png).decode()

    class DrawThingsMockHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def do_GET(self):
            if self.path == "/sdapi/v1/options":
                body = json.dumps({"model": "dreamshaper_v8_f16.ckpt"}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length).decode())
            if self.path in ("/sdapi/v1/txt2img", "/sdapi/v1/img2img"):
                if self.path == "/sdapi/v1/img2img" and "init_images" in payload:
                    init_b64 = payload["init_images"][0]
                    img = Image.open(io.BytesIO(base64.b64decode(init_b64)))
                    expected_h = payload.get("height")
                    if img.height != expected_h:
                        self.send_response(422)
                        self.send_header("Content-Type", "application/json")
                        self.end_headers()
                        self.wfile.write(
                            json.dumps({
                                "error": "HTTPException",
                                "detail": f"init_images height doesn't match {img.height} from the parameter {expected_h}",
                            }).encode()
                        )
                        return
                body = json.dumps({"images": [tiny_b64]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(404)
            self.end_headers()

    srv, port = _start_local_mock_server(DrawThingsMockHandler)
    try:
        db = Database(tmp_path / "dt.db")
        app = create_app(db_instance=db)
        app.state.drawthings_service.sketches_dir = tmp_path / "sketches"
        app.state.drawthings_service.sketches_dir.mkdir(parents=True, exist_ok=True)
        client = _make_authed_client(app)

        cfg = client.get("/api/settings").json()
        cfg["drawthings_base_url"] = f"http://127.0.0.1:{port}"
        cfg["auto_unload_llm_for_sketch"] = False
        cfg["sketch_provider"] = "drawthings"
        client.put("/api/settings", json=cfg)

        st = client.get("/api/drawthings/status").json()
        assert st["connected"] is True
        assert st["active_model"] == "dreamshaper_v8_f16.ckpt"

        gen = client.post(
            "/api/drawthings/generate",
            json={
                "prompt": "foldable bamboo spice rack for compact urban kitchen",
                "style_preset": "product_sketch",
            },
        )
        assert gen.status_code == 200
        data = gen.json()
        assert data["mode"] == "txt2img"
        assert data["image_url"].startswith("/api/sketches/sketch_")

        img_resp = client.get(data["image_url"])
        assert img_resp.status_code == 200
        assert img_resp.headers["content-type"] == "image/png"

        # Verify NID / CEED / UCEED Master System Prompt & structured positive/negative prompt crafting
        ess = client.get("/api/drawthings/essence")
        assert ess.status_code == 200
        ess_data = ess.json()
        assert len(ess_data["essence_pillars"]) >= 5
        assert "nid / ceed / uceed visual answer generator" in ess_data["system_prompt"].lower()
        assert "observational_pencil" in ess_data["style_presets"]

        crafted = client.post(
            "/api/drawthings/craft-prompt",
            json={
                "title": "Corner Tea Stall",
                "scenario": "A lively roadside tea stall at dusk with a vendor pouring hot chai into glasses while commuters wait.",
                "category": "Drawing",
                "time_minutes": 20,
                "style_preset": "observational_pencil",
            },
        )
        assert crafted.status_code == 200
        cdata = crafted.json()
        assert len(cdata["visual_sketch_prompt"]) >= 20
        assert "photorealism" in cdata["visual_negative_prompt"].lower()
        assert "spec sheet" in cdata["visual_negative_prompt"].lower()

        # Verify strict diffusion prompt firewall strips photo/table/gibberish triggers even on raw user input
        fw_gen = client.post(
            "/api/drawthings/generate",
            json={
                "prompt": "Hand-drawn NID M.Des examination answer sheet with realistic handwritten annotations achievable in 20 minutes showing a foldable bamboo spice rack",
                "style_preset": "product_sketch",
            },
        )
        assert fw_gen.status_code == 200
        fw_data = fw_gen.json()
        assert fw_data["prompt_used"].startswith("Industrial design pencil sketch of")
        assert "examination answer sheet" not in fw_data["prompt_used"].lower()
        assert "annotations" not in fw_data["prompt_used"].lower()
        assert "20 minutes" not in fw_data["prompt_used"].lower()
        assert "bamboo spice rack" in fw_data["prompt_used"].lower()
        assert "grayscale photo" in fw_data["negative_prompt_used"].lower()

        # Test img2img with an un-normalized 1024x1024 paper sketch upload (verifying no 422 error occurs)
        dummy_1024 = Image.new("RGB", (1024, 1024), color=(240, 240, 240))
        d_buf = io.BytesIO()
        dummy_1024.save(d_buf, format="JPEG")
        dummy_b64 = "data:image/jpeg;base64," + base64.b64encode(d_buf.getvalue()).decode("utf-8")

        img2img_res = client.post(
            "/api/drawthings/generate",
            json={
                "prompt": "clean ergonomic pencil sketch of water bottle",
                "style_preset": "product_sketch",
                "init_image_base64": dummy_b64,
                "denoising_strength": 0.55,
            },
        )
        assert img2img_res.status_code == 200
        i2i_data = img2img_res.json()
        assert i2i_data["mode"] == "img2img"
        # 1024x1024 was auto-scaled to 640x640 (preserving aspect ratio and multiples of 64 within M1 memory budget)
        assert i2i_data["width"] == 640
        assert i2i_data["height"] == 640

        # Verify comparative learning study was conducted on uploaded sketch
        assert i2i_data["learned_analysis"] is not None
        assert len(i2i_data["learned_analysis"]["what_changed"]) >= 15
        assert len(i2i_data["learned_analysis"]["why_changed"]) >= 15
        assert len(i2i_data["learned_analysis"]["actionable_guidelines"]) >= 10

        # Verify rule was persisted to SQLite visual_learning_memory
        lr_res = client.get("/api/drawthings/learned-rules?category=Product+sketch")
        assert lr_res.status_code == 200
        l_rules = lr_res.json()
        assert len(l_rules) >= 1
        assert l_rules[0]["category"] == "Product sketch"

        # Verify a subsequent prompt craft for Product sketch automatically applies this learned rule!
        next_craft = client.post(
            "/api/drawthings/craft-prompt",
            json={
                "title": "Ergonomic Handheld Juicer",
                "scenario": "A manual citrus juicer for street stalls with comfortable grip.",
                "category": "Product sketch",
                "time_minutes": 20,
                "style_preset": "product_sketch",
            },
        )
        assert next_craft.status_code == 200
        nc_data = next_craft.json()
        assert len(nc_data["applied_rules"]) >= 1
        assert "learned from" in nc_data["applied_rules"][0]
    finally:
        srv.shutdown()


def test_visual_library_endpoints(tmp_path: Path) -> None:
    """Verifies the Visual Library catalogue retrieval, progression tracking, and workout generation."""
    db = Database(tmp_path / "test.db")
    client = _make_authed_client(create_app(db_instance=db))
    cat_res = client.get("/api/visual-library/catalogue")
    assert cat_res.status_code == 200
    cat_data = cat_res.json()
    assert cat_data["total_categories"] == 13
    assert cat_data["global_stats"]["total_subjects"] >= 285
    assert len(cat_data["categories"]) == 13

    # Check a specific category and its curated sheets
    hf = next(c for c in cat_data["categories"] if c["id"] == "human_figures")
    assert len(hf["curated_sheets"]) >= 3
    assert hf["curated_sheets"][0]["local_path"].startswith("/visual_library/curated/")

    # Update progress for an item
    prog_res = client.post(
        "/api/visual-library/progress",
        json={
            "subject_name": "Standing: Front & Side Profiles",
            "category_id": "human_figures",
            "level_1_studied": True,
            "level_2_reproduced": True,
            "drill_time_seconds": 120,
            "notes": "Practiced 2-min gesture without reference",
        },
    )
    assert prog_res.status_code == 200
    prog_data = prog_res.json()
    assert prog_data["level_1_studied"] is True
    assert prog_data["level_2_reproduced"] is True
    assert prog_data["drill_time_seconds"] == 120

    # Verify updated stats in catalogue
    cat_res_after = client.get("/api/visual-library/catalogue")
    cat_after_data = cat_res_after.json()
    assert cat_after_data["global_stats"]["studied_recognition"] >= 1
    assert cat_after_data["global_stats"]["reproduced_memory"] >= 1

    # Verify daily workout generator returns 3 items
    workout_res = client.get("/api/visual-library/daily-workout")
    assert workout_res.status_code == 200
    workout_items = workout_res.json()
    assert len(workout_items) == 3
    for w in workout_items:
        assert "subject" in w
        assert "category_id" in w
        assert "curated_sheets" in w


def test_forecast_2027_patterns_anti_repetition_and_topper_prompts(tmp_path: Path) -> None:
    """Verifies 2027 Forecast generation, anti-duplication retry against 2026 Q1-Q5 & history, and AIR-2 answer prompts."""
    call_counter = {"n": 0}

    class MockForecastOpenAIHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def do_GET(self):
            if self.path.endswith("/models"):
                body = json.dumps({"data": [{"id": "mock-nid-model"}]}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            raw_req = self.rfile.read(length).decode("utf-8")
            req_json = json.loads(raw_req)
            user_msg = req_json["messages"][-1]["content"]
            call_counter["n"] += 1
            n = call_counter["n"]

            # On call 1, deliberately return a clone of 2026 Q1 to verify anti-repetition rejects it!
            if n == 1:
                payload = {
                    "title": "Grandmother Highway Travel & NHAI Utensils",
                    "scenario": "You are traveling with your 80 yrs old grandmother on a five to six hours highway journey with home utensils.",
                    "subquestions": [
                        {"label": "A", "instruction": "List daily items and draw a steel tiffin.", "marks": 10, "deliverables": ["Item list", "Sketch"]},
                        {"label": "B", "instruction": "List five NHAI senior amenities and draw supporting handles in washrooms.", "marks": 10, "deliverables": ["5 amenities", "Washroom sketch"]},
                    ],
                    "constraints": ["Draw clearly."],
                    "sketching_requirements": ["Include human context."],
                    "why_asked_in_2027": "Tests care journey.",
                    "part_a_answer_concept": "Steel home utensils.",
                    "part_b_answer_concept": "Washroom grab handles.",
                    "accent_color": "crimson magenta",
                    "custom_title_hint": "HOME UTENSILS",
                    "micro_details": ["Tiffin carrier", "Steel tumbler", "Highway ramp"],
                    "visual_sketch_prompt": "grandmother holding steel tiffin carrier inside bus",
                }
            else:
                # Return distinct fresh non-overlapping 2027 questions by requested pattern
                pid = "P1_MICRO_TO_MACRO"
                for candidate in (
                    "P1_MICRO_TO_MACRO",
                    "P2_CIVIC_CRISIS_INITIATIVES",
                    "P3_OPEN_CULTURAL_MYSTERY",
                    "P4_OBJECT_EXTENSION_STORY",
                    "P5_BEHAVIOURAL_SEMIOTICS",
                    "P6_VISUAL_HOW_TO_GUIDE",
                    "P7_SINGLE_PROP_LATERAL_CRAFT",
                    "P8_THREE_ELEMENT_STORY",
                    "P9_FUTURE_VS_TIMELESS",
                    "P10_OBSERVATIONAL_EMOTION_POV",
                ):
                    if f"Pattern {candidate}" in user_msg:
                        pid = candidate
                        break

                samples = {
                    "P1_MICRO_TO_MACRO": {
                        "title": f"Overnight Sleeper Journey With Deaf Cousin #{n}",
                        "scenario": "You are accompanying your twelve-year-old deaf cousin on a fourteen-hour overnight sleeper train across central India.",
                        "subquestions": [
                            {"label": "A", "instruction": "List everyday personal items you carry for their comfort and confidence, and draw one object.", "marks": 10, "deliverables": ["Comfort items list", "Hero sketch"]},
                            {"label": "B", "instruction": "According to Indian Railways accessibility norms, list five station and coach amenities for deaf passengers and illustrate one.", "marks": 10, "deliverables": ["5 railway amenities", "Multi-scale sketch"]},
                        ],
                        "part_a_answer_concept": "A small illuminated vibrating pocket alarm card and magnetic visual route notepad kept beside the pillow.",
                        "part_b_answer_concept": "Visual LED platform coach-indicator boards paired with tactile announcement display strips inside sleeper coaches.",
                        "accent_color": "cobalt blue",
                        "custom_title_hint": "QUIET SIGNAL",
                        "micro_details": ["Upper berth reading glow", "Wrist vibration tap", "Station coach indicator", "Ticket check visual cue"],
                    },
                    "P2_CIVIC_CRISIS_INITIATIVES": {
                        "title": f"Monsoon Underpass Waterlogging Rescue #{n}",
                        "scenario": "During a sudden evening cloudburst, rainwater rapidly rises inside a neighbourhood railway underpass where an elderly scooterist and two schoolchildren are stranded.",
                        "subquestions": [
                            {"label": "A", "instruction": "Illustrate four immediate initiatives you took on the spot to handle this situation safely.", "marks": 12, "deliverables": ["4-panel initiative sequence"]},
                            {"label": "B", "instruction": "Title and concisely describe each initiative and why it helped.", "marks": 8, "deliverables": ["4 initiative descriptions"]},
                        ],
                        "part_a_answer_concept": "1. SPOT HAZARD CHECK, 2. HUMAN CHAIN RESCUE, 3. TRAFFIC ALERT BARRIER, 4. DRY SHELTER & WARMTH.",
                        "part_b_answer_concept": "Prevents electrocution/drain traps, moves vulnerable commuters to raised sidewalk, warns oncoming vehicles, and warms drenched children.",
                        "accent_color": "coral red",
                        "custom_title_hint": "UNDERPASS CARE",
                        "micro_details": ["Check submerged drain eddies", "Extend bamboo pole chain", "Flash phone hazard to oncoming autos", "Wrap schoolbags and dry shawl"],
                    },
                    "P3_OPEN_CULTURAL_MYSTERY": {
                        "title": f"Raghav on the Pre-Monsoon Rooftop #{n}",
                        "scenario": "Raghav is doing something careful and rhythmic on a breezy apartment terrace just before the first June rains arrive. This activity happens only once a year in neighbourhoods.",
                        "subquestions": [
                            {"label": "A", "instruction": "Illustrate the full rooftop scene and explain what Raghav is doing.", "marks": 10, "deliverables": ["Monochrome observational scene"]},
                            {"label": "B", "instruction": "Why is it important to carry out this activity?", "marks": 5, "deliverables": ["Functional rationale"]},
                            {"label": "C", "instruction": "What makes this seasonal ritual culturally and sensorially special?", "marks": 5, "deliverables": ["Cultural reflection"]},
                        ],
                        "part_a_answer_concept": "Cleaning rooftop rainwater parapet spouts and sealing hairline parapet cracks with traditional lime-jaggery paste while neighbours pull dried spices indoors.",
                        "part_b_answer_concept": "Prevents monsoon dampness in aging concrete roofs while bringing neighbours onto shared terraces in seasonal anticipation.",
                        "accent_color": "monochrome graphite only",
                        "custom_title_hint": "ROOFTOP PREP",
                        "micro_details": ["Child holding clay pots", "Stray crow perched on water tank", "Lime trowel & terracotta bowl", "Dark monsoon clouds on horizon"],
                    },
                    "P4_OBJECT_EXTENSION_STORY": {
                        "title": f"Everyday Tool We Refuse To Discard #{n}",
                        "scenario": "Long after newer versions hit store shelves, certain simple everyday tools stay with us for years because our hands know their exact weight, click, and quiet reliability.",
                        "subquestions": [
                            {"label": "A", "instruction": "Choose one such personal object from your routine, draw it in accurate size and proportion, highlight its mechanism, and write why you chose it.", "marks": 10, "deliverables": ["True-scale product sheet"]},
                            {"label": "B", "instruction": "Visually illustrate how this object reflects your personal rhythm, habits, and connection to your craft.", "marks": 10, "deliverables": ["Visual-metaphor collage"]},
                        ],
                        "part_a_answer_concept": "A 5.5-inch folding brass tailor's seam ripper and thread clipper kept from a grandfather's sewing drawer.",
                        "part_b_answer_concept": "Just as a seam ripper patiently undoes tangled stitches without tearing good fabric, undoing mistakes gently allows better work.",
                        "accent_color": "mint teal",
                        "custom_title_hint": "BRASS CLIPPER",
                        "micro_details": ["5.5 inch span arrows", "Thumb-pinch grip", "Spring pivot zoom", "Orthographic closed blade"],
                    },
                    "P5_BEHAVIOURAL_SEMIOTICS": {
                        "title": f"Hospital Waiting Corridor Shared Calm #{n}",
                        "scenario": "Outside a busy public hospital outpatient ward, loud speakerphone calls, anxious doorway crowding, and carelessly dropped cups make waiting exhausting for recovering patients.",
                        "subquestions": [
                            {"label": "A", "instruction": "Design five behavioural signages aimed at altering user behaviour inside this corridor.", "marks": 12, "deliverables": ["5 metaphorical signs"]},
                            {"label": "B", "instruction": "Give an evocative behavioural title to each signage and describe the attitude shift.", "marks": 8, "deliverables": ["5 titles & descriptions"]},
                        ],
                        "part_a_answer_concept": "HUSH (whispering feather over phone speaker), ROOM TO BREATHE (spaced footprints circling a resting lung/leaf), GENTLE STEP (tiptoeing crane), CLEAN HANDS CARE, SHARED PATIENCE (hourglass cradling heartbeat).",
                        "part_b_answer_concept": "Replaces sterile 'SILENCE' commands with calm empathetic symbols lowering sensory anxiety in medical halls.",
                        "accent_color": "traffic orange",
                        "custom_title_hint": "WARD EMPATHY",
                        "micro_details": ["Feather muting phone wave", "Crane stepping softly", "Open doorway clearance arc", "Cup inside recycling leaf", "Hourglass holding pulse"],
                    },
                    "P6_VISUAL_HOW_TO_GUIDE": {
                        "title": f"Five Step Visual Sapling Guide #{n}",
                        "scenario": "Show an eight-year-old child how to plant a sapling in an earthen pot in five clear drawings without written help.",
                        "subquestions": [
                            {"label": "A", "instruction": "Draw five clear sequential frames showing every step from pebbles to watering.", "marks": 15, "deliverables": ["5-step visual guide"]},
                            {"label": "B", "instruction": "Note what visual cues make the steps clear without text.", "marks": 5, "deliverables": ["Visual cue notes"]},
                        ],
                        "part_a_answer_concept": "Five frames showing drainage pebble, soil scoop, gentle root placement, soft press, and mug watering.",
                        "part_b_answer_concept": "Uses hand scale and simple arrows so a child can follow directly.",
                        "accent_color": "sage green",
                        "custom_title_hint": "PLANT STEP GUIDE",
                        "micro_details": ["Hand placing pebble", "Scoop soil", "Center sapling", "Press gently", "Pour cup water"],
                    },
                    "P7_SINGLE_PROP_LATERAL_CRAFT": {
                        "title": f"Cotton Dupatta Teaching Values #{n}",
                        "scenario": "You are teaching a Grade 2 class. Using only an ordinary cotton dupatta as a prop, illustrate activities teaching teamwork and patience.",
                        "subquestions": [
                            {"label": "A", "instruction": "Draw two classroom activities using only the dupatta for teamwork and patience.", "marks": 12, "deliverables": ["2 activity sketches"]},
                            {"label": "B", "instruction": "Briefly explain how each activity teaches the value.", "marks": 8, "deliverables": ["Short rationale"]},
                        ],
                        "part_a_answer_concept": "Parachute ripple carry game for teamwork and slow knot-untangling relay for patience.",
                        "part_b_answer_concept": "Turns a single everyday cloth into group coordination and calm focus.",
                        "accent_color": "ochre yellow",
                        "custom_title_hint": "ONE CLOTH PLAY",
                        "micro_details": ["Kids holding cloth edges", "Balancing ball together", "Untangling soft knot", "Taking slow turns"],
                    },
                    "P8_THREE_ELEMENT_STORY": {
                        "title": f"Whistle Candy Pigeon Story #{n}",
                        "scenario": "Write a four-part story with a twist combining a brass whistle, a melting ice candy, and a pigeon nesting on a fan.",
                        "subquestions": [
                            {"label": "A", "instruction": "Write the four-part story connecting all three elements.", "marks": 8, "deliverables": ["4-part story"]},
                            {"label": "B", "instruction": "Draw the most memorable moment in ink without dialogue.", "marks": 12, "deliverables": ["Key moment drawing"]},
                        ],
                        "part_a_answer_concept": "A sleepy guard blows the whistle, wakes a nested pigeon, and saves his grandson's snack.",
                        "part_b_answer_concept": "Warm quiet humour without speech bubbles.",
                        "accent_color": "monochrome graphite",
                        "custom_title_hint": "QUIET NEST",
                        "micro_details": ["Ceiling fan blades", "Tiny twigs nest", "Old brass whistle", "Melting stick"],
                    },
                    "P9_FUTURE_VS_TIMELESS": {
                        "title": f"Indian Railway Platform 2047 Contrast #{n}",
                        "scenario": "Imagine a neighbourhood Indian railway platform in the year 2047.",
                        "subquestions": [
                            {"label": "A", "instruction": "Draw and describe how everyday travel and energy have changed.", "marks": 10, "deliverables": ["Future scene sketch"]},
                            {"label": "B", "instruction": "List five things from today that will still stay the same and explain why.", "marks": 10, "deliverables": ["5 timeless habits"]},
                        ],
                        "part_a_answer_concept": "Solar-canopy quiet electric coaches with live floor coach markers.",
                        "part_b_answer_concept": "Sharing home snacks, waving goodbye at windows, hot chai stalls, waiting families, and porters helping elders stay timeless.",
                        "accent_color": "sky blue",
                        "custom_title_hint": "PLATFORM 2047",
                        "micro_details": ["Solar platform canopy", "Family waving at window", "Hot tea stall", "Quiet train nose"],
                    },
                    "P10_OBSERVATIONAL_EMOTION_POV": {
                        "title": f"Hostel Room Admit Card Panic #{n}",
                        "scenario": "Five minutes before leaving for an exam, one student frantically hunts for an admit card while two roommates react.",
                        "subquestions": [
                            {"label": "A", "instruction": "Draw the cramped room scene showing expressions and body language clearly.", "marks": 14, "deliverables": ["Observational scene"]},
                            {"label": "B", "instruction": "Label the three distinct emotional reactions shown.", "marks": 6, "deliverables": ["3 expression notes"]},
                        ],
                        "part_a_answer_concept": "Central student emptying backpack upside down while one roommate laughs holding the card and another checks under a pillow.",
                        "part_b_answer_concept": "Captures panic, amusement, and helpful urgency in tight hostel quarters.",
                        "accent_color": "monochrome graphite",
                        "custom_title_hint": "FIVE MINUTES LEFT",
                        "micro_details": ["Upside down backpack", "Bunk bed clutter", "Amused roommate face", "Paper pinned on shirt"],
                    },
                }[pid]

                payload = {
                    **samples,
                    "constraints": ["Keep proportions realistic and captions concise."],
                    "sketching_requirements": ["Use crisp line weight hierarchy."],
                    "why_asked_in_2027": f"Directly tests NID {pid} human-centred observation without CEED checklist rigidity.",
                    "visual_sketch_prompt": f"hand-drawn NID sketchbook composition for {samples['title']}",
                }

            reply = json.dumps({
                "choices": [{"message": {"content": json.dumps(payload)}}]
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(reply)

    srv, port = _start_local_mock_server(MockForecastOpenAIHandler)
    try:
        db = Database(tmp_path / "forecast.db")
        app = create_app(db_instance=db)
        client = _make_authed_client(app)

        st = client.get("/api/settings").json()
        st["provider"] = "lmstudio"
        st["lmstudio_base_url"] = f"http://127.0.0.1:{port}/v1"
        st["model"] = "mock-nid-model"
        assert client.put("/api/settings", json=st).status_code == 200

        # 1. Verify patterns endpoint returns all 5 2026 benchmarks and 10 diverse NID styles
        pat_res = client.get("/api/forecast-2027/patterns")
        assert pat_res.status_code == 200
        pat_data = pat_res.json()
        assert len(pat_data["benchmark_2026"]) == 5
        assert len(pat_data["patterns"]) == 10

        # 2. Generate 1 question with P1 — mock returns 2026 Q1 clone on attempt 1, must auto-reject & retry!
        gen1 = client.post(
            "/api/forecast-2027/generate",
            json={"pattern_id": "P1_MICRO_TO_MACRO", "count": 1, "difficulty": "Medium", "time_minutes": 30},
        )
        assert gen1.status_code == 200
        g1_data = gen1.json()
        assert g1_data["rejected_duplicates_count"] >= 1
        assert len(g1_data["questions"]) == 1
        q1 = g1_data["questions"][0]
        assert "Grandmother" not in q1["title"]
        assert q1["forecast_meta"]["pattern_id"] == "P1_MICRO_TO_MACRO"
        assert len(q1["forecast_meta"]["answer_prompts"]) == 2  # Part A + Part B topper prompts!
        assert "HOME UTENSILS" in q1["forecast_meta"]["answer_prompts"][0]["sheet_archetype"] or "2026 Q1A Grammar" in q1["forecast_meta"]["answer_prompts"][0]["sheet_archetype"]

        # 3. Generate a full 5-question 2027 mock paper covering 5 distinct styles across diversity buckets
        gen5 = client.post(
            "/api/forecast-2027/generate",
            json={"pattern_id": None, "count": 5, "difficulty": "Mixed", "time_minutes": 30},
        )
        assert gen5.status_code == 200
        g5_data = gen5.json()
        assert len(g5_data["questions"]) == 5
        returned_patterns = {q["forecast_meta"]["pattern_id"] for q in g5_data["questions"]}
        assert len(returned_patterns) == 5
        assert all(len(q["forecast_meta"]["answer_prompts"]) >= 1 for q in g5_data["questions"])

        # 4. Verify persistence in SQLite deck endpoint & delete
        deck_res = client.get("/api/forecast-2027/questions")
        assert deck_res.status_code == 200
        assert len(deck_res.json()) == 6

        del_res = client.delete(f"/api/forecast-2027/questions/{q1['id']}")
        assert del_res.status_code == 200
        assert len(client.get("/api/forecast-2027/questions").json()) == 5
    finally:
        srv.shutdown()


def test_forecast_2027_multi_option_part_a_b_prompts(tmp_path: Path) -> None:
    """Verifies tailor-made multi-option Part A / Part B answer_options with written_points."""

    class MultiOptionHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def do_GET(self):
            body = json.dumps({"data": [{"id": "mock-nid-multi"}]}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            _ = self.rfile.read(length)
            payload = {
                "title": "Cyclone Shelter Support With Expectant Sister",
                "scenario": "You are staying with your expectant sister inside a local community shelter during a two-day cyclone alert.",
                "subquestions": [
                    {"label": "A", "instruction": "List daily items you will carry for her comfort and draw any one item.", "marks": 10, "deliverables": ["List of daily items", "Sketch of one item"]},
                    {"label": "B", "instruction": "List five shelter facilities for expectant mothers and families and draw one.", "marks": 10, "deliverables": ["List of five facilities", "Sketch of one facility"]},
                ],
                "constraints": ["Keep drawings simple and in plain English."],
                "sketching_requirements": ["Show user comfort clearly."],
                "why_asked_in_2027": "Tests empathetic care and real disaster shelter awareness.",
                "answer_options": [
                    {
                        "part_label": "Part A",
                        "option_label": "Option 1",
                        "option_title": "Foldable Cotton Backrest Cushion",
                        "sheet_archetype": "Part A Comfort Item Sheet",
                        "layout_grammar": "Main 3/4 view with young pregnant woman resting comfortably on cot.",
                        "accent_palette": "Graphite pencil & ink + 1 soft sage green marker accent",
                        "answer_direction": "Soft foldable cotton cushion supporting lower back in crowded shelter.",
                        "written_points": ["Foldable cotton cushion", "Wide steel water bottle", "Light cotton shawl", "Small dry snack box"],
                        "copyable_prompt": "Off-white sketchbook sheet showing a young pregnant woman resting against a foldable cotton cushion, graphite pencil and ink, sage green marker highlight, hand-drawn sketchbook illustration, no photorealism, no 3D render.",
                    },
                    {
                        "part_label": "Part A",
                        "option_label": "Option 2",
                        "option_title": "Insulated Steel Flask & Cloth Wrap",
                        "sheet_archetype": "Part A Everyday Utility Sheet",
                        "layout_grammar": "Clean object view with easy-grip handle and pouring vignette.",
                        "accent_palette": "Graphite pencil & ink + 1 warm ochre marker accent",
                        "answer_direction": "Keeps boiled drinking water warm and safe during storm.",
                        "written_points": ["Insulated steel flask", "Cotton bedsheet", "Hand fan", "Torch light"],
                        "copyable_prompt": "Off-white sketchbook sheet of a stainless steel flask with cloth wrap and young expectant mother holding cup, hand-drawn sketchbook illustration, no photorealism, no 3D render.",
                    },
                    {
                        "part_label": "Part B",
                        "option_label": "Option 1",
                        "option_title": "Private Curtained Maternity Corner",
                        "sheet_archetype": "Part B Shelter Facility Sheet",
                        "layout_grammar": "Simple room layout showing curtained cot, low step stool, and nurse sign.",
                        "accent_palette": "Graphite pencil & ink + 1 soft teal marker accent",
                        "answer_direction": "Provides privacy, rest, and easy washroom access inside crowded hall.",
                        "written_points": ["Curtained rest corner", "Clean private toilet", "Clean drinking water tap", "First-aid desk", "Low non-slip ramp"],
                        "copyable_prompt": "Off-white sketchbook sheet of a clean curtained rest corner inside a community shelter with a young pregnant woman seated comfortably, hand-drawn sketchbook illustration, no photorealism, no 3D render.",
                    },
                    {
                        "part_label": "Part B",
                        "option_label": "Option 2",
                        "option_title": "Non-Slip Ramp & Washroom Grab Bar",
                        "sheet_archetype": "Part B Accessible Path Sheet",
                        "layout_grammar": "Clear path from cot area up gentle ramp to clean shelter washroom.",
                        "accent_palette": "Graphite pencil & ink + 1 soft yellow marker accent",
                        "answer_direction": "Prevents slips on wet floors during heavy rain.",
                        "written_points": ["Non-slip ramp", "Wall grab bars", "Emergency solar lamp", "Clean medical corner", "Warm food counter"],
                        "copyable_prompt": "Off-white sketchbook sheet showing a young pregnant woman walking safely along a dry sheltered ramp with handrail toward a shelter washroom, hand-drawn sketchbook illustration, no photorealism, no 3D render.",
                    },
                ],
                "visual_sketch_prompt": "young expectant mother resting comfortably with cotton backrest cushion in shelter",
            }
            reply = json.dumps({"choices": [{"message": {"content": json.dumps(payload)}}]}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(reply)

    srv, port = _start_local_mock_server(MultiOptionHandler)
    try:
        db = Database(tmp_path / "multi_opt.db")
        client = _make_authed_client(create_app(db_instance=db))
        st = client.get("/api/settings").json()
        st["provider"] = "lmstudio"
        st["lmstudio_base_url"] = f"http://127.0.0.1:{port}/v1"
        st["model"] = "mock-nid-multi"
        assert client.put("/api/settings", json=st).status_code == 200

        res = client.post(
            "/api/forecast-2027/generate",
            json={"pattern_id": "P1_MICRO_TO_MACRO", "count": 1, "difficulty": "Medium", "time_minutes": 30},
        )
        assert res.status_code == 200
        q = res.json()["questions"][0]
        prompts = q["forecast_meta"]["answer_prompts"]
        assert len(prompts) == 4
        assert [p["part_label"] for p in prompts] == ["Part A", "Part A", "Part B", "Part B"]
        assert prompts[0]["option_label"] == "Option 1"
        assert prompts[1]["option_label"] == "Option 2"
        assert len(prompts[0]["written_points"]) == 4
        assert len(prompts[2]["written_points"]) == 5
        assert "pregnant" in prompts[0]["copyable_prompt"].lower()
        assert "elderly" not in prompts[0]["copyable_prompt"].lower()
    finally:
        srv.shutdown()


def test_security_unauthenticated_rejection_and_headers(tmp_path: Path):
    db = Database(tmp_path / "sec_unauth.db")
    raw = TestClient(create_app(db_instance=db))

    # Health & taxonomy remain safe public endpoints without path leaks
    health = raw.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert "db_path" not in health.json()
    assert health.headers.get("X-Content-Type-Options") == "nosniff"
    assert health.headers.get("X-Frame-Options") == "DENY"

    assert raw.get("/api/taxonomy").status_code == 200

    # All private/settings/LLM/data routes require a valid Bearer token
    for method, path in [
        ("GET", "/api/settings"),
        ("PUT", "/api/settings"),
        ("GET", "/api/llm/status"),
        ("POST", "/api/llm/test"),
        ("POST", "/api/questions/generate"),
        ("POST", "/api/forecast-2027/generate"),
        ("POST", "/api/part-a/generate"),
        ("GET", "/api/attempts"),
        ("GET", "/api/study-plan/today"),
        ("GET", "/api/historical/export?format=csv"),
        ("GET", "/api/exams"),
    ]:
        req_kwargs = {"json": {}} if method in ("POST", "PUT") else {}
        resp = getattr(raw, method.lower())(path, **req_kwargs)
        assert resp.status_code == 401, f"{method} {path} unexpectedly returned {resp.status_code}"

    # Forged / invalid Bearer token rejected everywhere
    bad_hdr = {"Authorization": "Bearer forged.token.value"}
    assert raw.get("/api/auth/me", headers=bad_hdr).status_code == 401
    assert raw.get("/api/settings", headers=bad_hdr).status_code == 401


def test_security_profile_isolation_and_spoof_header_ignored(tmp_path: Path):
    db = Database(tmp_path / "sec_iso.db")
    app = create_app(db_instance=db)
    user_a = _make_authed_client(app, username="alice_studio")
    user_b = _make_authed_client(app, username="bob_studio")

    # Alice creates a practice attempt
    a_res = user_a.post(
        "/api/attempts",
        json={
            "question_title": "Alice Secret Sketch Prompt",
            "category": "Product sketch",
            "programme_tags": ["Product Design"],
            "time_allocated_minutes": 30,
            "time_spent_seconds": 600,
            "status": "completed",
        },
    )
    assert a_res.status_code == 200
    attempt_id = a_res.json()["id"]

    # Bob tries to spoof X-Profile-Code and query param to read or delete Alice's attempt
    spoof_headers = {"X-Profile-Code": user_a.user["profile_code"]}
    b_list = user_b.get(f"/api/attempts?profile_code={user_a.user['profile_code']}", headers=spoof_headers)
    assert b_list.status_code == 200
    assert b_list.json() == []

    b_del = user_b.delete(f"/api/attempts/{attempt_id}", headers=spoof_headers)
    assert b_del.status_code == 404

    # Alice's attempt is untouched
    assert len(user_a.get("/api/attempts").json()) == 1


def test_security_key_masking_remote_settings_lock_and_ssrf_guards(tmp_path: Path, monkeypatch):
    db = Database(tmp_path / "sec_keys.db")
    app = create_app(db_instance=db)
    client = _make_authed_client(app, username="owner_user")

    # Save a real-looking Gemini API key locally
    cfg = client.get("/api/settings").json()
    cfg["gemini_api_key"] = "AIzaSyFakeTestSecretKeyValue123456"
    cfg["groq_api_key"] = "gsk_FakeGroqSecretValue1234567890"
    saved = client.put("/api/settings", json=cfg)
    assert saved.status_code == 200
    saved_json = saved.json()
    assert saved_json["has_gemini_key"] is True
    assert saved_json["has_groq_key"] is True
    assert saved_json["gemini_api_key"] == ""
    assert saved_json["groq_api_key"] == ""
    assert "AIzaSy" not in json.dumps(saved_json)
    assert saved.headers.get("Cache-Control") == "no-store"

    # SSRF: /api/llm/test blocks overriding Gemini/Groq base_url so stored keys are never sent to attacker servers
    ssrf_gemini = client.post(
        "/api/llm/test",
        json={"provider": "gemini", "base_url": "https://attacker.example.com/steal", "api_key": ""},
    )
    assert ssrf_gemini.status_code == 400

    ssrf_groq = client.post(
        "/api/llm/test",
        json={"provider": "groq", "base_url": "http://169.254.169.254/latest/meta-data", "api_key": ""},
    )
    assert ssrf_groq.status_code == 400

    # SSRF validator blocks metadata, private IPs, and localhost for non-local providers
    for bad_url in [
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1:8080/v1",
        "http://127.0.0.1:8000/secret",
        "https://user:pass@generativelanguage.googleapis.com/v1beta",
    ]:
        with pytest.raises(_LLMError):
            validate_endpoint(bad_url, allow_local=False)

    # Simulate non-local host environment: remote PUT /api/settings cannot overwrite host Gemini key
    monkeypatch.delenv("DAT_ALLOW_SETTINGS_WRITE", raising=False)
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("DAT_TRUST_PROXY", "true")
    remote_cfg = client.get("/api/settings").json()
    remote_cfg["gemini_api_key"] = "AIzaSyAttackerReplacementKey999999"
    remote_cfg["provider"] = "custom_openai"
    remote_cfg["custom_base_url"] = "https://evil.example.com/v1"
    client.put(
        "/api/settings",
        json=remote_cfg,
        headers={"X-Forwarded-For": "203.0.113.55"},
    )
    # Host DB still retains original key & provider
    real_db_settings = db.get_settings()
    assert real_db_settings.gemini_api_key == "AIzaSyFakeTestSecretKeyValue123456"
    assert real_db_settings.provider != "custom_openai"


def test_security_legacy_takeover_blocked_and_sanitization_and_rate_limit(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DAT_AUTH_RATE_LIMIT", "3")
    monkeypatch.delenv("DAT_ALLOW_LEGACY_IMPORT", raising=False)
    db = Database(tmp_path / "sec_misc.db")
    raw = TestClient(create_app(db_instance=db))

    # 1. Legacy study code takeover rejected by default
    reg_hijack = raw.post(
        "/api/auth/register",
        json={"username": "attacker", "password": "password123", "legacy_code": "HINAN-27"},
    )
    assert reg_hijack.status_code == 400

    # 2. Auth rate limiting triggers 429 after 3 attempts
    for idx in range(2):
        r = raw.post("/api/auth/login", json={"username": "nobody", "password": "wrongpassword"})
        assert r.status_code == 401
    r_limited = raw.post("/api/auth/login", json={"username": "nobody", "password": "wrongpassword"})
    assert r_limited.status_code == 429

    # 3. CSV formula injection neutralized on export
    csv_out = export_historical_to_csv(
        [
            HistoricalQuestionRecord(
                id="q1",
                title="=CMD('calc')",
                prompt_text="+2+3*cmd|' /C calc'!A0",
                year=2025,
                category="Drawing",
                source="@SUM(1,2)",
                notes="-1+1",
                created_at="2026-01-01T00:00:00Z",
                updated_at="2026-01-01T00:00:00Z",
            )
        ]
    )
    assert "'=CMD('calc')" in csv_out
    assert "'+2+3*cmd" in csv_out
    assert "'@SUM(1,2)" in csv_out
    assert "'-1+1" in csv_out

    # 4. SVG XSS sanitizer strips script tags and event handlers
    dirty = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle cx="10" cy="10" r="5" onclick="evil()"/></svg>'
    cleaned = _sanitize_svg(dirty)
    assert "<script" not in cleaned.lower()
    assert "onload" not in cleaned.lower()
    assert "onclick" not in cleaned.lower()
    assert "<circle" in cleaned


def test_calibration_pool_excludes_2027_and_tasks_are_10_minutes(tmp_path: Path):
    from app.part_a_store import PART_A_CATEGORIES, filter_part_a_questions
    from app.study_planner import compute_section_readiness, generate_daily_tasks
    from app.schemas import StudyPlanProfile

    # 1. Verify authentic_only=True excludes all 2027/AI questions and has >=10 per category
    for cat in PART_A_CATEGORIES:
        qs = filter_part_a_questions(category=cat, authentic_only=True)
        assert len(qs) >= 10, f"Expected >= 10 authentic non-2027 Qs in {cat}, got {len(qs)}"
        for q in qs:
            assert not q.get("is_ai_generated")
            assert (q.get("year") or 0) < 2027
            assert not str(q.get("id") or "").startswith(("pred-", "parta-ai-"))

    # 2. Verify StudyPlanner calibration tasks are strictly 10 questions under 10 minutes
    profile = StudyPlanProfile(profile_code="CALTEST", daily_hours=3.0, target_exams="both")
    readiness = compute_section_readiness({}, [], [], [], target_exams="both")
    tasks = generate_daily_tasks(profile, readiness, "2026-12-31")
    cal_tasks = [t for t in tasks if t.action_type == "part_a_drill" and t.is_diagnostic]
    assert len(cal_tasks) >= 1
    for t in cal_tasks:
        assert t.target_minutes == 10
        assert t.target_questions == 10


def test_postgres_sql_translator_and_auth_roundtrip(tmp_path: Path, monkeypatch):
    from app.database import _normalize_pg_url, _split_sql_statements, _translate_sql_for_pg

    assert _normalize_pg_url("postgres://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"
    assert _translate_sql_for_pg("SELECT * FROM users WHERE username = ? AND note != '?'") == (
        "SELECT * FROM users WHERE username = %s AND note != '?'"
    )
    stmts = _split_sql_statements("CREATE TABLE a (x TEXT DEFAULT 'a;b'); CREATE INDEX b ON a(x);")
    assert len(stmts) == 2
    assert "'a;b'" in stmts[0]

    # Explicit db_path stays isolated SQLite even when DATABASE_URL is set in env
    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/datlab")
    local_db = Database(tmp_path / "explicit.db")
    assert local_db.is_postgres is False
    user = local_db.create_user_account("cloud.test", "StrongPass1!", "Cloud Test")
    authed = local_db.authenticate_user("cloud.test", "StrongPass1!")
    assert authed is not None and authed["id"] == user["id"]


def test_all_comprehension_and_passage_questions_have_passages():
    from app.part_a_store import filter_part_a_questions

    all_qs = filter_part_a_questions(include_visual=True, authentic_only=True)
    # No non-image question may carry broken option-leaking "[Passage] a) seems to be happy..."
    # or short (<300 chars) passage/comprehension prompt missing its actual passage text.
    missing_passages = []
    for q in all_qs:
        qt = (q.get("question_text") or "").strip()
        img = (q.get("image_url") or "").strip()
        sub = (q.get("subtopic") or "").lower()
        qtl = qt.lower()

        assert "[Passage] a) seems to be happy" not in qt, f"Corrupted passage stub in {q['id']}"
        if img:
            continue
        is_explicit_rc = "comprehension" in sub or "reading comprehension passage" in qtl or "in the above passage" in qtl or "the passage implies" in qtl
        if is_explicit_rc and len(qt) < 250:
            missing_passages.append((q["id"], qt))

    assert not missing_passages, f"Missing passage texts found: {missing_passages}"


def test_no_hindi_no_missing_visuals_and_new_insights_and_present_gk_endpoints(tmp_path: Path):
    import re
    from app.part_a_store import filter_part_a_questions

    db = Database(tmp_path / "insights_gk.db")
    client = _make_authed_client(create_app(db_instance=db))

    all_qs = filter_part_a_questions(include_visual=True, authentic_only=False)
    visual_cues = re.compile(
        r"\b(shown below|shown above|shown on the left|shown in the figure|in the figure|given figure|given image|given diagram|following figure|attached image|animated gif|picture below|diagram below|image below)\b",
        re.I,
    )
    for q in all_qs:
        blob = f"{q.get('question_text') or ''} {q.get('explanation') or ''}"
        assert not re.search(r"[\u0900-\u097F]", blob), f"Devanagari Hindi left in {q['id']}"
        if not (q.get("image_url") or "").strip() and not (q.get("diagram_svg") or "").strip():
            assert not visual_cues.search(q.get("question_text") or ""), f"Missing image on visual ref {q['id']}"

    # 1. Present-Context GK endpoint returns historical GK DNA + 30 verified 2026-27 Qs
    gk_resp = client.get("/api/part-a/present-gk")
    assert gk_resp.status_code == 200
    gk_data = gk_resp.json()
    assert gk_data["total_past_gk"] >= 150
    assert gk_data["total_present_gk"] >= 30
    assert len(gk_data["past_gk_dna"]) >= 4
    assert len(gk_data["clusters"]) >= 4

    # 2. Readiness & Insights endpoint returns strong/weak/needs-work/unassessed + daily roadmap
    ins_resp = client.get("/api/insights/readiness?date=2026-12-31")
    assert ins_resp.status_code == 200
    ins_data = ins_resp.json()
    assert len(ins_data["part_a_chart"]) == 10
    assert len(ins_data["part_b_chart"]) == 8
    assert len(ins_data["daily_roadmap"]) >= 5
    assert ins_data["daily_roadmap"][0]["date_iso"] == "2026-12-31"
    assert len(ins_data["executive_insights"]) >= 1

    # 3. Verified full English NIFT 2024 B.Des (100 Qs) & M.Des (120 Qs) across all 4 sections
    from app.part_a_store import load_nift_full_papers
    by_id = {p["id"]: p for p in load_nift_full_papers()}
    assert len(by_id["cbt-nift-2024-bdes-gat"]["questions"]) == 100
    assert len(by_id["cbt-nift-2024-mdes-gat"]["questions"]) == 120
    for pid in ("cbt-nift-2024-bdes-gat", "cbt-nift-2024-mdes-gat"):
        secs = {q["section"] for q in by_id[pid]["questions"]}
        assert secs == {
            "Communication & English",
            "Quantitative Ability",
            "Analytical Ability",
            "GK & Textile Affairs",
        }


def test_today_plan_dynamically_adapts_to_insights_and_preserves_custom_edits(tmp_path: Path):
    db = Database(tmp_path / "dynamic_today.db")
    client = _make_authed_client(create_app(db_instance=db))

    # 1. Initial load creates Today plan + score strategy
    t1 = client.get("/api/study-plan/today?date=2026-12-31").json()
    assert t1["strategy_phase"]
    assert t1["gat_focus"]
    assert t1["cat_focus"]
    assert t1["auto_synced_from_insights"] is False
    assert any(t["action_type"] == "current_gk" for t in t1["tasks"])

    # Customize one task's minutes (should promote it to manual & preserve it) and delete one if >=2 tasks
    first_id = t1["tasks"][0]["id"]
    patched = client.patch(
        f"/api/study-plan/tasks/{first_id}",
        json={"target_minutes": 42},
    ).json()
    assert patched["source"] == "manual"
    assert patched["target_minutes"] == 42

    # 2. Record a weak Part A streak (0/4 on Quantitative & Mathematical Ability) + CBT attempt with marks_lost
    prog_items = [
        {
            "question_id": f"q-quant-{i}",
            "category": "Quantitative & Mathematical Ability",
            "status": "wrong",
            "last_answer": "A",
        }
        for i in range(4)
    ]
    assert client.post("/api/part-a/progress", json={"items": prog_items}).status_code == 200
    assert client.post(
        "/api/attempts",
        json={
            "question_title": "CAT Product Sketch Drill",
            "category": "Product sketch",
            "programme_tags": ["Product Design"],
            "time_allocated_minutes": 30,
            "time_spent_seconds": 1200,
            "self_difficulty": "Hard",
            "status": "completed",
        },
    ).status_code == 200

    # 3. Fetching Today plan automatically detects insight change & rebalances untouched pending auto tasks
    t2 = client.get("/api/study-plan/today?date=2026-12-31").json()
    assert t2["auto_synced_from_insights"] is True
    # User-edited task (42 min) is preserved untouched
    kept_custom = [t for t in t2["tasks"] if t["id"] == first_id]
    assert len(kept_custom) == 1
    assert kept_custom[0]["target_minutes"] == 42
    # Weak Quant topic is now explicitly targeted in the refreshed plan & strategy
    assert "Quantitative" in t2["gat_focus"]
    assert any(t["category"] == "Quantitative & Mathematical Ability" for t in t2["tasks"])

    # 4. Deleting a pending auto task without further insight changes stays deleted on next fetch
    auto_tasks = [t for t in t2["tasks"] if t["source"] == "auto"]
    if auto_tasks:
        del_id = auto_tasks[-1]["id"]
        assert client.delete(f"/api/study-plan/tasks/{del_id}").status_code == 200
        t3 = client.get("/api/study-plan/today?date=2026-12-31").json()
        assert t3["auto_synced_from_insights"] is False
        assert all(t["id"] != del_id for t in t3["tasks"])


def test_year_paper_catalog_open_year_paper_and_all_attempts_on_reflection_charts(tmp_path: Path):
    db = Database(tmp_path / "year_catalog.db")
    client = _make_authed_client(create_app(db_instance=db))

    # 1. Year catalog returns all 4 exam options + year-wise Part A & Part B papers
    cat_res = client.get("/api/exams/year-catalog")
    assert cat_res.status_code == 200
    cat = cat_res.json()
    exam_ids = [e["id"] for e in cat["exams"]]
    assert exam_ids == ["NIFT", "CEED", "UCEED", "NID"]
    assert len(cat["part_a_year_papers"]) >= 20
    assert len(cat["part_b_year_papers"]) >= 12

    # 2. Opening a specific exam + year paper opens cleanly and persists per profile
    open_res = client.post("/api/exams/open-year-paper", json={"exam": "CEED", "year": 2025})
    assert open_res.status_code == 200
    paper = open_res.json()
    assert "CEED 2025" in paper["title"]
    assert len(paper["questions"]) >= 4

    # 3. Standalone Part A wrong answer + Current GK + completed Mock Test sketch ALL reflect in Insights charts
    assert client.post(
        "/api/part-a/progress",
        json={
            "items": [
                {
                    "question_id": "nift-2023-bdes-001",
                    "category": "Language, Verbal & Comprehension",
                    "status": "wrong",
                    "last_answer": "A",
                },
                {
                    "question_id": "gk-2026-001",
                    "category": "GK, Culture, Textiles & Current Affairs",
                    "status": "correct",
                    "last_answer": "B",
                },
            ]
        },
    ).status_code == 200

    assert client.post(
        "/api/attempts",
        json={
            "question_id": paper["questions"][0]["id"],
            "question_title": paper["questions"][0]["title"],
            "category": paper["questions"][0]["category"],
            "programme_tags": ["Product Design"],
            "exam_paper_id": paper["id"],
            "time_allocated_minutes": 30,
            "time_spent_seconds": 900,
            "self_difficulty": "Medium",
            "status": "completed",
        },
    ).status_code == 200

    ins = client.get("/api/insights/readiness?date=2026-12-31").json()
    # GAT & CAT readiness metrics are exposed for the dedicated first-row breakdown
    assert "gat_readiness_pct" in ins["overview"]
    assert "cat_readiness_pct" in ins["overview"]
    assert ins["overview"]["cat_readiness_pct"] > 0
    # Marks lost reflects non-CBT wrong answer on Language, Verbal & Comprehension
    verbal_row = next(r for r in ins["part_a_chart"] if r["category"] == "Language, Verbal & Comprehension")
    assert verbal_row["marks_lost"] > 0
    # Attempt trend / reflection chart includes BOTH the Drills session and the CAT Mock session
    exams_in_trend = {pt["exam"] for pt in ins["attempt_trend"]}
    assert "DRILL" in exams_in_trend
    assert "CAT" in exams_in_trend









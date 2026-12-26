r"""Opt-in real local API checks using synthetic sentences only.

Run from apps/api: .venv\Scripts\python.exe scripts/verify_hackathon.py --live
Consumes Sarvam credits. No key is read here: requests go to the local backend.
The evidence contains selected public response fields for these synthetic cases,
never provider bodies, API keys, request IDs or personal learner data.
"""

import argparse
import asyncio
from datetime import datetime, timezone
import io
import json
from pathlib import Path
from time import monotonic
import unicodedata
import wave

import httpx

SCRIPTS = {"Taml": "TAMIL", "Deva": "DEVANAGARI", "Telu": "TELUGU", "Knda": "KANNADA", "Mlym": "MALAYALAM", "Beng": "BENGALI", "Gujr": "GUJARATI", "Guru": "GURMUKHI", "Orya": "ORIYA"}
CORRECT = "I enjoy learning English."
INCORRECT = "Yesterday I go to the market."


def native(text: str, script: str) -> bool:
    return any(unicodedata.name(char, "").startswith(SCRIPTS[script] + " ") for char in text)


async def verify(output: Path) -> bool:
    report = {"generated_at_utc": datetime.now(timezone.utc).isoformat(), "mode": "live_local_backend_real_sarvam", "synthetic_inputs_only": True, "languages": [], "quality_samples": []}
    async with httpx.AsyncClient(base_url="http://127.0.0.1:8000", timeout=65) as client:
        metadata = await client.get("/api/languages")
        metadata.raise_for_status()
        languages = metadata.json()
        if {item["id"] for item in languages} != {"ta", "hi", "te", "kn", "ml", "bn", "mr", "gu", "pa", "or"}:
            raise RuntimeError("Language metadata did not contain the expected ten IDs.")
        # Sequential calls avoid bursts against a hackathon account's rate limit.
        for language in languages:
            row = {"id": language["id"], "name": language["english_name"], "checks": []}
            for text, correct in ((CORRECT, True), (INCORRECT, False)):
                started = monotonic()
                response = await client.post("/api/tutor", json={"text": text, "explanation_language": language["id"]})
                check = {"kind": "correct" if correct else "grammar", "status": response.status_code, "seconds": round(monotonic() - started, 2), "passed": False}
                if response.status_code == 200:
                    data = response.json()
                    check.update({key: data[key] for key in ("corrected_english", "explanation", "natural_english", "tutor_reply_english")})
                    check["passed"] = (data["original_text"] == text and data["explanation_language"] == language["id"]
                        and data["is_correct"] is correct and native(data["explanation"], language["script"])
                        and all(native(item["explanation"], language["script"]) for item in data["mistakes"])
                        and bool(data["natural_english"].strip()) and bool(data["tutor_reply_english"].strip())
                        and (data["corrected_english"] == text and not data["mistakes"] if correct else "went" in data["corrected_english"].lower()))
                row["checks"].append(check)
            response = await client.post("/api/translations", json={"text": CORRECT, "explanation_language": language["id"]})
            meaning = {"kind": "mayura", "status": response.status_code, "passed": False}
            if response.status_code == 200:
                data = response.json()
                meaning.update(translated_text=data["translated_text"], passed=data["original_text"] == CORRECT and data["explanation_language"] == language["id"] and native(data["translated_text"], language["script"]))
            row["checks"].append(meaning)
            report["languages"].append(row)
            print(json.dumps({"language": row["id"], "statuses": [check["status"] for check in row["checks"]], "passed": all(check["passed"] for check in row["checks"])}), flush=True)
        for text, required in (("I recieved your mesage yesterday.", "received"), ("She is teacher.", "a teacher"), ("I am interested learning English.", "interested in"), ("She have finished her work.", "has finished")):
            response = await client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})
            sample = {"input": text, "status": response.status_code, "passed": False}
            if response.status_code == 200:
                data = response.json()
                sample.update({key: data[key] for key in ("corrected_english", "explanation", "natural_english", "tutor_reply_english")})
                sample["passed"] = required in data["corrected_english"] and data["explanation_language"] == "ta"
            report["quality_samples"].append(sample)
        speech = await client.post("/api/speech", json={"text": CORRECT})
        report["bulbul"] = {"status": speech.status_code, "passed": False}
        if speech.status_code == 200:
            with wave.open(io.BytesIO(speech.content)) as recording:
                duration = recording.getnframes() / recording.getframerate()
            report["bulbul"].update(passed=0 < duration <= 30, duration_seconds=round(duration, 2), bytes=len(speech.content))
            if duration <= 30:
                transcript = await client.post("/api/transcriptions", files={"file": ("synthetic-english.wav", speech.content, "audio/wav")})
                report["saaras"] = {"status": transcript.status_code, "passed": False}
                if transcript.status_code == 200:
                    text = transcript.json()["transcript"]
                    report["saaras"].update(transcript=text, passed="learning" in text.lower() and "english" in text.lower())
    report["all_checks_passed"] = (all(check["passed"] for row in report["languages"] for check in row["checks"])
        and all(check["passed"] for check in report["quality_samples"])
        and report["bulbul"]["passed"] and report.get("saaras", {}).get("passed", False))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"all_checks_passed": report["all_checks_passed"], "evidence": str(output)}))
    return report["all_checks_passed"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Authorize real provider requests and credits for synthetic cases.")
    parser.add_argument("--output", type=Path, default=Path("../../docs/evidence/live-validation.json"))
    args = parser.parse_args()
    if not args.live:
        parser.error("Pass --live to explicitly enable paid provider requests.")
    raise SystemExit(0 if asyncio.run(verify(args.output)) else 1)

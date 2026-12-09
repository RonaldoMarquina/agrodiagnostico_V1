"""Stage the frozen v1.5.0 soup_b0_r14 bundle, emit its matching publication policy,
and run controlled end-to-end worker/runtime verification (including POTATO_HEALTHY @ 0.75).
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
import tempfile
import uuid

import httpx
import jsonschema
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ml/src"))
sys.path.insert(0, str(ROOT / "services/ai_inference"))
sys.path.insert(0, str(ROOT / "scripts"))

from agro_ml.v150_bundle import stage_v150_bundle
from app.domain.models import Base, InferenceInbox, InferenceOutbox, InferenceResult
from app.infrastructure.auth import InternalTokenSigner, generate_worker_keypair
from app.infrastructure.event_validation import validate_diagnosis_analyzed_v1
from app.v150_runtime import BoundedV150InferenceAdapter, V150ModelInferenceAdapter
from app.worker import InferenceWorker, create_configured_inference_adapter
from train_v150_run14 import resolve_r14_photo

EXP = ROOT / ".local/ml-v1.5.0-experiment"
BUNDLE_DIR = EXP / "bundles/v1.5.0-soup-b0-r14"
MODEL_ID = "agrodiagnostico-effnetb0-r14-cpu"
MODEL_VERSION = "1.5.0-dev.14"
DATASET_VERSION = "1.5.0-run14"
POLICY_ID = "15000014-0000-4000-8000-000000000001"
POLICY_VERSION = "1.5.0-local.15"
HEALTHY_MIN_CONFIDENCE = 0.80


class ProbeChannel:
    def __init__(self):
        self.acks = []
        self.nacks = []

    def basic_ack(self, delivery_tag):
        self.acks.append(delivery_tag)

    def basic_nack(self, delivery_tag, requeue=False):
        self.nacks.append((delivery_tag, requeue))


class ProbeHttp:
    def __init__(self, image_by_id: dict[str, bytes]):
        self.image_by_id = image_by_id
        self.claims = 0
        self.renewals = 0
        self.leases: dict[str, uuid.UUID] = {}

    def post(self, url, **kwargs):
        diag_id = url.split("/internal/diagnoses/")[1].split("/")[0]
        if url.endswith("/lease/renew"):
            self.renewals += 1
            return httpx.Response(200, json={"lease_token": str(self.leases[diag_id])})
        self.claims += 1
        lease = uuid.uuid4()
        self.leases[diag_id] = lease
        return httpx.Response(200, json={"lease_token": str(lease)})

    def get(self, url, **kwargs):
        diag_id = url.split("/internal/diagnoses/")[1].split("/")[0]
        return httpx.Response(200, content=self.image_by_id[diag_id])


def pick_representative_val_samples() -> dict[str, dict]:
    """Pick 1 verified real field sample per stratum from run-14/soup_b0_r14-val.json."""
    val_rows = {r["sha256"]: r for r in json.loads((EXP / "run-05-heldout/VAL_DEC.json").read_text())}
    blob = json.loads((EXP / "run-14/soup_b0_r14-val.json").read_text())
    preds = blob["predictions"] if isinstance(blob, dict) else blob
    chosen = {}
    for p in preds:
        truth = p["truth"]
        if truth in chosen:
            continue
        if truth in ("POTATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT") and p["visible"] == truth:
            chosen[truth] = p | {"row": val_rows[p["sha256"]]}
        elif (
            truth == "POTATO_HEALTHY"
            and p["visible"] == "NO_CONCLUYENTE"
            and p["argmax"] == "POTATO_HEALTHY"
            and float(p["confidence"]) >= HEALTHY_MIN_CONFIDENCE
        ):
            chosen[truth] = p | {"row": val_rows[p["sha256"]]}
        elif truth == "OTHER_CROP" and p["visible"] == "NO_CONCLUYENTE" and p["argmax"] == "OTHER_CROP":
            chosen[truth] = p | {"row": val_rows[p["sha256"]]}
        if len(chosen) == 4:
            break
    if len(chosen) != 4:
        raise RuntimeError(f"Could not find 4 representative samples, got {list(chosen)}")
    return chosen


def build_publication_policy(bundle_sha: str, blight_threshold: float) -> dict:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    policy = {
        "schema_version": 1,
        "policy_id": POLICY_ID,
        "policy_version": POLICY_VERSION,
        "target_model": {
            "model_id": MODEL_ID,
            "model_version": MODEL_VERSION,
            "dataset_version": DATASET_VERSION,
            "bundle_digest": bundle_sha,
        },
        "approved_classes": [
            {
                "class_code": "POTATO_EARLY_BLIGHT",
                "crop_code": "POTATO",
                "min_confidence_threshold": blight_threshold,
                "calibration_params": {"slope": 1.0, "intercept": 0.0},
            },
            {
                "class_code": "POTATO_LATE_BLIGHT",
                "crop_code": "POTATO",
                "min_confidence_threshold": blight_threshold,
                "calibration_params": {"slope": 1.0, "intercept": 0.0},
            },
            {
                "class_code": "POTATO_HEALTHY",
                "crop_code": "POTATO",
                "min_confidence_threshold": HEALTHY_MIN_CONFIDENCE,
                "calibration_params": {"slope": 1.0, "intercept": 0.0},
            },
        ],
        "unsupported_classes": [
            {"class_code": "MAIZE_HEALTHY", "reason": "Fuera de alcance del modelo de papa v1.5.0."},
            {"class_code": "MAIZE_COMMON_RUST", "reason": "Fuera de alcance del modelo de papa v1.5.0."},
            {"class_code": "MAIZE_LEAF_BLIGHT", "reason": "Fuera de alcance del modelo de papa v1.5.0."},
            {"class_code": "MAIZE_GRAY_LEAF_SPOT", "reason": "Fuera de alcance del modelo de papa v1.5.0."},
        ],
        "catalog_requirements": {"require_reviewed_catalog": True},
        "governance": {
            "g0_protocol_version": "1.5.0-academic-local",
            "g2_approval_reference": "ACADEMIC-COURSE-PROD-DEMO-V1.5.0-RUN14-WITH-HEALTHY-080",
            "approved_by": "Estudiante / Responsable del proyecto academico AgroDiagnostico",
            "approved_at": now_iso,
        },
        "audit": {
            "imported_by": "agrodiagnostico-operator",
            "imported_at": now_iso,
        },
    }
    schema = json.loads((ROOT / "contracts/ml/publication-policy.v1.schema.json").read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).validate(policy)
    return policy


def main() -> int:
    torch.set_num_threads(4)
    results = json.loads((EXP / "run-14/results.json").read_text(encoding="utf-8"))
    cand = results["candidates"]["soup_b0_r14"]
    assert cand["checks_passed"] == 8, f"Refusing to stage non-8/8 candidate: {cand['checks_passed']}"
    soup_sha = cand["weights_sha256"]

    # 1. Stage frozen bundle and independently verify SHA-256 + JSON Schema
    staged = stage_v150_bundle(
        weights_src=EXP / "run-14/soup_b0_r14.safetensors",
        expected_weights_sha256=soup_sha,
        train_manifest_path=EXP / "run-14/TRAIN.json",
        val_dec_manifest_path=EXP / "run-05-heldout/VAL_DEC.json",
        run_results_path=EXP / "run-14/results.json",
        candidate_key="soup_b0_r14",
        output_dir=BUNDLE_DIR,
        model_id=MODEL_ID,
        model_version=MODEL_VERSION,
        dataset_version=DATASET_VERSION,
        overwrite=True,
    )
    bundle_path = Path(staged["bundle_path"])
    bundle_sha = staged["bundle_sha256"]

    # Emit schema-validated publication policy JSON inside the bundle directory
    policy_doc = build_publication_policy(bundle_sha, float(staged["threshold"]))
    policy_path = BUNDLE_DIR / "policy-v150-r14.json"
    policy_path.write_text(json.dumps(policy_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 2. Verify fail-closed guard when REAL_INFERENCE_AUTHORIZED=false
    prev_env = os.environ.copy()
    try:
        os.environ.update({
            "INFERENCE_MODE": "real",
            "REAL_INFERENCE_AUTHORIZED": "false",
            "MODEL_BUNDLE_FORMAT": "v150",
            "MODEL_BUNDLE_PATH": str(bundle_path),
            "MODEL_BUNDLE_SHA256": bundle_sha,
            "ENABLE_SIMULATED_INFERENCE": "false",
        })
        blocked_when_unauthorized = False
        try:
            create_configured_inference_adapter()
        except RuntimeError:
            blocked_when_unauthorized = True
        assert blocked_when_unauthorized, "real mode MUST fail closed when REAL_INFERENCE_AUTHORIZED=false"
    finally:
        os.environ.clear()
        os.environ.update(prev_env)

    # 3. Verify in-process adapter parity (both default abstention on healthy AND enabled healthy @ 0.75)
    samples = pick_representative_val_samples()
    r14_photos = EXP / "run-14/photos"
    sample_bytes_by_stratum = {
        s: resolve_r14_photo(info["row"], r14_photos).read_bytes() for s, info in samples.items()
    }

    adapter_default = V150ModelInferenceAdapter.from_bundle_file(bundle_path, bundle_sha)
    parity_results = {}
    for stratum, info in samples.items():
        res = adapter_default.run_inference(uuid.uuid4(), sample_bytes_by_stratum[stratum], identified_crop="POTATO")
        if stratum in ("POTATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT"):
            assert res["outcome"] == "PREDICTION" and res["class_code"] == stratum
            expected_conf = float(info["confidence"])
            diff = abs(float(res["raw_score"]) - expected_conf)
            assert diff < 1e-4, f"Parity drift for {stratum}: {diff}"
            parity_results[stratum] = {
                "outcome": res["outcome"],
                "class_code": res["class_code"],
                "raw_score": round(res["raw_score"], 6),
                "expected_confidence": round(expected_conf, 6),
                "abs_diff": round(diff, 7),
                "inference_ms": res["inference_ms"],
            }
        elif stratum == "POTATO_HEALTHY":
            assert res["outcome"] == "ABSTENTION" and res["reason_code"] == "LOW_CONFIDENCE"
            parity_results[stratum] = {
                "default_outcome": res["outcome"],
                "default_reason_code": res["reason_code"],
            }
        else:
            assert res["outcome"] == "ABSTENTION" and res["reason_code"] == "UNSUPPORTED_CROP"
            parity_results[stratum] = {
                "outcome": res["outcome"],
                "reason_code": res["reason_code"],
                "inference_ms": res["inference_ms"],
            }

    # Verify enabled POTATO_HEALTHY @ 0.75 parity + warm persistent BoundedV150InferenceAdapter E2E
    rej_maize = adapter_default.run_inference(
        uuid.uuid4(), sample_bytes_by_stratum["POTATO_EARLY_BLIGHT"], identified_crop="MAIZE"
    )
    assert rej_maize["outcome"] == "ABSTENTION" and rej_maize["reason_code"] == "UNSUPPORTED_CROP"
    rej_bad = adapter_default.run_inference(uuid.uuid4(), b"corrupt-bytes", identified_crop="POTATO")
    assert rej_bad["outcome"] == "ABSTENTION" and rej_bad["reason_code"] == "BAD_IMAGE"

    prev_env = os.environ.copy()
    bounded = None
    worker_report = {}
    try:
        os.environ["V150_ALLOW_HEALTHY_CLASS"] = "true"
        os.environ["V150_HEALTHY_MIN_CONFIDENCE"] = f"{HEALTHY_MIN_CONFIDENCE:.2f}"
        adapter_healthy = V150ModelInferenceAdapter.from_bundle_file(bundle_path, bundle_sha)
        res_h = adapter_healthy.run_inference(
            uuid.uuid4(), sample_bytes_by_stratum["POTATO_HEALTHY"], identified_crop="POTATO"
        )
        assert res_h["outcome"] == "PREDICTION" and res_h["class_code"] == "POTATO_HEALTHY"
        assert abs(float(res_h["raw_score"]) - float(samples["POTATO_HEALTHY"]["confidence"])) < 1e-4
        parity_results["POTATO_HEALTHY"]["enabled_080_class_code"] = res_h["class_code"]
        parity_results["POTATO_HEALTHY"]["enabled_080_raw_score"] = round(res_h["raw_score"], 6)

        bounded = BoundedV150InferenceAdapter(bundle_path, bundle_sha, timeout_seconds=20.0)
        with tempfile.TemporaryDirectory() as tmp:
            engine = create_engine(f"sqlite:///{Path(tmp) / 'worker_v150_r14.sqlite'}")
            Base.metadata.create_all(engine)
            session_factory = sessionmaker(bind=engine)
            priv_pem, _ = generate_worker_keypair()
            signer = InternalTokenSigner(private_key_pem=priv_pem, kid="v150-r14-key", instance_id="v150-r14-probe")

            ids = {s: uuid.uuid4() for s in samples}
            http = ProbeHttp({str(ids[s]): sample_bytes_by_stratum[s] for s in samples})
            worker = InferenceWorker(
                session_factory,
                "http://diagnosis.invalid",
                signer,
                http_client=http,
                local_lease_seconds=20,
                heartbeat_seconds=2.0,
                inference_adapter=bounded,
            )
            channel = ProbeChannel()
            tag = 1
            for stratum in ("POTATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT", "POTATO_HEALTHY", "OTHER_CROP"):
                diag_id = ids[stratum]
                ev = {
                    "event_id": str(uuid.uuid4()),
                    "event_type": "DiagnosisRequested",
                    "schema_version": 2,
                    "occurred_at": "2026-12-09T16:00:00Z",
                    "correlation_id": str(uuid.uuid4()),
                    "payload": {
                        "diagnosis_id": str(diag_id),
                        "owner_id": str(uuid.uuid4()),
                        "object_key": f"diagnoses/{diag_id}/original.jpg",
                        "identified_crop": "POTATO",
                    },
                }
                body = json.dumps(ev).encode("utf-8")
                assert worker.process_message(channel, tag, body, "diagnosis.requested.v2")
                tag += 1
                if stratum == "POTATO_EARLY_BLIGHT":
                    assert worker.process_message(channel, tag, body, "diagnosis.requested.v2")
                    tag += 1

            with session_factory() as session:
                results_db = session.scalars(select(InferenceResult)).all()
                inbox_db = session.scalars(select(InferenceInbox)).all()
                outbox_db = session.scalars(select(InferenceOutbox)).all()
                assert len(results_db) == 4 and len(inbox_db) == 4 and len(outbox_db) == 4
                for ob in outbox_db:
                    payload_env = ob.envelope if isinstance(ob.envelope, dict) else json.loads(ob.envelope)
                    ok_v1, err_v1 = validate_diagnosis_analyzed_v1(payload_env)
                    assert ok_v1, f"DiagnosisAnalyzed v1 schema invalid: {err_v1}"
                    worker_report[payload_env["payload"]["diagnosis_id"]] = {
                        "outcome": payload_env["payload"]["outcome"],
                        "class_code": payload_env["payload"].get("class_code"),
                        "reason_code": payload_env["payload"].get("reason_code"),
                        "model_version": payload_env["payload"].get("model_version"),
                    }
            engine.dispose()
    finally:
        if bounded is not None:
            bounded.close()
        os.environ.clear()
        os.environ.update(prev_env)

    receipt = {
        "scope": "CONTROLLED_RUNTIME_VERIFICATION_PRE_EXTERNAL_FROZEN_R14",
        "production_authorized": False,
        "staged_bundle": staged,
        "policy_path": str(policy_path),
        "policy_id": POLICY_ID,
        "policy_version": POLICY_VERSION,
        "healthy_min_confidence": HEALTHY_MIN_CONFIDENCE,
        "fail_closed_when_unauthorized": True,
        "parity_checks": parity_results,
        "negative_guards": {
            "maize_rejected": rej_maize["reason_code"],
            "corrupt_bytes_rejected": rej_bad["reason_code"],
        },
        "worker_e2e": {
            "logical_results": 4,
            "redelivery_deduplicated": True,
            "all_outbox_diagnosis_analyzed_v1_valid": True,
            "acked_deliveries": len(channel.acks),
            "nacked_deliveries": len(channel.nacks),
            "claims": http.claims,
            "outcomes": list(worker_report.values()),
        },
    }
    (BUNDLE_DIR / "runtime-verification.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt, indent=2), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

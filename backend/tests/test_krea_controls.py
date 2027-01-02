"""Every generated control can show a valid initial value and example."""
from decimal import Decimal
import json

from jsonschema import Draft202012Validator, FormatChecker

from tests.test_krea_catalog import CATALOG, REGISTRY, SYNC


def controls():
    for model_id, model in CATALOG["models"].items():
        if not model.get("foldedInto"):
            yield model_id, model, {p["key"]: p for p in REGISTRY[model_id]["params"]}


def test_steps_include_bounds_and_defaults_with_the_html_minimum_as_base():
    for model_id, _, params in controls():
        for field, param in params.items():
            if "step" not in param:
                continue
            base = Decimal(str(param.get("min", param.get("default", 0))))
            step = Decimal(str(param["step"]))
            for name in ("max", "default"):
                if name in param:
                    assert (Decimal(str(param[name])) - base) % step == 0, (model_id, field, name)


def test_schema_visibility_is_preserved_including_both_sensitivity_conditions():
    for model_id, model, params in controls():
        for field, schema in model["requestSchema"]["properties"].items():
            expected = {item["field"]: [item["equals"]] for item in schema.get("x-krea-visible-when", [])}
            assert params[field].get("visibleWhen", {}) == expected, (model_id, field)
    params = REGISTRY["krea-enhance-topaz-starlight-fast-3"]["params"]
    assert sum("visibleWhen" in p for p in params) == 5


def test_json_examples_pass_the_field_schema_and_name_the_real_limits():
    validator = FormatChecker()
    for model_id, model, params in controls():
        ports = {p["id"]: p["dataType"] for p in model["inputPorts"]}
        for field in model["jsonParams"]:
            param = params[field]
            schema = model["requestSchema"]["properties"][field]
            example = json.loads(param["jsonExample"])
            Draft202012Validator(schema, format_checker=validator).validate(example)
            simple = SYNC.simple_schema(schema)
            hint = param["placeholder"]
            if simple.get("type") == "array":
                assert isinstance(example, list) and example, (model_id, field)
                assert "object" not in hint and "array" in hint, (model_id, field)
                if simple.get("maxItems"):
                    assert str(simple["maxItems"]) in hint, (model_id, field)
            if ports.get(field) in ("Image", "Audio", "Video"):
                assert hint.startswith("Connect "), (model_id, field)
            assert "array or object" not in hint

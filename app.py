from flask import Flask, render_template, request, jsonify
from medications import MEDICATIONS
import re

app = Flask(__name__)


def parse_age_to_months(age_value: float, age_unit: str) -> float:
    """将年龄统一转换为月龄"""
    if age_unit == "years":
        return age_value * 12
    return age_value  # months


def calculate_dose(med: dict, weight_kg: float, age_months: float) -> dict | None:
    """
    根据体重和年龄计算单次剂量、每日用量和给药频次。
    返回 None 表示该年龄段禁用。
    """
    dosing = med["dosing"]
    min_age = dosing.get("min_age_months", 0)

    if age_months < min_age:
        return None  # 年龄不足，禁用

    result = {
        "route": med["route"],
        "frequency": "",
        "single_dose_mg": None,
        "single_dose_ml": None,
        "daily_dose_mg": None,
        "dose_description": [],
        "liquid_form": med.get("liquid_form"),
        "other_forms": med.get("other_forms", []),
        "age_note": dosing.get("age_note", ""),
        "course": dosing.get("course_days", ""),
        "note": dosing.get("note", ""),
    }

    # ---- 固定剂量药物（按年龄段查表） ----
    if dosing.get("fixed_doses"):
        result["dose_description"] = list(dosing["fixed_doses"].items())
        # 尝试匹配当前年龄段
        matched = _match_fixed_dose(dosing["fixed_doses"], age_months, weight_kg)
        result["frequency"] = matched or "请参照年龄剂量表"
        return result

    # ---- 按体重计算剂量 ----
    per_dose_kg = dosing.get("per_dose_mg_per_kg")
    if per_dose_kg is None:
        return result

    single_mg = round(per_dose_kg * weight_kg, 1)
    max_single = dosing.get("max_single_dose_mg")
    if max_single and single_mg > max_single:
        single_mg = max_single

    result["single_dose_mg"] = single_mg

    interval_min = dosing.get("interval_hours_min", 8)
    interval_max = dosing.get("interval_hours_max", interval_min)
    max_daily = dosing.get("max_daily_doses", 3)

    if interval_min == interval_max:
        result["frequency"] = f"每{interval_min}小时1次（每日不超过{max_daily}次）"
    else:
        result["frequency"] = f"每{interval_min}-{interval_max}小时1次（每日不超过{max_daily}次）"

    daily_mg = round(single_mg * max_daily, 1)
    per_day_kg = dosing.get("per_day_mg_per_kg")
    if per_day_kg:
        cap_daily = round(per_day_kg * weight_kg, 1)
        max_per_day_mg = dosing.get("max_daily_dose_mg")
        if max_per_day_mg and cap_daily > max_per_day_mg:
            cap_daily = max_per_day_mg
        daily_mg = min(daily_mg, cap_daily)

    result["daily_dose_mg"] = daily_mg

    # 计算液体体积
    liquid = med.get("liquid_form", {})
    conc = liquid.get("concentration_mg_per_ml") if liquid else None
    if conc:
        ml = round(single_mg / conc, 1)
        result["single_dose_ml"] = ml

    return result


def _match_fixed_dose(fixed_doses: dict, age_months: float, weight_kg: float) -> str:
    """从固定剂量字典中匹配最适合当前年龄/体重的描述"""
    age_years = age_months / 12

    # 优先匹配体重（如奥司他韦）
    for key, val in fixed_doses.items():
        if "kg" in key:
            nums = re.findall(r"[\d.]+", key)
            if len(nums) >= 2:
                lo, hi = float(nums[0]), float(nums[1])
                if lo <= weight_kg <= hi:
                    return f"[{key}] {val}"
            elif "≤" in key and nums:
                if weight_kg <= float(nums[0]):
                    return f"[{key}] {val}"
            elif ">" in key and nums:
                if weight_kg > float(nums[0]):
                    return f"[{key}] {val}"

    # 按年龄匹配
    for key, val in fixed_doses.items():
        nums = re.findall(r"[\d.]+", key)
        if not nums:
            continue
        if "岁以下" in key or "月龄以下" in key:
            limit = float(nums[0])
            is_months = "月龄" in key
            limit_m = limit if is_months else limit * 12
            if age_months < limit_m:
                return f"[{key}] {val}"
        elif "岁以上" in key or "月龄以上" in key:
            limit = float(nums[0])
            is_months = "月龄" in key
            limit_m = limit if is_months else limit * 12
            if age_months >= limit_m:
                return f"[{key}] {val}"
        elif "-" in key and ("岁" in key or "月" in key):
            is_months = "月" in key and "月龄" in key
            if len(nums) >= 2:
                lo_m = float(nums[0]) if is_months else float(nums[0]) * 12
                hi_m = float(nums[1]) if is_months else float(nums[1]) * 12
                if lo_m <= age_months < hi_m:
                    return f"[{key}] {val}"

    # fallback: 返回最后一条
    if fixed_doses:
        last_key = list(fixed_doses.keys())[-1]
        return f"[{last_key}] {fixed_doses[last_key]}"
    return ""


def recommend_medications(symptoms: str, age_months: float, weight_kg: float) -> list[dict]:
    """
    基于症状关键词打分，返回推荐药物列表（含剂量信息）。
    """
    symptom_tokens = re.findall(r"[\u4e00-\u9fa5]+|[a-zA-Z]+", symptoms.lower())

    scored = []
    for med in MEDICATIONS:
        score = 0
        matched_kw = []
        for kw in med["keywords"]:
            if any(kw in token or token in kw for token in symptom_tokens):
                score += 1
                matched_kw.append(kw)
            # 直接全文匹配
            if kw in symptoms:
                score += 1
                if kw not in matched_kw:
                    matched_kw.append(kw)

        if score == 0:
            continue

        dose_info = calculate_dose(med, weight_kg, age_months)
        if dose_info is None:
            # 年龄不符，仍展示但标记禁用
            dose_info = {"age_restricted": True, "min_age_months": med["dosing"].get("min_age_months", 0)}
        else:
            dose_info["age_restricted"] = False

        scored.append({
            "score": score,
            "matched_keywords": list(set(matched_kw)),
            "id": med["id"],
            "name_cn": med["name_cn"],
            "name_en": med["name_en"],
            "brand": med["brand"],
            "category": med["category"],
            "summary": med["summary"],
            "precautions": med["precautions"],
            "dose_info": dose_info,
        })

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:8]  # 最多返回8种


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/recommend", methods=["POST"])
def api_recommend():
    data = request.get_json()
    if not data:
        return jsonify({"error": "无效请求"}), 400

    symptoms = data.get("symptoms", "").strip()
    age_value = data.get("age_value")
    age_unit = data.get("age_unit", "months")
    weight_kg = data.get("weight_kg")

    # 输入验证
    errors = []
    if not symptoms:
        errors.append("请输入患儿症状")
    if age_value is None or str(age_value).strip() == "":
        errors.append("请输入患儿年龄")
    else:
        try:
            age_value = float(age_value)
            if age_value < 0 or age_value > 216:  # max 18 years in months
                errors.append("年龄数值超出合理范围")
        except (ValueError, TypeError):
            errors.append("年龄格式不正确")

    if weight_kg is None or str(weight_kg).strip() == "":
        errors.append("请输入患儿体重")
    else:
        try:
            weight_kg = float(weight_kg)
            if weight_kg <= 0 or weight_kg > 150:
                errors.append("体重数值超出合理范围")
        except (ValueError, TypeError):
            errors.append("体重格式不正确")

    if errors:
        return jsonify({"error": "\n".join(errors)}), 400

    age_months = parse_age_to_months(age_value, age_unit)
    results = recommend_medications(symptoms, age_months, weight_kg)

    return jsonify({
        "results": results,
        "query": {
            "symptoms": symptoms,
            "age_months": age_months,
            "weight_kg": weight_kg,
        },
        "disclaimer": (
            "⚠️ 本工具仅供临床参考，不替代医师诊断。实际用药须结合患儿具体情况，"
            "严格遵照药品说明书及医嘱执行。"
        ),
    })


@app.route("/api/medications", methods=["GET"])
def api_all_medications():
    """返回所有药物基础信息（供前端展示药库）"""
    result = [
        {
            "id": m["id"],
            "name_cn": m["name_cn"],
            "name_en": m["name_en"],
            "brand": m["brand"],
            "category": m["category"],
            "keywords": m["keywords"][:5],
            "summary": m["summary"],
        }
        for m in MEDICATIONS
    ]
    return jsonify(result)


if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)

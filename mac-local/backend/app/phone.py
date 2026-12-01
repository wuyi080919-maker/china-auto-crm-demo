import phonenumbers
from phonenumbers import geocoder, PhoneNumberFormat
from phonenumbers.phonenumber import PhoneNumber

COUNTRY_DIALING_CODES = {
    "中国":"+86","香港":"+852","澳门":"+853","台湾":"+886",
    "俄罗斯":"+7","哈萨克斯坦":"+7","乌克兰":"+380","白俄罗斯":"+375",
    "乌兹别克斯坦":"+998","吉尔吉克斯坦":"+996","吉尔吉斯斯坦":"+996","塔吉克斯坦":"+992",
    "格鲁吉亚":"+995","阿塞拜疆":"+994","阿富汗":"+93","蒙古":"+976",
    "伊朗":"+98","伊拉克":"+964","土耳其":"+90","科威特":"+965",
    "沙特阿拉伯":"+966","阿拉伯联合酋长国":"+971","阿联酋":"+971",
    "印度尼西亚":"+62","新加坡":"+65","泰国":"+66","菲律宾":"+63","韩国":"+82",
    "乌干达":"+256","尼日利亚":"+234","科特迪瓦":"+225","象牙海岸":"+225","贝宁":"+229",
    "巴西":"+55","多米尼加共和国":"+1","德国":"+49","法国":"+33","波兰":"+48",
    "美国":"+1","加拿大":"+1","墨西哥":"+52","英国":"+44","意大利":"+39","西班牙":"+34",
    "南非":"+27","埃及":"+20","摩洛哥":"+212","阿尔及利亚":"+213","肯尼亚":"+254",
    "印度":"+91","巴基斯坦":"+92","孟加拉国":"+880","日本":"+81","马来西亚":"+60",
    "越南":"+84","澳大利亚":"+61","新西兰":"+64"
}

def standard_country_code(country: str):
    return COUNTRY_DIALING_CODES.get((country or "").strip(), "")

def canonical_country_name(country: str):
    aliases={"象牙海岸":"科特迪瓦"}
    name=(country or "").strip()
    return aliases.get(name,name)

def _international_candidate(value: str):
    compact = "".join(ch for ch in value if ch.isdigit() or ch == "+")
    digits = "".join(ch for ch in compact if ch.isdigit())
    if compact.startswith("+"):
        return compact
    if digits.startswith("00"):
        return "+" + digits[2:]
    if digits.startswith("07"):
        return "+" + digits[1:]
    for size in (1, 2, 3):
        if len(digits) > size + 4 and int(digits[:size] or 0) in phonenumbers.COUNTRY_CODE_TO_REGION_CODE:
            return "+" + digits
    return value

def normalize_phone(raw: str, default_region: str | None = None):
    value = _international_candidate((raw or "").strip()) if not default_region else (raw or "").strip()
    # Never guess a country for a local-format number without a region.
    try:
        parsed = phonenumbers.parse(value, default_region)
        if not phonenumbers.is_possible_number(parsed):
            return {"phone_e164": "", "country": "待核实", "country_code": "", "valid": False}
        region = phonenumbers.region_code_for_number(parsed) or ""
        country = canonical_country_name(geocoder.country_name_for_number(parsed, "zh") or "待核实")
        valid = phonenumbers.is_valid_number(parsed)
        return {
            "phone_e164": phonenumbers.format_number(parsed, PhoneNumberFormat.E164),
            "country": country,
            "country_code": f"+{parsed.country_code}",
            "valid": valid
        }
    except Exception:
        return {"phone_e164": "", "country": "待核实", "country_code": "", "valid": False}

def detect_country_hint(raw: str):
    value = (raw or "").strip()
    digits = "".join(ch for ch in value if ch.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("07"):
        return {"country": "哈萨克斯坦", "country_code": "+7", "phone_e164": ""}

    normalized = normalize_phone(value)
    if normalized["country"] != "待核实":
        return normalized

    for size in (1, 2, 3):
        if len(digits) < size:
            continue
        code = int(digits[:size])
        regions = phonenumbers.COUNTRY_CODE_TO_REGION_CODE.get(code)
        if not regions:
            continue
        if code == 7:
            return {"country": "哈萨克斯坦", "country_code": "+7", "phone_e164": ""}
        if len(regions) == 1:
            country = canonical_country_name(geocoder.country_name_for_number(PhoneNumber(country_code=code, national_number=0), "zh"))
            if country:
                return {"country": country, "country_code": f"+{code}", "phone_e164": ""}
    return {"country": "", "country_code": "", "phone_e164": ""}

"""Conservative local screening and application-owned, non-echoing input errors."""

import re
import unicodedata
from enum import StrEnum

from pydantic_core import PydanticCustomError

from app.schemas.language import LanguageId


class InputCode(StrEnum):
    EMPTY = "empty_input"
    REPEATED = "repeated_input"
    NO_LETTERS = "numbers_or_symbols_only"
    UNINTELLIGIBLE = "unintelligible_input"
    ENGLISH_REQUIRED = "english_input_required"
    CONTEXT = "context_needed"


MESSAGES = {
    InputCode.EMPTY: "Enter an English word or sentence.",
    InputCode.REPEATED: "Please enter an English word or sentence instead of repeated characters.",
    InputCode.NO_LETTERS: "Enter an English word or sentence, not only numbers or symbols.",
    InputCode.UNINTELLIGIBLE: "That doesn't look like a meaningful English word or sentence.",
    InputCode.ENGLISH_REQUIRED: "This practice mode expects English. Please enter an English word or sentence.",
    InputCode.CONTEXT: "Add a short English sentence around this word so I can understand it.",
}

# Interface copy is independent of the immutable provider/language registry.
INSTRUCTIONS = {
    "ta": "ஆங்கில வார்த்தை அல்லது வாக்கியத்தை உள்ளிடுங்கள்.",
    "hi": "कृपया अंग्रेज़ी में कोई शब्द या वाक्य लिखें।",
    "te": "దయచేసి ఆంగ్లంలో ఒక పదం లేదా వాక్యాన్ని రాయండి.",
    "kn": "ದಯವಿಟ್ಟು ಇಂಗ್ಲಿಷ್ ಪದ ಅಥವಾ ವಾಕ್ಯವನ್ನು ಬರೆಯಿರಿ.",
    "ml": "ദയവായി ഇംഗ്ലീഷിൽ ഒരു വാക്കോ വാക്യമോ എഴുതുക.",
    "bn": "অনুগ্রহ করে ইংরেজিতে একটি শব্দ বা বাক্য লিখুন।",
    "mr": "कृपया इंग्रजीत एखादा शब्द किंवा वाक्य लिहा.",
    "gu": "કૃપા કરીને અંગ્રેજીમાં કોઈ શબ્દ અથવા વાક્ય લખો.",
    "pa": "ਕਿਰਪਾ ਕਰਕੇ ਅੰਗਰੇਜ਼ੀ ਵਿੱਚ ਕੋਈ ਸ਼ਬਦ ਜਾਂ ਵਾਕ ਲਿਖੋ।",
    "or": "ଦୟାକରି ଇଂରାଜୀରେ ଏକ ଶବ୍ଦ କିମ୍ବା ବାକ୍ୟ ଲେଖନ୍ତୁ।",
}
UNCLEAR = {
    "ta": "நீங்கள் உள்ளிட்டதைப் புரிந்துகொள்ள முடியவில்லை. சரியான ஆங்கில வார்த்தை அல்லது வாக்கியத்தை உள்ளிடுங்கள்.",
    "hi": "आपका लिखा समझ में नहीं आया। कृपया अंग्रेज़ी में कोई सार्थक शब्द या वाक्य लिखें।",
    "te": "మీరు రాసింది అర్థం కాలేదు. దయచేసి అర్థవంతమైన ఆంగ్ల పదం లేదా వాక్యాన్ని రాయండి.",
    "kn": "ನೀವು ಬರೆದದ್ದು ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಅರ್ಥಪೂರ್ಣ ಇಂಗ್ಲಿಷ್ ಪದ ಅಥವಾ ವಾಕ್ಯವನ್ನು ಬರೆಯಿರಿ.",
    "ml": "നിങ്ങൾ എഴുതിയത് മനസ്സിലായില്ല. ദയവായി അർത്ഥമുള്ള ഇംഗ്ലീഷ് വാക്കോ വാക്യമോ എഴുതുക.",
    "bn": "আপনার লেখা বোঝা যায়নি। অনুগ্রহ করে অর্থপূর্ণ ইংরেজি শব্দ বা বাক্য লিখুন।",
    "mr": "तुम्ही लिहिलेले समजले नाही. कृपया अर्थपूर्ण इंग्रजी शब्द किंवा वाक्य लिहा.",
    "gu": "તમે લખેલું સમજાયું નહીં. કૃપા કરીને અર્થપૂર્ણ અંગ્રેજી શબ્દ અથવા વાક્ય લખો.",
    "pa": "ਤੁਹਾਡੀ ਲਿਖਤ ਸਮਝ ਨਹੀਂ ਆਈ। ਕਿਰਪਾ ਕਰਕੇ ਅੰਗਰੇਜ਼ੀ ਵਿੱਚ ਕੋਈ ਅਰਥਪੂਰਨ ਸ਼ਬਦ ਜਾਂ ਵਾਕ ਲਿਖੋ।",
    "or": "ଆପଣଙ୍କ ଲେଖା ବୁଝିହେଲା ନାହିଁ। ଦୟାକରି ଅର୍ଥପୂର୍ଣ୍ଣ ଇଂରାଜୀ ଶବ୍ଦ କିମ୍ବା ବାକ୍ୟ ଲେଖନ୍ତୁ।",
}


class PracticeInputError(Exception):
    def __init__(self, code: InputCode, language: LanguageId):
        self.code = code
        self.language = language
        super().__init__(code.value)


def input_error_detail(code: InputCode, language: LanguageId | None) -> list[dict]:
    issue = {"loc": ["body", "text"], "msg": MESSAGES[code], "type": "value_error", "code": code.value}
    if language is not None:
        copy = UNCLEAR if code in {InputCode.UNINTELLIGIBLE, InputCode.REPEATED, InputCode.NO_LETTERS} else INSTRUCTIONS
        issue.update(localized_message=copy[language], explanation_language=language.value)
    return [issue]


def screen_text(value: str) -> None:
    """Only reject clear shapes locally; unknown vocabulary is NOT a blacklist.

    An unfamiliar word/name cannot reliably be classified by length or vowel
    ratio. Ambiguous cases are assessed in the existing provider turn instead.
    This function never alters the original text or writes it to diagnostics.
    """
    checked = unicodedata.normalize("NFKC", value).strip()
    code = None
    if not checked:
        code = InputCode.EMPTY
    elif re.fullmatch(r"(.)\1{5,}", checked, flags=re.DOTALL):
        code = InputCode.REPEATED
    else:
        letters = [char for char in checked if char.isalpha()]
        if not letters:
            code = InputCode.NO_LETTERS
        elif not any("LATIN" in unicodedata.name(char, "") for char in letters):
            code = InputCode.ENGLISH_REQUIRED
        elif checked.isascii() and checked.isalpha():
            folded = checked.casefold()
            # Long keyboard walks and repeated consonant units are clear junk;
            # short words, acronyms, names, laughter, and bad grammar pass.
            keyboard = any(len(folded) >= 7 and (folded in row or folded[::-1] in row) for row in ("qwertyuiop", "asdfghjkl", "zxcvbnm"))
            repeated = re.fullmatch(r"([b-df-hj-np-tv-xz]{1,3})\1{2,}", folded)
            if keyboard or (repeated and len(folded) >= 6 and not checked.isupper()):
                code = InputCode.UNINTELLIGIBLE
    if code:
        raise PydanticCustomError(code.value, MESSAGES[code])

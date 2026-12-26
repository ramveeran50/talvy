/** Prewritten landing examples only. Never used as live tutor feedback. */
export const demoLanguages = {
  ta: {
    name: 'Tamil', nativeName: 'தமிழ்',
    explanations: [
      'நேற்று நடந்த விஷயம் என்பதால், “go” என்பதற்குப் பதிலாக “went” என்று சொல்லலாம்.',
      'இரண்டு வருடங்களாகத் தொடர்ந்து நடப்பதால் “have been working” என்று சொல்லலாம். கால அளவுக்கு “for” பயன்படுத்தலாம்.',
    ],
  },
  hi: {
    name: 'Hindi', nativeName: 'हिन्दी',
    explanations: [
      'बात कल की है, इसलिए “go” की जगह “went” कहें।',
      'काम दो साल से जारी है, इसलिए “have been working” कहें। अवधि के लिए “for” लगाएँ।',
    ],
  },
  te: {
    name: 'Telugu', nativeName: 'తెలుగు',
    explanations: [
      'నిన్న జరిగిన విషయం కాబట్టి “go” బదులు “went” అనాలి.',
      'రెండేళ్లుగా పని కొనసాగుతోంది కాబట్టి “have been working” అనాలి. కాలవ్యవధికి “for” వాడాలి.',
    ],
  },
  kn: {
    name: 'Kannada', nativeName: 'ಕನ್ನಡ',
    explanations: [
      'ನಿನ್ನೆ ನಡೆದ ವಿಷಯವಾದ್ದರಿಂದ “go” ಬದಲಿಗೆ “went” ಬಳಸಿ.',
      'ಎರಡು ವರ್ಷಗಳಿಂದ ಕೆಲಸ ಮುಂದುವರಿದಿದೆ. ಆದ್ದರಿಂದ “have been working” ಮತ್ತು ಅವಧಿಗೆ “for” ಬಳಸಿ.',
    ],
  },
  ml: {
    name: 'Malayalam', nativeName: 'മലയാളം',
    explanations: [
      'ഇന്നലെ നടന്ന കാര്യമായതിനാൽ “go” എന്നതിന് പകരം “went” ഉപയോഗിക്കുക.',
      'രണ്ടു വർഷമായി ജോലി തുടരുന്നതിനാൽ “have been working” ഉപയോഗിക്കുക. കാലയളവിന് “for” ചേർക്കുക.',
    ],
  },
  bn: {
    name: 'Bengali', nativeName: 'বাংলা',
    explanations: [
      'ঘটনাটি গতকালের, তাই “go”-এর বদলে “went” বলুন।',
      'দুই বছর ধরে কাজটি চলছে, তাই “have been working” বলুন। সময়ের দৈর্ঘ্য বোঝাতে “for” ব্যবহার করুন।',
    ],
  },
  mr: {
    name: 'Marathi', nativeName: 'मराठी',
    explanations: [
      'गोष्ट कालची आहे, म्हणून “go” ऐवजी “went” वापरा.',
      'काम दोन वर्षांपासून सुरू आहे, म्हणून “have been working” वापरा. कालावधीसाठी “for” वापरा.',
    ],
  },
  gu: {
    name: 'Gujarati', nativeName: 'ગુજરાતી',
    explanations: [
      'વાત ગઈકાલની છે, તેથી “go” ને બદલે “went” વાપરો.',
      'કામ બે વર્ષથી ચાલુ છે, તેથી “have been working” કહો. સમયગાળા માટે “for” વાપરો.',
    ],
  },
  pa: {
    name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ',
    explanations: [
      'ਗੱਲ ਬੀਤੇ ਕੱਲ੍ਹ ਦੀ ਹੈ, ਇਸ ਲਈ “go” ਦੀ ਥਾਂ “went” ਵਰਤੋ।',
      'ਕੰਮ ਦੋ ਸਾਲਾਂ ਤੋਂ ਜਾਰੀ ਹੈ, ਇਸ ਲਈ “have been working” ਵਰਤੋ। ਸਮੇਂ ਦੀ ਮਿਆਦ ਲਈ “for” ਵਰਤੋ।',
    ],
  },
  or: {
    name: 'Odia', nativeName: 'ଓଡ଼ିଆ',
    explanations: [
      'କଥାଟି ଗତକାଲିର, ତେଣୁ “go” ବଦଳରେ “went” ବ୍ୟବହାର କରନ୍ତୁ।',
      'ଦୁଇ ବର୍ଷ ଧରି କାମ ଚାଲିଛି, ତେଣୁ “have been working” କୁହନ୍ତୁ। ଅବଧି ପାଇଁ “for” ବ୍ୟବହାର କରନ୍ତୁ।',
    ],
  },
} as const

export type DemoLanguageId = keyof typeof demoLanguages
export const demoLanguageIds = Object.keys(demoLanguages) as DemoLanguageId[]

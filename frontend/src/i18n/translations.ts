export type Lang = 'en' | 'hi' | 'mr';

export const LANG_LABELS: Record<Lang, string> = {
  en: 'EN',
  hi: 'हिं',
  mr: 'मरा',
};

export interface Dict {
  // Nav & chrome
  workspace: string;
  settings: string;
  navNewBrief: string;
  navDashboard: string;
  navProject: string;
  navInbox: string;
  navClients: string;
  navPolicy: string;
  navSecurity: string;
  signIn: string;
  signOut: string;
  openApp: string;
  light: string;
  dark: string;
  resetDemo: string;
  guestId: string;
  notSignedIn: string;
  unlockedHint: string;
  guestAccessHint: string;

  // Landing
  howItWorks: string;
  architecture: string;
  highlights: string;
  heroPill: string;
  heroTitle1: string;
  heroTitle2: string;
  heroLede: string;
  quoteBeforePrefix: string;
  quoteModern: string;
  quoteBeforeMid: string;
  quoteQuickly: string;
  quoteAfter: string;
  flowTitle: string;
  flowTag: string;
  flowLead: string;
  archTitle: string;
  archTag: string;
  archLead: string;
  wowTitle: string;
  wowTag: string;
  wowLead: string;
  ctaTitle: string;
  ctaLede: string;
  flowSteps: Array<{ title: string; line: string }>;
  wowCards: Array<{ badge: string; title: string; line: string; tag: string }>;

  // Analyse form & samples
  trySample: string;
  sampleSalon: string;
  sampleGym: string;
  sampleBakery: string;
  clientMsgLabel: string;
  clientMsgPlaceholder: string;
  enterHint: string;
  analyseBtn: string;
  analysingBtn: string;
  clientNameLabel: string;
  businessLabel: string;
  channelLabel: string;

  // Project tabs
  tabReview: string;
  tabAsk: string;
  tabReplies: string;
  tabScope: string;
  tabBrief: string;
  tabProposal: string;
  tabInvoice: string;
  tabHistory: string;
  lockedSuffix: string;
  prefillReadyHint: string;
  enterRunHint: string;

  // Page titles
  newBriefTitle: string;
  newBriefSub: string;
  dashboardTitle: string;
  dashboardHero: string;
  inboxTitle: string;
  inboxSub: string;
  clientsTitle: string;
  clientsSub: string;
  policyTitle: string;
  policySub: string;
  securityTitle: string;
  securitySub: string;

  // Judge tips (short, plain-language yellow helper strips)
  tipTitle: string;
  tip_review: string;
  tip_ask: string;
  tip_replies: string;
  tip_scope: string;
  tip_brief: string;
  tip_proposal: string;
  tip_invoice: string;
  tip_history: string;
  tip_newBrief: string;
  tip_dashboard: string;
  tip_inbox: string;
  tip_clients: string;
  tip_policy: string;
  tip_security: string;
}

export const TRANSLATIONS: Record<Lang, Dict> = {
  en: {
    workspace: 'Workspace',
    settings: 'Settings',
    navNewBrief: 'New brief',
    navDashboard: 'Dashboard',
    navProject: 'Current project',
    navInbox: 'Inbox',
    navClients: 'Clients',
    navPolicy: 'Policy and guardrails',
    navSecurity: 'Connections and security',
    signIn: 'Sign in',
    signOut: 'Sign out',
    openApp: 'Open app',
    light: 'Light',
    dark: 'Dark',
    resetDemo: 'Reset demo',
    guestId: 'Guest ID',
    notSignedIn: 'Not signed in',
    unlockedHint: 'Everything unlocked',
    guestAccessHint: 'Review, questions and replies',

    howItWorks: 'How it works',
    architecture: 'Architecture',
    highlights: 'Highlights',
    heroPill: 'FOR FREELANCERS AND SMALL STUDIOS',
    heroTitle1: 'Never guess a',
    heroTitle2: "client's brief.",
    heroLede:
      "Paste the message. BriefReady shows what the client actually said, what's still unclear, and the exact questions to send before you quote.",
    quoteBeforePrefix: '“Can you build a ',
    quoteModern: 'modern',
    quoteBeforeMid: ' website for my salon? I need it ',
    quoteQuickly: 'quickly',
    quoteAfter: '“Five pages, online booking, live by 1 March. Here’s my quote.”',
    flowTitle: 'From messy chat to signed brief.',
    flowTag: 'WORKFLOW · 5 STEPS',
    flowLead: 'One clear loop. No scattered sticky notes, no missed questions, no free scope creep.',
    archTitle: 'How the system keeps AI honest.',
    archTag: 'ARCHITECTURE · 4 LAYERS',
    archLead: 'The model proposes quotes. Deterministic code verifies every quote, checks gates, and blocks prompt injections.',
    wowTitle: 'Built to impress at first click.',
    wowTag: 'PROTOTYPE HIGHLIGHTS',
    wowLead: 'Every piece runs live on this page: AI extraction, exact evidence locking, quote guardrails, and instant scope defense.',
    ctaTitle: 'Try a real brief.',
    ctaLede: 'Paste a message or click one of the three samples.',
    flowSteps: [
      { title: 'Paste message', line: 'Drop in WhatsApp or email text. Contacts auto-mask.' },
      { title: 'Inspect 12 items', line: 'See Confirmed, Unclear, and Missing items cleanly.' },
      { title: 'Send questions', line: 'One crisp message asking only what matters.' },
      { title: 'Parse reply', line: 'Client answers map straight to open gaps.' },
      { title: 'Lock & guard scope', line: 'Freeze the brief and catch mid-build extras.' },
    ],
    wowCards: [
      { badge: 'LIVE PIPELINE', title: 'Chat to Proposal in 60s', line: 'Paste a message, clarify gaps, export a priced Proposal PDF, and convert into an Invoice.', tag: 'End-to-end' },
      { badge: 'VERIFIED ONLY', title: 'Evidence Lock', line: 'Every item links to exact copied quotes. No hallucinated assumptions.', tag: 'Zero guesswork' },
      { badge: 'SCOPE DEFENSE', title: 'Instant Scope Guard', line: 'Detects extra mid-project requests like "one more feature" and drafts polite priced options.', tag: 'Protects margin' },
      { badge: 'SECURITY', title: 'Prompt-Injection & PII Masking', line: 'Emails & phones mask before AI calls; hidden jailbreaks inside client texts are blocked.', tag: 'Try Bakery' },
      { badge: 'REVENUE', title: 'Smart Proposal & Milestones', line: 'Auto-splits confirmed scope into milestones, calculates estimate by hourly rate, exports PDF.', tag: 'PDF ready' },
      { badge: 'INVOICING', title: 'Milestone Billing + Email', line: 'Turn approved scope into ready-to-send invoices with Gmail draft sync and tracking.', tag: 'Demo built-in' },
    ],

    trySample: 'Try a sample:',
    sampleSalon: 'Salon (WhatsApp)',
    sampleGym: 'Gym (Gmail)',
    sampleBakery: 'Bakery (injection test)',
    clientMsgLabel: 'Client message',
    clientMsgPlaceholder: 'Paste the client message here...',
    enterHint: 'Press Enter to run · Shift+Enter for new line',
    analyseBtn: 'Analyse brief',
    analysingBtn: 'Analysing...',
    clientNameLabel: 'Client name',
    businessLabel: 'Business',
    channelLabel: 'Channel',

    tabReview: 'Review',
    tabAsk: 'Ask client',
    tabReplies: 'Replies',
    tabScope: 'Scope',
    tabBrief: 'Brief',
    tabProposal: 'Proposal',
    tabInvoice: 'Invoice',
    tabHistory: 'History',
    lockedSuffix: 'locked',
    prefillReadyHint: 'Demo message pre-filled — press Enter or click the button to test.',
    enterRunHint: 'Press Enter to submit · Shift+Enter for new line',

    newBriefTitle: 'New brief',
    newBriefSub: 'Paste any WhatsApp/email client request to break down what is clear vs missing.',
    dashboardTitle: 'Dashboard',
    dashboardHero:
      'Manage all your clients in one place — track brief clarity, client replies, approval queues, and scope changes across every active project.',
    inboxTitle: 'Inbox',
    inboxSub: 'Simulated Gmail & WhatsApp threads. Pick a message and turn it into a tracked brief or reply.',
    clientsTitle: 'Clients',
    clientsSub: 'All clients in your workspace, how many briefs are active, and quick open links.',
    policyTitle: 'Policy & guardrails',
    policySub: 'Safety limits controlling approval, daily outreach caps, and PII masking.',
    securityTitle: 'Connections & security',
    securitySub: 'Manage your AI engine status, Gmail OAuth connection, and demo controls.',

    tipTitle: 'What to do here',
    tip_review: 'Left shows the original message with highlighted clues. Right shows the 12 checklist items (Green = clear, Yellow = vague, Red = missing). Click any item to edit or confirm.',
    tip_ask: 'Ready-to-send questions for missing items only. Copy the message or click Draft/Approve to simulate sending it to the client.',
    tip_replies: 'Paste what the client replied (pre-filled for demos — just press Enter!). BriefReady matches answers back to missing items automatically.',
    tip_scope: 'Test if a new client message asks for extra work outside the agreed brief (pre-filled for demos — press Enter to detect scope creep & generate pricing options).',
    tip_brief: 'Locked one-page summary of Confirmed decisions + Exclusions. Click Confirm / Lock Brief once enough items are clear.',
    tip_proposal: 'Auto-calculates project cost from hourly rate + confirmed scope and exports a client-ready PDF proposal.',
    tip_invoice: 'Create milestone invoices directly from the agreed proposal and prepare an email draft or PDF.',
    tip_history: 'Complete timeline of every client message, AI analysis run, confirmation, and scope change on this project.',
    tip_newBrief: 'Click Salon or Gym above, then press Enter to instantly analyse a real client message (works in English, Hindi & Marathi).',
    tip_dashboard: 'Your control center: track all client projects, readiness scores, pending replies, and export quotes or clean up test runs.',
    tip_inbox: 'Click Priya, Rohan, or Neha on the left to inspect WhatsApp/Gmail chats and open or reply to their project.',
    tip_clients: 'Directory of clients in your studio. Click any client to jump straight to their briefs and clarity status.',
    tip_policy: 'Rules that keep AI safe: approval required before sending emails, daily send limits, and automatic phone/email masking.',
    tip_security: 'Check live Groq AI + Gmail status, connect Gmail OAuth if configured, or reset demo data cleanly.',
  },

  hi: {
    workspace: 'कार्यक्षेत्र',
    settings: 'सेटिंग्स',
    navNewBrief: 'नया ब्रीफ',
    navDashboard: 'डैशबोर्ड',
    navProject: 'वर्तमान प्रोजेक्ट',
    navInbox: 'इनबॉक्स',
    navClients: 'क्लाइंट्स',
    navPolicy: 'पॉलिसी और सुरक्षा',
    navSecurity: 'कनेक्शन और सुरक्षा',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    openApp: 'ऐप खोलें',
    light: 'लाइट',
    dark: 'डार्क',
    resetDemo: 'डेमो रीसेट',
    guestId: 'गेस्ट आईडी',
    notSignedIn: 'साइन इन नहीं',
    unlockedHint: 'सब कुछ अनलॉक है',
    guestAccessHint: 'समीक्षा, प्रश्न और उत्तर',

    howItWorks: 'कैसे काम करता है',
    architecture: 'आर्किटेक्चर',
    highlights: 'खासियतें',
    heroPill: 'फ्रीलांसरों और छोटे स्टूडियो के लिए',
    heroTitle1: 'क्लाइंट के ब्रीफ का',
    heroTitle2: 'अंदाज़ा न लगाएं।',
    heroLede:
      'मैसेज पेस्ट करें। BriefReady दिखाता है क्लाइंट ने क्या साफ कहा, क्या अधूरा है और कोट भेजने से पहले कौन-से सटीक सवाल पूछने हैं।',
    quoteBeforePrefix: '“क्या आप मेरे सैलून के लिए ',
    quoteModern: 'आधुनिक',
    quoteBeforeMid: ' वेबसाइट बना सकते हैं? मुझे यह ',
    quoteQuickly: 'जल्दी',
    quoteAfter: '“पाँच पेज, ऑनलाइन बुकिंग, 1 मार्च तक लाइव। यह रहा मेरा कोट।”',
    flowTitle: 'उलझे चैट से साइन किए गए ब्रीफ तक।',
    flowTag: 'वर्कफ़्लो · 5 चरण',
    flowLead: 'एक स्पष्ट प्रक्रिया। न कोई छूटा सवाल, न मुफ्त का स्कोप क्रीप।',
    archTitle: 'सिस्टम AI को सटीक कैसे रखता है।',
    archTag: 'आर्किटेक्चर · 4 परतें',
    archLead: 'AI केवल कोट सुझाता है; असली कोड हर सबूत, गेट और प्रॉम्प्ट-इंजेक्शन को वेरिफाई करता है।',
    wowTitle: 'पहली क्लिक में असरदार अनुभव।',
    wowTag: 'प्रोटोटाइप हाइलाइट्स',
    wowLead: 'हर सुविधा लाइव चलती है: AI विश्लेषण, सटीक एविडेंस लॉक, कोट गारड्रेल्स और तुरंत स्कोप सुरक्षा।',
    ctaTitle: 'एक असली ब्रीफ आज़माएँ।',
    ctaLede: 'कोई मैसेज पेस्ट करें या नीचे के 3 डेमो सैंपल में से एक चुनें।',
    flowSteps: [
      { title: 'मैसेज पेस्ट करें', line: 'WhatsApp या ईमेल टेक्स्ट डालें। नंबर/ईमेल अपने-आप मास्क होते हैं।' },
      { title: '12 बिंदु जांचें', line: 'स्पष्ट, अस्पष्ट और छूटे हुए बिंदु तुरंत देखें।' },
      { title: 'सवाल भेजें', line: 'सिर्फ ज़रूरी सवालों का एक छोटा मैसेज तैयार करें।' },
      { title: 'जवाब जोड़ें', line: 'क्लाइंट के जवाब अपने-आप खाली बिंदुओं को भरते हैं।' },
      { title: 'लॉक और स्कोप गार्ड', line: 'ब्रीफ लॉक करें और बाद के अतिरिक्त काम पर प्राइस विकल्प बनाएं।' },
    ],
    wowCards: [
      { badge: 'लाइव पाइपलाइन', title: '60 सेकंड में चैट से प्रपोज़ल', line: 'मैसेज पेस्ट करें, गैप भरें, प्रपोज़ल PDF बनाएं और इनवॉइस में बदलें।', tag: 'एंड-टू-एंड' },
      { badge: 'सत्यापित', title: 'एविडेंस लॉक', line: 'हर निर्णय क्लाइंट के असली शब्दों से जुड़ा होता है—कोई मनगढ़ंत अनुमान नहीं।', tag: 'जीरो गेसवर्क' },
      { badge: 'स्कोप सुरक्षा', title: 'तुरंत स्कोप गार्ड', line: 'बीच प्रोजेक्ट में "एक और फ़ीचर" जैसी मांग पकड़ता है और कीमत के विकल्प बनाता है।', tag: 'मार्जिन बचाएं' },
      { badge: 'सुरक्षा', title: 'PII मास्किंग व इंजेक्शन रोक', line: 'AI कॉल से पहले फ़ोन/ईमेल छुपाता है और छिपे जेलब्रेक रोकता है।', tag: 'Bakery आज़माएँ' },
      { badge: 'रेवेन्यू', title: 'स्मार्ट प्रपोज़ल और माइलस्टोन', line: 'कन्फर्म स्कोप से घंटे की दर पर अनुमान और PDF प्रपोज़ल तैयार करता है।', tag: 'PDF तैयार' },
      { badge: 'बिलिंग', title: 'माइलस्टोन इनवॉइस + Gmail', line: 'स्वीकृत काम से तुरंत इनवॉइस और Gmail ड्राफ्ट सिंक करें।', tag: 'डेमो इनबिल्ट' },
    ],

    trySample: 'सैंपल चुनें:',
    sampleSalon: 'सैलून (WhatsApp)',
    sampleGym: 'जिम (Gmail)',
    sampleBakery: 'बेकरी (इंजेक्शन टेस्ट)',
    clientMsgLabel: 'क्लाइंट का मैसेज',
    clientMsgPlaceholder: 'यहाँ क्लाइंट का मैसेज पेस्ट करें...',
    enterHint: 'चलाने के लिए Enter दबाएँ · नई लाइन के लिए Shift+Enter',
    analyseBtn: 'ब्रीफ जांचें',
    analysingBtn: 'जांच हो रही है...',
    clientNameLabel: 'क्लाइंट का नाम',
    businessLabel: 'बिज़नेस',
    channelLabel: 'चैनल',

    tabReview: 'समीक्षा',
    tabAsk: 'सवाल पूछें',
    tabReplies: 'जवाब',
    tabScope: 'स्कोप जांच',
    tabBrief: 'ब्रीफ',
    tabProposal: 'प्रपोज़ल',
    tabInvoice: 'इनवॉइस',
    tabHistory: 'इतिहास',
    lockedSuffix: 'लॉक',
    prefillReadyHint: 'डेमो मैसेज पहले से भरा है — टेस्ट करने के लिए बस Enter दबाएँ या बटन क्लिक करें।',
    enterRunHint: 'सबमिट करने के लिए Enter दबाएँ · नई लाइन के लिए Shift+Enter',

    newBriefTitle: 'नया ब्रीफ',
    newBriefSub: 'WhatsApp या ईमेल का मैसेज पेस्ट करें और देखें क्या स्पष्ट है और क्या छूटा है।',
    dashboardTitle: 'डैशबोर्ड',
    dashboardHero:
      'सभी क्लाइंट्स को एक जगह मैनेज करें — हर प्रोजेक्ट की स्पष्टता, क्लाइंट जवाब, अप्रूवल और स्कोप बदलाव एक नज़र में देखें।',
    inboxTitle: 'इनबॉक्स',
    inboxSub: 'सिम्युलेटेड Gmail और WhatsApp चैट्स। कोई थ्रेड चुनें और उसे प्रोजेक्ट ब्रीफ में बदलें।',
    clientsTitle: 'क्लाइंट्स',
    clientsSub: 'आपके वर्कस्पेस के सभी क्लाइंट्स, सक्रिय ब्रीफ और तेज़ लिंक।',
    policyTitle: 'पॉलिसी और सुरक्षा नियम',
    policySub: 'अप्रूवल नियम, दैनिक मैसेज सीमा और फ़ोन/ईमेल मास्किंग नियंत्रण।',
    securityTitle: 'कनेक्शन और सुरक्षा',
    securitySub: 'AI इंजन की स्थिति, Gmail कनेक्शन और डेमो रीसेट यहाँ देखें।',

    tipTitle: 'इस सेक्शन में क्या करें',
    tip_review: 'बाईं ओर क्लाइंट का मूल मैसेज है और दाईं ओर 12 चेकलिस्ट बिंदु (हरा = साफ, पीला = अस्पष्ट, लाल = अधूरा)। किसी भी बिंदु पर क्लिक करके संपादित या कन्फर्म करें।',
    tip_ask: 'सिर्फ अधूरे सवालों की तैयार सूची। मैसेज कॉपी करें या भेजने के लिए ड्राफ्ट/अप्रूव करें।',
    tip_replies: 'क्लाइंट का जवाब यहाँ डालें (डेमो के लिए पहले से भरा है — बस Enter दबाएँ!)। सिस्टम अपने-आप छूटे हुए बिंदु भर देता है।',
    tip_scope: 'जांचें कि क्लाइंट का नया मैसेज तय स्कोप से बाहर अतिरिक्त काम तो नहीं मांग रहा (डेमो में पहले से भरा है — Enter दबाकर टेस्ट करें)।',
    tip_brief: 'कन्फर्म निर्णयों और एक्सक्लूज़न का एक-पेज सारांश। बिंदु पूरे होने पर यहाँ से ब्रीफ लॉक करें।',
    tip_proposal: 'प्रति घंटा दर और कन्फर्म स्कोप के आधार पर प्रोजेक्ट कीमत निकालें और ग्राहक-रेडी PDF प्रपोज़ल डाउनलोड करें।',
    tip_invoice: 'प्रपोज़ल से सीधे माइलस्टोन इनवॉइस बनाएं और ईमेल ड्राफ्ट या PDF तैयार करें।',
    tip_history: 'इस प्रोजेक्ट के हर मैसेज, AI विश्लेषण, कन्फर्मेशन और स्कोप बदलाव की पूरी टाइमलाइन देखें।',
    tip_newBrief: 'ऊपर Salon या Gym सैंपल चुनें और Enter दबाएँ — तुरंत पूरा ब्रीफ विश्लेषण खुल जाएगा।',
    tip_dashboard: 'सभी क्लाइंट प्रोजेक्ट, तैयार स्कोर, पेंडिंग जवाब और PDF कोट एक्सपोर्ट यहाँ से देखें।',
    tip_inbox: 'बाईं ओर Priya, Rohan या Neha चुनें और उनकी चैट से प्रोजेक्ट खोलें या जवाब भेजें।',
    tip_clients: 'स्टूडियो के सभी क्लाइंट्स की सूची। किसी भी क्लाइंट पर क्लिक कर सीधे उसका ब्रीफ खोलें।',
    tip_policy: 'सुरक्षा सेटिंग्स: बिना अप्रूवल कोई मेल न जाए, दैनिक सीमा और ऑटो-मास्किंग।',
    tip_security: 'लाइव Groq AI और Gmail कनेक्शन की स्थिति देखें या डेमो डेटा रीसेट करें।',
  },

  mr: {
    workspace: 'वर्कस्पेस',
    settings: 'सेटिंग्ज',
    navNewBrief: 'नवीन ब्रीफ',
    navDashboard: 'डॅशबोर्ड',
    navProject: 'सध्याचा प्रोजेक्ट',
    navInbox: 'इनबॉक्स',
    navClients: 'क्लायंट्स',
    navPolicy: 'धोरण आणि नियम',
    navSecurity: 'कनेक्शन आणि सुरक्षा',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    openApp: 'अ‍ॅप उघडा',
    light: 'लाईट',
    dark: 'डार्क',
    resetDemo: 'डेमो रीसेट',
    guestId: 'गेस्ट आयडी',
    notSignedIn: 'साइन इन नाही',
    unlockedHint: 'सर्व काही अनलॉक आहे',
    guestAccessHint: 'तपासणी, प्रश्न आणि उत्तरे',

    howItWorks: 'कसे चालते',
    architecture: 'रचना',
    highlights: 'वैशिष्ट्ये',
    heroPill: 'फ्रीलांसर्स आणि छोट्या स्टुडिओसाठी',
    heroTitle1: 'क्लायंटच्या ब्रीफचा',
    heroTitle2: 'अंदाज लावू नका.',
    heroLede:
      'मेसेज पेस्ट करा. BriefReady लगेच दाखवते क्लायंटने काय स्पष्ट सांगितले, काय अपूर्ण आहे आणि कोट पाठवण्याआधी नेमके कोणते प्रश्न विचारावेत.',
    quoteBeforePrefix: '“माझ्या सलूनसाठी ',
    quoteModern: 'आधुनिक',
    quoteBeforeMid: ' वेबसाइट बनवून मिळेल का? मला ती ',
    quoteQuickly: 'लवकर',
    quoteAfter: '“पाच पाने, ऑनलाइन बुकिंग, १ मार्चपर्यंत लाईव्ह. हा माझा कोट.”',
    flowTitle: 'गोंधळलेल्या चॅटपासून पक्क्या ब्रीफपर्यंत.',
    flowTag: 'वर्कफ्लो · ५ टप्पे',
    flowLead: 'एक स्पष्ट प्रक्रिया. कोणताही प्रश्न सुटणार नाही आणि फुकटचा एक्स्ट्रा काम वाढणार नाही.',
    archTitle: 'सिस्टम AI ला अचूक कसे ठेवते.',
    archTag: 'आर्किटेक्चर · ४ स्तर',
    archLead: 'AI फक्त सुचवते; प्रत्यक्ष कोड प्रत्येक पुरावा, नियम आणि प्रॉम्प्ट-इंजेक्शन तपासतो.',
    wowTitle: 'पहिल्या क्लिकमध्येच प्रभावी अनुभव.',
    wowTag: 'प्रोटोटाइप वैशिष्ट्ये',
    wowLead: 'प्रत्येक गोष्ट लाईव्ह चालते: AI विश्लेषण, पुरावा लॉक, कोट नियम आणि झटपट स्कोप सुरक्षा.',
    ctaTitle: 'एक खरा ब्रीफ तपासा.',
    ctaLede: 'मेसेज पेस्ट करा किंवा तीनपैकी एक डेमो सॅम्पल निवडा.',
    flowSteps: [
      { title: 'मेसेज पेस्ट करा', line: 'WhatsApp किंवा ईमेल मजकूर टाका. संपर्क आपोआप लपवले जातात.' },
      { title: '१२ मुद्दे तपासा', line: 'स्पष्ट, अस्पष्ट आणि राहिलेले मुद्दे एका नजरेत पहा.' },
      { title: 'प्रश्न पाठवा', line: 'फक्त आवश्यक प्रश्नांचा नेमका मेसेज तयार करा.' },
      { title: 'उत्तर जोडा', line: 'क्लायंटच्या उत्तरावरून रिकामे मुद्दे आपोआप भरतात.' },
      { title: 'ब्रीफ लॉक आणि स्कोप गार्ड', line: 'ब्रीफ लॉक करा आणि नंतरच्या अतिरिक्त कामावर किंमत पर्याय द्या.' },
    ],
    wowCards: [
      { badge: 'लाईव्ह पाइपलाइन', title: '६० सेकंदात चॅटपासून प्रपोजल', line: 'मेसेज पेस्ट करा, शंका विचारा, प्रपोजल PDF आणि इनव्हॉइस तयार करा.', tag: 'संपूर्ण फ्लो' },
      { badge: 'पडताळलेले', title: 'एव्हिडन्स लॉक', line: 'प्रत्येक मुद्दा क्लायंटच्या खऱ्या शब्दांशी जोडलेला — अंदाज नाही.', tag: 'अचूक पुरावा' },
      { badge: 'स्कोप सुरक्षा', title: 'झटपट स्कोप गार्ड', line: 'प्रोजेक्टमध्ये "अजून एक फीचर" अशी मागणी ओळखून योग्य दराचे पर्याय देते.', tag: 'नफा वाचवा' },
      { badge: 'सुरक्षा', title: 'PII मास्किंग आणि इंजेक्शन रोख', line: 'AI कॉलपूर्वी नंबर/ईमेल लपवते आणि लपवलेले हॅकिंग आदेश अडवते.', tag: 'Bakery तपासा' },
      { badge: 'उत्पन्न', title: 'स्मार्ट प्रपोजल आणि टप्पे', line: 'ठरलेल्या कामाचे तासाप्रमाणे बजेट काढून PDF प्रपोजल तयार करते.', tag: 'PDF तयार' },
      { badge: 'बिलिंग', title: 'टप्प्यानुसार इनव्हॉइस + Gmail', line: 'मंजूर कामावरून थेट इनव्हॉइस आणि Gmail ड्राफ्ट तयार करा.', tag: 'डेमो समाविष्ट' },
    ],

    trySample: 'सॅम्पल निवडा:',
    sampleSalon: 'सलून (WhatsApp)',
    sampleGym: 'जिम (Gmail)',
    sampleBakery: 'बेकरी (इंजेक्शन चाचणी)',
    clientMsgLabel: 'क्लायंटचा मेसेज',
    clientMsgPlaceholder: 'क्लायंटचा मेसेज येथे पेस्ट करा...',
    enterHint: 'चलाविण्यासाठी Enter दाबा · नवीन ओळीसाठी Shift+Enter',
    analyseBtn: 'ब्रीफ तपासा',
    analysingBtn: 'तपासणी सुरू आहे...',
    clientNameLabel: 'क्लायंटचे नाव',
    businessLabel: 'व्यवसाय',
    channelLabel: 'माध्यम',

    tabReview: 'तपासणी',
    tabAsk: 'प्रश्न विचारा',
    tabReplies: 'उत्तरे',
    tabScope: 'स्कोप तपासणी',
    tabBrief: 'ब्रीफ',
    tabProposal: 'प्रपोजल',
    tabInvoice: 'इनव्हॉइस',
    tabHistory: 'इतिहास',
    lockedSuffix: 'लॉक',
    prefillReadyHint: 'डेमो मेसेज आधीच भरलेला आहे — चाचणीसाठी फक्त Enter दाबा किंवा बटण क्लिक करा.',
    enterRunHint: 'सबमिट करण्यासाठी Enter दाबा · नवीन ओळीसाठी Shift+Enter',

    newBriefTitle: 'नवीन ब्रीफ',
    newBriefSub: 'WhatsApp किंवा ईमेलचा मेसेज पेस्ट करा आणि काय स्पष्ट आहे व काय अपूर्ण आहे ते पहा.',
    dashboardTitle: 'डॅशबोर्ड',
    dashboardHero:
      'सर्व क्लायंट्स एकाच ठिकाणी सांभाळा — प्रत्येक प्रोजेक्टची स्पष्टता, क्लायंटची उत्तरे, मंजुरी आणि स्कोप बदल येथे पहा.',
    inboxTitle: 'इनबॉक्स',
    inboxSub: 'डेमो Gmail आणि WhatsApp संवाद. कोणताही मेसेज निवडा आणि ब्रीफमध्ये रूपांतरित करा.',
    clientsTitle: 'क्लायंट्स',
    clientsSub: 'तुमच्या स्टुडिओतील सर्व क्लायंट्स, सक्रिय प्रोजेक्ट्स आणि झटपट लिंक.',
    policyTitle: 'धोरण आणि सुरक्षा नियम',
    policySub: 'मंजुरी नियम, दैनिक मेसेज मर्यादा आणि संपर्क क्रमांक/ईमेल मास्किंग नियंत्रण.',
    securityTitle: 'कनेक्शन आणि सुरक्षा',
    securitySub: 'AI इंजिन स्थिती, Gmail कनेक्शन आणि डेमो रीसेट येथे पहा.',

    tipTitle: 'या विभागात काय करावे',
    tip_review: 'डावीकडे मूळ मेसेज व हायलाइट केलेले शब्द आहेत; उजवीकडे १२ तपासणी मुद्दे (हिरवा = स्पष्ट, पिवळा = अस्पष्ट, लाल = अपूर्ण). कोणत्याही मुद्द्यावर क्लिक करून बदला किंवा कन्फर्म करा.',
    tip_ask: 'फक्त अपूर्ण राहिलेल्या मुद्द्यांचे तयार प्रश्न. मेसेज कॉपी करा किंवा पाठवण्यासाठी ड्राफ्ट/मंजूर करा.',
    tip_replies: 'क्लायंटचे उत्तर येथे टाका (डेमोसाठी आधीच भरलेले आहे — फक्त Enter दाबा!). सिस्टम आपोआप राहिलेले मुद्दे अपडेट करते.',
    tip_scope: 'क्लायंटचा नवीन मेसेज ठरलेल्या स्कोपबाहेर एक्स्ट्रा काम मागत आहे का ते तपासा (डेमोमध्ये आधीच भरलेले आहे — Enter दाबून पहा).',
    tip_brief: 'मंजूर झालेले सर्व निर्णय आणि वगळलेल्या गोष्टींचा एक-पानी सारांश. पुरेसे मुद्दे स्पष्ट झाल्यावर येथून ब्रीफ लॉक करा.',
    tip_proposal: 'ताशी दर आणि ठरलेल्या स्कोपवरून प्रोजेक्टचा खर्च मोजा आणि क्लायंट-रेडी PDF प्रपोजल डाउनलोड करा.',
    tip_invoice: 'प्रपोजलवरून थेट टप्प्यानुसार इनव्हॉइस तयार करा आणि ईमेल ड्राफ्ट किंवा PDF बनवा.',
    tip_history: 'या प्रोजेक्टवरील प्रत्येक मेसेज, AI तपासणी, मंजुरी आणि स्कोप बदलाची संपूर्ण नोंद येथे दिसेल.',
    tip_newBrief: 'वरचे Salon किंवा Gym सॅम्पल निवडा आणि Enter दाबा — लगेच संपूर्ण ब्रीफ विश्लेषण तयार होईल.',
    tip_dashboard: 'तुमचे कंट्रोल सेंटर: सर्व प्रोजेक्ट्स, क्लॅरिटी स्कोर, पेंडिंग उत्तरे आणि PDF कोट एक्सपोर्ट येथे उपलब्ध आहेत.',
    tip_inbox: 'डावीकडील Priya, Rohan किंवा Neha निवडा आणि त्यांच्या चॅटवरून प्रोजेक्ट उघडा किंवा उत्तर द्या.',
    tip_clients: 'सर्व क्लायंट्सची यादी. कोणत्याही क्लायंटवर क्लिक करून थेट त्याचे प्रोजेक्ट पहा.',
    tip_policy: 'सुरक्षा नियम: मंजुरीशिवाय ईमेल न जाणे, दैनिक मर्यादा आणि ऑटो-मास्किंग.',
    tip_security: 'लाईव्ह Groq AI आणि Gmail स्थिती तपासा किंवा डेमो डेटा रीसेट करा.',
  },
};

export function getDict(lang: Lang): Dict {
  return TRANSLATIONS[lang] ?? TRANSLATIONS.en;
}

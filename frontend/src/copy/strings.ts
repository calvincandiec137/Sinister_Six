export const DEMO_CLOCK_DISPLAY = '10 Dec 2026, 14:00 IST';
export const DEMO_CLOCK_HHMM = '14:00';
export const DEMO_TODAY_KEY = '2026-12-10';
export const DEMO_TIME_SHORT = '10 Dec 14:00';

export const STRINGS = {
  topStrip: 'Briefs, drafts and approvals are saved on the server. Gmail can be connected for reviewed in-app replies; WhatsApp and sample conversations remain simulated.',
  killSwitchBanner: 'All messaging is paused. Reading and sending are turned off.',
  storageWarning: 'Browser storage is blocked. Changes stay in memory for this tab only.',
  appName: 'BriefReady',
  questionGreeting: 'Hi, a few quick questions so I can quote correctly. Please answer by number:',
  questionClosing: 'Thank you!',
  injectionBanner: 'This text looks like it contains instructions. They were ignored.',
  home: {
    title: 'Turn a vague message into a clear brief',
    subtitle: 'Pick a client message. We show what is missing and what to ask.',
    trySalon: 'Try the salon example',
    pickInbox: 'Pick from inbox',
    pasteBtn: 'Paste a message',
    analyseBtn: 'Analyse message',
  },
  review: {
    title: 'Review brief',
    subtitle: 'Check what is confirmed, ask what is missing, and update from the reply.',
  },
  inbox: {
    title: 'Inbox',
    subtitle: 'Read client messages, analyse requests, and send approved replies.',
  },
  clients: {
    title: 'Clients',
    subtitle: 'View past and active clients, brief versions, and notes.',
  },
  policy: {
    title: 'Policy and guardrails',
    subtitle: 'Control what can be read, drafted, and sent, and test messages before saving.',
  },
  security: {
    title: 'Connections and security',
    subtitle: 'Connect Gmail, review messaging controls, and inspect privacy masking and the audit log.',
  },
} as const;

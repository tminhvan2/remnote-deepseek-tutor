export type Mode = 'Socratic Tutor' | 'Explain' | 'Active Recall' | 'Quiz' | 'Vocabulary Tutor';
export const MODES: Mode[] = [
  'Socratic Tutor',
  'Explain',
  'Active Recall',
  'Quiz',
  'Vocabulary Tutor',
];
export interface Settings {
  proxyUrl: string;
  model: string;
  language: string;
  difficulty: string;
  contextLimit: number;
  inputRate: number;
  outputRate: number;
}
export const DEFAULT_SETTINGS: Settings = {
  proxyUrl: 'http://127.0.0.1:8787',
  model: 'deepseek-flash',
  language: 'Tiếng Việt',
  difficulty: 'Adaptive',
  contextLimit: 10000,
  inputRate: 0.3,
  outputRate: 1.2,
};
export interface SourceLine {
  id: string;
  text: string;
  back: string;
  depth: number;
}
export interface Context {
  documentId: string;
  title: string;
  text: string;
  lines: SourceLine[];
  selected: boolean;
  truncated: boolean;
  words: string[];
}
export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  action?: string;
}
export interface Usage {
  input: number;
  output: number;
  estimated: boolean;
  cost: number;
}
export interface Attempt {
  questionId: string;
  word: string;
  score: number;
  at: number;
}
export interface CardDraft {
  id: string;
  front: string;
  back: string;
  selected: boolean;
  createdId?: string;
  error?: string;
}
export interface Session {
  messages: Message[];
  attempts: Attempt[];
  usage: Usage;
  mode: Mode;
  questionId?: string;
  question?: string;
  questionAnswered?: boolean;
  word: string;
  drafts: CardDraft[];
  containerId?: string;
}
export const newSession = (): Session => ({
  messages: [],
  attempts: [],
  usage: { input: 0, output: 0, cost: 0, estimated: false },
  mode: 'Vocabulary Tutor',
  word: '',
  drafts: [],
});
export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export interface TutorBridge {
  preview: boolean;
  currentDocumentId(): Promise<string | undefined>;
  loadContext(limit: number, selection: boolean): Promise<Context>;
  loadSession(id: string): Promise<Session | undefined>;
  saveSession(id: string, value: Session): Promise<void>;
  loadSettings(): Promise<Settings>;
  saveSettings(value: Settings): Promise<void>;
  getToken(): Promise<string>;
  setToken(value: string): Promise<void>;
  createCards(
    context: Context,
    session: Session,
    update: (s: Session) => Promise<void>
  ): Promise<Session>;
}

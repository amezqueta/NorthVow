/** What the person chooses about the app. It belongs to this machine, not to the project. */
export interface Settings {
	/** Code of the language the AI talks in. null: the one the person writes in. */
	language: string | null;
}

/** name goes in the prompts; label is what the person reads. */
export const LANGUAGES = [
	{ code: 'en', name: 'English', label: 'English' },
	{ code: 'es', name: 'Spanish', label: 'Español' },
	{ code: 'ca', name: 'Catalan', label: 'Català' },
	{ code: 'gl', name: 'Galician', label: 'Galego' },
	{ code: 'eu', name: 'Basque', label: 'Euskara' },
	{ code: 'pt', name: 'Portuguese', label: 'Português' },
	{ code: 'fr', name: 'French', label: 'Français' },
	{ code: 'it', name: 'Italian', label: 'Italiano' },
	{ code: 'de', name: 'German', label: 'Deutsch' },
	{ code: 'nl', name: 'Dutch', label: 'Nederlands' },
	{ code: 'pl', name: 'Polish', label: 'Polski' },
	{ code: 'uk', name: 'Ukrainian', label: 'Українська' },
	{ code: 'ru', name: 'Russian', label: 'Русский' },
	{ code: 'tr', name: 'Turkish', label: 'Türkçe' },
	{ code: 'ar', name: 'Arabic', label: 'العربية' },
	{ code: 'hi', name: 'Hindi', label: 'हिन्दी' },
	{ code: 'zh', name: 'Chinese', label: '中文' },
	{ code: 'ja', name: 'Japanese', label: '日本語' },
	{ code: 'ko', name: 'Korean', label: '한국어' }
];

export const languageName = (code: string | null) => LANGUAGES.find((l) => l.code === code)?.name ?? null;

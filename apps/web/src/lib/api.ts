import type { Language, TutorFeedback } from '../features/practice/types'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

const INPUT_MESSAGES = {
  empty_input: 'Enter an English word or sentence.',
  repeated_input: 'Please enter an English word or sentence instead of repeated characters.',
  numbers_or_symbols_only: 'Enter an English word or sentence, not only numbers or symbols.',
  unintelligible_input: "That doesn't look like a meaningful English word or sentence.",
  english_input_required: 'This practice mode expects English. Please enter an English word or sentence.',
  context_needed: 'Add a short English sentence around this word so I can understand it.',
}

export class PracticeInputError extends Error {
  constructor(readonly code: keyof typeof INPUT_MESSAGES, readonly localizedMessage?: string, readonly language?: string) {
    super(INPUT_MESSAGES[code])
    this.name = 'PracticeInputError'
  }
}

async function request(path: string, options: RequestInit, signal?: AbortSignal, explanationLanguage?: string): Promise<unknown> {
  const controller = new AbortController()
  let timedOut = false
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) controller.abort()
  const timer = window.setTimeout(() => { timedOut = true; controller.abort() }, 60000)
  try {
    const response = await fetch(`${API_BASE}${path}`, { ...options, signal: controller.signal })
    if (!response.ok) {
      if (response.status === 422 && path === '/api/tutor') {
        let data: unknown
        try { data = await response.json() } catch { /* Fall back to the safe status message. */ }
        const issue = isRecord(data) && Array.isArray(data.detail) ? data.detail[0] : undefined
        if (isRecord(issue) && typeof issue.code === 'string' && Object.hasOwn(INPUT_MESSAGES, issue.code)) {
          const localized = issue.explanation_language === explanationLanguage && typeof issue.localized_message === 'string' && issue.localized_message.trim() && issue.localized_message.length <= 1000 ? issue.localized_message : undefined
          throw new PracticeInputError(issue.code as keyof typeof INPUT_MESSAGES, localized, localized ? explanationLanguage : undefined)
        }
      }
      const messages: Record<number, string> = {
        422: 'Check your text and select one of the available explanation languages.',
        429: 'The tutor is busy. Please wait a moment before trying again.',
        502: 'The tutor could not return valid feedback. Please try again.',
        503: 'The tutor is unavailable. Check the backend configuration or try again later.',
        504: 'The tutor took too long. Please try again; your text has been kept.',
      }
      throw new Error(messages[response.status] || 'The request could not be completed. Please try again.')
    }
    return await response.json()
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
    if (timedOut) throw new Error('The request timed out. Your text has been kept; please try again.')
    if (error instanceof TypeError) throw new Error('Cannot reach the backend. Check that it is running and try again.')
    if (error instanceof SyntaxError) throw new Error('The backend returned an unreadable response. Please try again.')
    throw error
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function getLanguages(signal?: AbortSignal): Promise<Language[]> {
  const data = await request('/api/languages', {}, signal)
  if (!Array.isArray(data) || data.length === 0 || !data.every(item => isRecord(item)
    && ['id', 'english_name', 'native_name', 'script'].every(key => typeof item[key] === 'string' && item[key])
    && Array.isArray(item.supported_capabilities)
    && item.supported_capabilities.every((capability: unknown) => typeof capability === 'string'))
    || new Set(data.map(item => item.id)).size !== data.length) {
    throw new Error('The language list is unavailable or invalid. Please retry.')
  }
  return data as Language[]
}

export async function reviewText(text: string, language: string, signal?: AbortSignal): Promise<TutorFeedback> {
  const data = await request('/api/tutor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, explanation_language: language }),
  }, signal, language)
  if (!isRecord(data)
    || !['original_text', 'corrected_english', 'explanation', 'explanation_language', 'natural_english', 'tutor_reply_english'].every(key => typeof data[key] === 'string' && data[key])
    || typeof data.is_correct !== 'boolean' || !Array.isArray(data.mistakes)
    || !data.mistakes.every(item => isRecord(item) && ['original', 'corrected', 'explanation'].every(key => typeof item[key] === 'string'))
    || data.original_text !== text || data.explanation_language !== language
    || (data.is_correct && (data.mistakes.length !== 0 || data.corrected_english !== text))
    || (!data.is_correct && (data.mistakes.length === 0 || data.corrected_english === text))) {
    throw new Error('The backend returned inconsistent feedback. Please try again.')
  }
  return data as unknown as TutorFeedback
}

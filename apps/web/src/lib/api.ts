import type { DocumentJobStatus, DocumentParseResult, Language, Transcription, Translation, TutorFeedback } from '../features/practice/types'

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

async function request(path: string, options: RequestInit, signal?: AbortSignal, explanationLanguage?: string, binary = false): Promise<unknown> {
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
      if (path === '/api/transcriptions') {
        const transcriptionErrors: Record<number, string> = {
          400: 'The recording could not be read. Try recording a short English sentence again.',
          413: 'The recording is too large. Keep it under 10 MB.',
          415: 'This recording format is not supported. Try another browser.',
          422: 'The recording could not be uploaded. Please record it again.',
          429: 'Transcription is busy. Please wait before recording again.',
          502: 'The recording could not be transcribed. Please try again.',
          503: 'Transcription is unavailable right now. Please try again later.',
          504: 'Transcription took too long. Your typed text has been kept.',
        }
        throw new Error(transcriptionErrors[response.status] || 'Transcription failed. Your typed text has been kept.')
      }
      if (path === '/api/speech' || path === '/api/translations') {
        const tool = path === '/api/speech' ? 'Audio' : 'Translation'
        throw new Error(response.status === 422 ? `${tool} needs a supported English sentence within the displayed limit.`
          : response.status === 429 ? `${tool} is busy. Please wait and try again.`
          : response.status === 504 ? `${tool} took too long. Please try again.`
          : `${tool} is unavailable right now. Please try again.`)
      }
      if (path === '/api/documents' || path.startsWith('/api/documents/')) {
        const docErrors: Record<number, string> = {
          400: 'The uploaded document is empty.',
          403: 'This document session expired. Please upload the file again.',
          413: 'The document is too large. Keep it under 10 MB.',
          415: 'Unsupported file type. Upload a PDF, JPG, JPEG, or PNG.',
          422: 'Could not extract readable English text from this file (max 5 PDF pages).',
          429: 'Document AI is busy. Please wait and try again.',
          502: 'Document AI could not process this file. Please try again.',
          503: 'Document AI is unavailable right now. Please try again later.',
          504: 'Document processing took too long. Try a smaller file or fewer pages.',
        }
        throw new Error(docErrors[response.status] || 'Document processing failed. Your typed text has been kept.')
      }
      throw new Error(messages[response.status] || 'The request could not be completed. Please try again.')
    }
    if (binary) {
      if (!response.headers.get('Content-Type')?.startsWith('audio/wav')) throw new Error('Audio could not be read. Please try again.')
      const audio = await response.blob()
      if (!audio.size || audio.size > 8 * 1024 * 1024) throw new Error('Audio could not be read. Please try again.')
      return audio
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

export async function createSpeech(text: string, signal?: AbortSignal): Promise<Blob> {
  return await request('/api/speech', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
  }, signal, undefined, true) as Blob
}

export async function translateSentence(text: string, language: string, signal?: AbortSignal): Promise<Translation> {
  const data = await request('/api/translations', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, explanation_language: language }),
  }, signal)
  if (!isRecord(data) || data.original_text !== text || data.explanation_language !== language
    || typeof data.translated_text !== 'string' || !data.translated_text.trim()) {
    throw new Error('Translation did not match your sentence and selected language. Please try again.')
  }
  return data as unknown as Translation
}

export async function transcribeAudio(audio: Blob, filename: string, signal?: AbortSignal): Promise<Transcription> {
  if (!audio.size) throw new Error('The recording was empty. Please record again.')
  if (audio.size > 10 * 1024 * 1024) throw new Error('The recording is too large. Keep it under 10 MB.')
  const form = new FormData()
  form.append('file', audio, filename)
  // The browser supplies the multipart boundary; never set Content-Type here.
  const data = await request('/api/transcriptions', { method: 'POST', body: form }, signal)
  if (!isRecord(data) || typeof data.transcript !== 'string' || !data.transcript.trim()) {
    throw new Error('No speech was recognised. Please record a clear English sentence again.')
  }
  return { transcript: data.transcript }
}

const DOCUMENT_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png'])
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

function validDocumentPayload(data: unknown): data is Record<string, unknown> & {
  status: 'completed' | 'partially_completed'
  page_count: number
  extracted_text: string
  segments: string[]
} {
  return isRecord(data)
    && (data.status === 'completed' || data.status === 'partially_completed')
    && typeof data.page_count === 'number' && data.page_count >= 1
    && typeof data.extracted_text === 'string' && data.extracted_text.trim().length > 0
    && Array.isArray(data.segments) && data.segments.length > 0
    && data.segments.every((seg: unknown) => typeof seg === 'string' && seg.trim().length > 0)
}

export async function getDocumentJob(jobHandle: string, signal?: AbortSignal): Promise<DocumentJobStatus & { job_id?: string }> {
  const data = await request(`/api/documents/${encodeURIComponent(jobHandle)}`, {}, signal)
  if (!isRecord(data) || typeof data.status !== 'string') {
    throw new Error('Document AI returned an unreadable status. Please try again.')
  }
  const status = data.status
  if (!['pending', 'running', 'completed', 'partially_completed', 'failed', 'rejected'].includes(status)) {
    throw new Error('Document AI returned an unknown status. Please try again.')
  }
  return {
    status: status as DocumentJobStatus['status'],
    page_count: typeof data.page_count === 'number' ? data.page_count : null,
    extracted_text: typeof data.extracted_text === 'string' ? data.extracted_text : null,
    segments: Array.isArray(data.segments) ? data.segments.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0) : [],
  }
}

export async function parseDocument(
  file: File,
  signal?: AbortSignal,
  onStatus?: (status: 'uploading' | 'polling') => void,
  pollIntervalMs = 1000,
): Promise<DocumentParseResult> {
  const extMatch = /\.[^.]+$/.exec(file.name.toLowerCase())
  if (!extMatch || !DOCUMENT_EXTENSIONS.has(extMatch[0])) {
    throw new Error('Unsupported file type. Upload a PDF, JPG, JPEG, or PNG.')
  }
  if (!file.size) {
    throw new Error('The uploaded document is empty.')
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('The document is too large. Keep it under 10 MB.')
  }
  onStatus?.('uploading')
  const form = new FormData()
  form.append('file', file)
  const data = await request('/api/documents', { method: 'POST', body: form }, signal)
  if (validDocumentPayload(data)) {
    return {
      status: data.status,
      page_count: data.page_count,
      extracted_text: data.extracted_text,
      segments: data.segments,
    }
  }
  if (isRecord(data) && (data.status === 'pending' || data.status === 'running') && typeof data.job_id === 'string' && data.job_id) {
    const handle = data.job_id
    onStatus?.('polling')
    while (true) {
      await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) { reject(new DOMException('Request cancelled', 'AbortError')); return }
        const timer = window.setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, pollIntervalMs)
        const onAbort = () => { window.clearTimeout(timer); reject(new DOMException('Request cancelled', 'AbortError')) }
        signal?.addEventListener('abort', onAbort, { once: true })
      })
      const job = await getDocumentJob(handle, signal)
      if (job.status === 'completed' || job.status === 'partially_completed') {
        if (!job.extracted_text || !job.segments.length || !job.page_count) {
          throw new Error('No readable English text was found in this document.')
        }
        return {
          status: job.status,
          page_count: job.page_count,
          extracted_text: job.extracted_text,
          segments: job.segments,
        }
      }
      if (job.status === 'failed' || job.status === 'rejected') {
        throw new Error(job.status === 'rejected'
          ? 'Document AI rejected this file. Check the file format and try again.'
          : 'Document AI could not process this file. Please try again.')
      }
    }
  }
  throw new Error('No readable English text was found in this document.')
}

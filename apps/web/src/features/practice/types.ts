export interface Language {
  id: string
  english_name: string
  native_name: string
  script: string
  supported_capabilities: string[]
}

export interface TutorMistake {
  original: string
  corrected: string
  explanation: string
}

export interface TutorFeedback {
  original_text: string
  corrected_english: string
  is_correct: boolean
  mistakes: TutorMistake[]
  explanation: string
  explanation_language: string
  natural_english: string
  tutor_reply_english: string
}

export interface Translation {
  original_text: string
  translated_text: string
  explanation_language: string
}

export interface Transcription {
  transcript: string
}

export interface DocumentParseResult {
  status: 'completed' | 'partially_completed'
  page_count: number
  extracted_text: string
  segments: string[]
}

export interface DocumentJobStatus {
  status: 'pending' | 'running' | 'completed' | 'partially_completed' | 'failed' | 'rejected'
  page_count: number | null
  extracted_text: string | null
  segments: string[]
}

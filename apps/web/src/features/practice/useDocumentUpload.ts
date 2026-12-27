import { useEffect, useRef, useState } from 'react'
import { parseDocument } from '../../lib/api'
import type { DocumentParseResult } from './types'

export type DocumentUploadStatus = 'idle' | 'uploading' | 'polling' | 'ready' | 'error' | 'cancelled'

export interface DocumentUploadController {
  status: DocumentUploadStatus
  busy: boolean
  message: string
  result: DocumentParseResult | null
  selectedIndex: number
  draftText: string
  upload: (file: File) => Promise<void>
  selectSegment: (index: number) => void
  editDraft: (text: string) => void
  cancel: () => void
  reset: () => void
}

export function useDocumentUpload(): DocumentUploadController {
  const [status, setStatus] = useState<DocumentUploadStatus>('idle')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<DocumentParseResult | null>(null)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [draftText, setDraftText] = useState('')
  const activeRequest = useRef<AbortController | null>(null)

  useEffect(() => () => activeRequest.current?.abort(), [])

  async function upload(file: File) {
    if (activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    setStatus('uploading')
    setMessage('')
    setResult(null)
    setSelectedIndex(0)
    setDraftText('')
    try {
      const parsed = await parseDocument(file, controller.signal, stage => {
        if (!controller.signal.aborted) setStatus(stage)
      })
      if (!controller.signal.aborted) {
        setResult(parsed)
        setSelectedIndex(0)
        setDraftText(parsed.segments[0] ?? parsed.extracted_text.slice(0, 2000))
        setStatus('ready')
      }
    } catch (error) {
      if (controller.signal.aborted) return
      setStatus('error')
      setMessage(error instanceof Error ? error.message : 'Document processing failed. Please try again.')
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null
    }
  }

  function selectSegment(index: number) {
    if (!result || index < 0 || index >= result.segments.length) return
    setSelectedIndex(index)
    setDraftText(result.segments[index]!)
  }

  function cancel() {
    if (!activeRequest.current) return
    activeRequest.current.abort()
    activeRequest.current = null
    setStatus('cancelled')
    setMessage('Document upload cancelled. Your typed text has been kept.')
  }

  function reset() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setStatus('idle')
    setMessage('')
    setResult(null)
    setSelectedIndex(0)
    setDraftText('')
  }

  return {
    status,
    busy: status === 'uploading' || status === 'polling',
    message,
    result,
    selectedIndex,
    draftText,
    upload,
    selectSegment,
    editDraft: setDraftText,
    cancel,
    reset,
  }
}

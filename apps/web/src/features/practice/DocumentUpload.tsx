import { FileUp, LoaderCircle, X } from 'lucide-react'
import { useId, useRef } from 'react'
import { Button } from '../../components/Button'
import type { DocumentUploadController } from './useDocumentUpload'

interface Props {
  doc: DocumentUploadController
  disabled: boolean
  hasExistingText: boolean
  onConfirm: () => void
}

export function DocumentUpload({ doc, disabled, hasExistingText, onConfirm }: Props) {
  const id = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const waiting = doc.busy
  const statusCopy = doc.status === 'uploading'
    ? 'Uploading document…'
    : doc.status === 'polling'
      ? 'Extracting English text…'
      : doc.status === 'ready' && doc.result
        ? `${doc.result.page_count} ${doc.result.page_count === 1 ? 'page' : 'pages'} extracted. Choose a passage to practise.`
        : doc.status === 'cancelled'
          ? doc.message
          : ''

  return (
    <>
      <div className="document-controls">
        <input
          ref={fileInput}
          id={`${id}-file`}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          className="sr-only"
          aria-label="Upload PDF or image"
          disabled={disabled || waiting}
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void doc.upload(file)
          }}
        />
        <Button
          variant="secondary"
          className="document-upload-button"
          disabled={disabled || waiting}
          aria-describedby={`${id}-help`}
          onClick={() => fileInput.current?.click()}
        >
          {waiting ? <LoaderCircle className="practice-spinner" size={16} aria-hidden="true" /> : <FileUp size={16} aria-hidden="true" />}
          <span>{waiting ? 'Reading document…' : 'Upload PDF / image'}</span>
        </Button>
        {waiting && (
          <button className="voice-cancel" type="button" onClick={doc.cancel}>
            <X size={16} aria-hidden="true" /> Cancel upload
          </button>
        )}
      </div>
      <div className="document-details">
        <p id={`${id}-help`} className="voice-help">PDF, JPG, or PNG up to 10 MB (max 5 PDF pages). Sent to Sarvam Document AI for text extraction.</p>
        {statusCopy && <p role="status" aria-live="polite" className="voice-status">{statusCopy}</p>}
        {doc.status === 'error' && <p role="alert" className="voice-error">{doc.message} Your typed text has been kept.</p>}
        {doc.status === 'ready' && doc.result && (
          <div className="document-preview">
            <div className="document-preview-head">
              <span className="document-page-badge">
                {doc.result.page_count} {doc.result.page_count === 1 ? 'page' : 'pages'} · {doc.result.segments.length} {doc.result.segments.length === 1 ? 'passage' : 'passages'}
              </span>
              <Button variant="tertiary" onClick={doc.reset}>Discard document</Button>
            </div>
            {doc.result.segments.length > 1 && (
              <div className="document-segments" role="group" aria-label="Extracted passages">
                {doc.result.segments.map((segment, index) => (
                  <button
                    key={index}
                    type="button"
                    className={`document-segment-chip${doc.selectedIndex === index ? ' is-selected' : ''}`}
                    aria-pressed={doc.selectedIndex === index}
                    onClick={() => doc.selectSegment(index)}
                  >
                    <strong>Passage {index + 1}</strong>
                    <span>{segment.slice(0, 72)}{segment.length > 72 ? '…' : ''}</span>
                  </button>
                ))}
              </div>
            )}
            <label htmlFor={`${id}-passage`}>Review extracted English passage</label>
            <textarea
              id={`${id}-passage`}
              lang="en"
              rows={4}
              value={doc.draftText}
              onChange={event => doc.editDraft(event.target.value)}
              aria-describedby={`${id}-preview-help`}
            />
            <p id={`${id}-preview-help`} className="voice-help">
              {doc.draftText.length}/2000 characters. Edit or trim if needed before sending to the tutor.
            </p>
            <div className="voice-preview-actions">
              <Button
                disabled={disabled || !doc.draftText.trim() || doc.draftText.length > 2000}
                onClick={onConfirm}
              >
                {hasExistingText ? 'Replace existing text with passage' : 'Use passage'}
              </Button>
              <Button variant="tertiary" onClick={doc.reset}>Discard</Button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

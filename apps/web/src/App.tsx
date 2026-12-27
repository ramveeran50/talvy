import { LazyMotion, MotionConfig, domAnimation } from 'motion/react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Navigation } from './components/Navigation'
import { Hero } from './components/Hero'
import { Features } from './components/Features'
import { HowItWorks } from './components/HowItWorks'
import { Footer } from './components/Footer'
import { loadPracticePage, preloadPracticePage } from './features/practice/preload'

const PracticePage = lazy(loadPracticePage)

function PracticeRouteFallback() {
  const [showSkeleton, setShowSkeleton] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSkeleton(true), 300)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <>
      <Navigation />
      {showSkeleton && (
        <main className="practice-skeleton-shell" aria-label="Loading practice workspace" aria-busy="true">
          <div className="practice-skeleton-intro">
            <span className="practice-skeleton-bar practice-skeleton-eyebrow" aria-hidden="true" />
            <span className="practice-skeleton-bar practice-skeleton-title" aria-hidden="true" />
            <span className="practice-skeleton-bar practice-skeleton-subtitle" aria-hidden="true" />
          </div>
          <div className="practice-skeleton-grid">
            <div className="practice-skeleton-card">
              <div className="practice-skeleton-card-head"><span className="practice-skeleton-bar practice-skeleton-head-bar" aria-hidden="true" /></div>
              <div className="practice-skeleton-card-body">
                <span className="practice-skeleton-bar practice-skeleton-textarea" aria-hidden="true" />
                <span className="practice-skeleton-bar practice-skeleton-button" aria-hidden="true" />
              </div>
            </div>
            <div className="practice-skeleton-card">
              <div className="practice-skeleton-card-head"><span className="practice-skeleton-bar practice-skeleton-head-bar" aria-hidden="true" /></div>
              <div className="practice-skeleton-card-body">
                <span className="practice-skeleton-bar practice-skeleton-line" aria-hidden="true" />
                <span className="practice-skeleton-bar practice-skeleton-line practice-skeleton-short" aria-hidden="true" />
              </div>
            </div>
          </div>
        </main>
      )}
    </>
  )
}

function LandingPage() {
  useEffect(() => {
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(() => preloadPracticePage())
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(() => preloadPracticePage(), 0)
    return () => clearTimeout(id)
  }, [])
  return <><a className="skip-link" href="#main">Skip to content</a><Navigation /><main id="main"><Hero /><Features /><HowItWorks /></main><Footer /></>
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/practice"
              element={
                <Suspense fallback={<PracticeRouteFallback />}>
                  <PracticePage />
                </Suspense>
              }
            />
            <Route path="*" element={<main className="shell"><h1>Page not found</h1><a href="/">Back to Talvy</a></main>} />
          </Routes>
        </BrowserRouter>
      </LazyMotion>
    </MotionConfig>
  )
}

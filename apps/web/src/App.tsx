import { LazyMotion, MotionConfig, domAnimation } from 'motion/react'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Navigation } from './components/Navigation'
import { Hero } from './components/Hero'
import { Features } from './components/Features'
import { HowItWorks } from './components/HowItWorks'
import { Footer } from './components/Footer'

const PracticePage = lazy(() => import('./features/practice/PracticePage'))

function LandingPage() {
  return <><a className="skip-link" href="#main">Skip to content</a><Navigation /><main id="main"><Hero /><Features /><HowItWorks /></main><Footer /></>
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <BrowserRouter>
          <Suspense fallback={<p className="shell" role="status">Loading workspace…</p>}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/practice" element={<PracticePage />} />
              <Route path="*" element={<main className="shell"><h1>Page not found</h1><a href="/">Back to Talvy</a></main>} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </LazyMotion>
    </MotionConfig>
  )
}

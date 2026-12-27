import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it } from 'vitest'
import { Navigation } from './Navigation'

afterEach(cleanup)

it('preserves real home/practice destinations without inventing authenticated pages', () => {
  render(<MemoryRouter><Navigation /></MemoryRouter>)
  expect(screen.getByRole('link', { name: 'TALVY home' }).getAttribute('href')).toBe('/')
  expect(screen.getByRole('link', { name: /Practise English/ }).getAttribute('href')).toBe('/practice')
  const destinations = screen.getAllByRole('link').map(link => link.getAttribute('href'))
  expect(destinations.every(href => ['/', '/practice', '#experience', '#why-talvy', '#how-it-works'].includes(href!))).toBe(true)
})

it('opens the existing mobile menu and closes it after selecting a section', () => {
  render(<MemoryRouter><Navigation /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
  const menu = document.getElementById('mobile-navigation')!
  expect(screen.getByRole('button', { name: 'Close navigation' }).getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(within(menu).getByRole('link', { name: 'Why Talvy' }))
  expect(document.getElementById('mobile-navigation')).toBeNull()
  expect(screen.getByRole('button', { name: 'Open navigation' }).getAttribute('aria-expanded')).toBe('false')
})

it('closes the menu with Escape and returns focus to its trigger', () => {
  render(<MemoryRouter><Navigation /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(document.getElementById('mobile-navigation')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open navigation' }))
})

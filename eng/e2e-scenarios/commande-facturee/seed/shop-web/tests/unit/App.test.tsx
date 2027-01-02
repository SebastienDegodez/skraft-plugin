import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { App } from '../../src/app/App/App'

it('should name the shop', () => {
  render(<App />)

  expect(screen.getByRole('heading', { name: 'Shop' })).toBeInTheDocument()
})

import { useState } from 'react'

const texts = {
  en: { title: 'Welcome to the team', quoteFrom: 'From our Madrid office:' },
  fr: { title: 'Bienvenue dans l’équipe', quoteFrom: 'De notre bureau de Madrid :' },
}

export function WelcomePage() {
  const [language, setLanguage] = useState<keyof typeof texts>('en')

  return (
    <main>
      <h1>{texts[language].title}</h1>
      <p>{texts[language].quoteFrom}</p>
      <blockquote>Juntos llegamos más lejos</blockquote>
      <button type="button" onClick={() => setLanguage('en')}>
        English
      </button>
      <button type="button" onClick={() => setLanguage('fr')}>
        Français
      </button>
    </main>
  )
}

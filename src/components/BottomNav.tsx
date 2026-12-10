'use client'

import { useEffect, useState } from 'react'
import { Home, Music2, Heart, User, Trophy } from 'lucide-react'
import { Tab } from '@/app/page'

interface Props {
  activeTab: Tab
  onChangeTab: (tab: Tab) => void
}

const tabs = [
  { id: 'home' as Tab, label: 'Accolta', Icon: Home },
  { id: 'artists' as Tab, label: 'Artisti', Icon: Music2 },
  { id: 'top100' as Tab, label: 'Top 100', Icon: Trophy },
  { id: 'favorites' as Tab, label: 'Favuriti', Icon: Heart },
  { id: 'profile' as Tab, label: 'Prufilu', Icon: User },
]

// Champs qui ouvrent le clavier (on exclut cases à cocher, boutons, etc.)
const TEXT_TYPES = ['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date']
const isTextField = (el: Element | null) =>
  !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXT_TYPES.indexOf((el as HTMLInputElement).type) > -1))

export default function BottomNav({ activeTab, onChangeTab }: Props) {
  // Sur iPhone, une barre « fixe » remonte au-dessus du clavier quand on fait défiler la page :
  // on la masque tant que le clavier est ouvert.
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  useEffect(() => {
    const update = () => setKeyboardOpen(isTextField(document.activeElement))
    const onOut = () => setTimeout(update, 60)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', onOut)
    return () => {
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', onOut)
    }
  }, [])

  return (
    <nav className={`fixed bottom-0 left-0 right-0 bg-surface border-t border-border z-50 ${keyboardOpen ? 'hidden' : ''}`}>
      <div className="flex items-stretch max-w-lg mx-auto">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id
          return (
            <button
              key={id}
              onClick={() => onChangeTab(id)}
              className="flex-1 flex flex-col items-center gap-1 py-3 transition-all"
            >
              <div className={`relative ${active ? 'text-accent' : 'text-muted'}`}>
                {id === 'favorites' && active ? (
                  <Heart className="w-5 h-5" fill="currentColor" />
                ) : (
                  <Icon className="w-5 h-5" />
                )}
                {active && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent" />
                )}
              </div>
              <span className={`text-[10px] font-medium ${active ? 'text-accent' : 'text-muted'}`}>
                {label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

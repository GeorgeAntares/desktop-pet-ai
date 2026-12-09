import { useMemo } from 'react'
import type { HubTab } from '../shared/types'
import { ActionMenu } from './components/ActionMenu'
import { Hub } from './components/Hub'
import { Pet } from './components/Pet'
import { ResultBubble } from './components/ResultBubble'
import { useClickThrough } from './hooks/useClickThrough'
import { usePetSession } from './hooks/usePetSession'

const VALID_TABS: HubTab[] = ['models', 'prompts', 'history', 'preferences']

export function App() {
  const route = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    const view = params.get('view') === 'hub' ? 'hub' : 'pet'
    const rawTab = params.get('tab') as HubTab | null
    const tab: HubTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'models'
    return { view, tab }
  }, [])

  const isOverlay = route.view === 'pet'
  useClickThrough(isOverlay)
  const session = usePetSession(isOverlay)

  if (!isOverlay) {
    return <Hub initialTab={route.tab} />
  }

  return (
    <main className="stage">
      {session.bubble && (
        <ResultBubble
          bubble={session.bubble}
          onStop={session.stop}
          onCopy={session.copyResult}
          onRegenerate={() => void session.regenerate()}
          onTogglePin={session.togglePin}
          onSendChat={(q) => void session.sendChat(q)}
          onClose={session.closeBubble}
          onConfigure={() => session.openHub('models')}
        />
      )}

      {session.menuOpen && session.clip && (
        <ActionMenu
          clip={session.clip}
          prompts={session.prompts}
          autoHideSec={session.settings?.menuAutoHideSec ?? 10}
          onRun={(actionId) => void session.run(actionId)}
          onIgnore={session.ignore}
        />
      )}

      <Pet
        state={session.petState}
        skin={session.settings?.petSkin ?? 'neko'}
        clipboardEnabled={session.settings?.clipboardEnabled ?? true}
        onOpenChat={session.openChatBubble}
        onToggleClipboard={() => void session.toggleClipboard()}
        onOpenHub={session.openHub}
      />
    </main>
  )
}

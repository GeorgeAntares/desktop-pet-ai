import { useMemo } from 'react'
import type { HubTab } from '../shared/types'
import { ActionMenu } from './components/ActionMenu'
import { Hub } from './components/Hub'
import { Pet } from './components/Pet'
import { ResultBubble } from './components/ResultBubble'
import { SnipOverlay } from './components/SnipOverlay'
import { useClickThrough } from './hooks/useClickThrough'
import { usePetSession } from './hooks/usePetSession'
import { usePomodoro } from './hooks/usePomodoro'

const VALID_TABS: HubTab[] = ['models', 'prompts', 'history', 'preferences']

export function App() {
  const route = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    const rawView = params.get('view')
    const view: 'pet' | 'hub' | 'snip' =
      rawView === 'hub' ? 'hub' : rawView === 'snip' ? 'snip' : 'pet'
    const rawTab = params.get('tab') as HubTab | null
    const tab: HubTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'models'
    return { view, tab }
  }, [])

  const isOverlay = route.view === 'pet'
  useClickThrough(isOverlay)
  const session = usePetSession(isOverlay)
  const { pomodoro, startFocus, startBreak, togglePause, stopPomodoro } = usePomodoro(
    session.celebratePomodoro,
  )

  if (route.view === 'snip') {
    return <SnipOverlay />
  }

  if (route.view === 'hub') {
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
          onToggleStar={() => void session.toggleStar()}
          onSendChat={(q) => void session.sendChat(q)}
          onClose={session.closeBubble}
          onConfigure={() => session.openHub('models')}
        />
      )}

      {session.menuOpen && (session.clip || session.imageClip) && (
        <ActionMenu
          clip={session.clip}
          imageClip={session.imageClip}
          prompts={session.prompts}
          autoHideSec={session.settings?.menuAutoHideSec ?? 10}
          onRunText={(actionId) => void session.run(actionId)}
          onFormatJson={session.formatJson}
          onRunVision={(actionId) => void session.runVision(actionId)}
          onAskImage={session.openVisionAsk}
          onIgnore={session.ignore}
        />
      )}

      <Pet
        state={session.petState}
        skin={session.settings?.petSkin ?? 'neko'}
        scale={session.settings?.petScale ?? 'md'}
        clipboardEnabled={session.settings?.clipboardEnabled ?? true}
        pomodoro={pomodoro}
        externalToast={session.externalToast}
        onOpenChat={session.openChatBubble}
        onStartSnip={session.startSnip}
        onCycleSkin={() => void session.cycleSkin()}
        onToggleClipboard={() => void session.toggleClipboard()}
        onStartFocus={startFocus}
        onStartBreak={startBreak}
        onTogglePausePomodoro={togglePause}
        onStopPomodoro={stopPomodoro}
        onOpenHub={session.openHub}
      />
    </main>
  )
}

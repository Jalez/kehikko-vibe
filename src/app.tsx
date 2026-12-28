import { AgentTile, Cover, coverFor, useFocus, useHost, useServerStanding, useTileSize } from 'kehikot-module-protocol/client/react'
import { showIsNews, tileItemOf } from 'kehikot-module-protocol'
import { taskTarget } from 'kehikot-agent-kit/page/terminal-view'
import { useTaskHost } from 'kehikot-agent-kit/page/session-app'
import { useEffect, useMemo, useState } from 'react'
import type { Api, Standalone } from './api.ts'
import { sessionApp, type AgentTypes } from 'kehikot-agent-kit/page/session-app'
import type { Listing } from '../doors.ts'
import type { Command, Elsewhere, Notice } from '../live.ts'
import type { State } from '../program.ts'
import type { Context } from '../meter.ts'
import { ID, NOTICES } from '../ids.ts'
import { api as realApi } from './api.ts'
import * as places from './view/places.ts'
import { disconnectedLine } from './view/conversations.ts'
import { footerWords } from './view/footer.ts'
import { ContextLine } from './view/meter.tsx'
import { TerminalView, type Said } from './view/terminal-view.tsx'
import { Button } from '@/components/ui/button'

export { TRYING, type Hosted, type GoTo } from 'kehikot-agent-kit/page/session-app'
export { holdsActivity } from 'kehikot-agent-kit/page/sessions-core'

const NAME = 'Vibe'
const ICON = 'brand:mistralai'

export const { App: Framed, Sessions } = sessionApp<AgentTypes<Listing, State, Context, Elsewhere, Said, Command>, Notice>({
  id: ID, notices: NOTICES, name: NAME, icon: ICON, api: realApi,
  places, footer: footerWords, disconnectedLine,
  components: { Button, TerminalView, ContextLine, Cover, AgentTile, useTileSize },
  protocol: { useHost, useFocus, useServerStanding, coverFor, showIsNews, tileItemOf },
})

export function App() {
  const solo = useMemo(() => soloSession(typeof location === 'undefined' ? '' : location.search), [])
  return solo ? <Solo session={solo} /> : <Framed />
}

/** The conversation `/app?session=…` asks for, or null for the framed page. */
export function soloSession(search: string): string | null {
  const id = new URLSearchParams(search).get('session')?.trim() ?? ''
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : null
}

/**
 * One conversation, its terminal and nothing else. Where it is (its project and place) is the
 * server's to say (`/api/standalone`): a page framed in a dialog has no host's greeting to say it.
 * A greeting that does come gives the theme; nothing waits for one.
 */
export function Solo({ session, api = realApi }: { session: string; api?: Pick<Api, 'standalone'> }) {
  const { host, lander } = useTaskHost(useHost, ID, session)
  /* The greeting's project is looked in first (protocol 2.121.0): any conversation this module keeps, by its own id. */
  const projectPath = host.projectPath ?? null
  const [found, setFound] = useState<Standalone | string | null>(null)
  useEffect(() => {
    let live = true
    if (!api.standalone) {
      setFound('This page cannot show one conversation on its own.')
      return
    }
    api.standalone(session, projectPath).then(
      (value) => live && setFound(value),
      (error: unknown) => live && setFound(error instanceof Error ? error.message : String(error)),
    )
    return () => {
      live = false
    }
  }, [session, api, projectPath])
  if (found === null || typeof found === 'string') {
    return (
      <div className="flex h-full w-full items-center justify-center p-4 text-sm text-muted-foreground" data-solo={session}>
        {found ?? 'Opening the conversation…'}
      </div>
    )
  }
  return (
    <div className="h-full w-full" data-solo={session}>
      <TerminalView
        theme={host.theme}
        target={taskTarget(found, found.session)}
        shown
        lander={lander}
        onDrawn={host.ready}
      />
    </div>
  )
}

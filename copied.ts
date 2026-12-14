export async function answerAgain(
  method: string,
  path: string,
  query: URLSearchParams,
  body: Record<string, unknown> | null,
  ticket: string | null,
): Promise<Reply | null> {
  if (path === '/healthz') return ok({ ok: true, id: ID, version: VERSION, where: WHERE })

  if (path === '/mcp') {
    if (method !== 'POST') return bad('the MCP door takes POST', 405)
    if (!body || typeof body.method !== 'string') {
      return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'not a request' } } }
    }
    return mcp(body as Rpc, query.get('kehikot-place'))
  }

  /* The skills this module offers (protocol 2.5.0): each one's SKILL.md, as text. Public: it is
     what a host shows a person before they install it, and holds nothing of anybody's. */
  const skill = skillAt(path)
  if (skill) {
    if (method !== 'GET') return bad('this door takes GET', 405)
    return { status: 200, body: null, raw: { bytes: skill.text, type: 'text/markdown; charset=utf-8' } }
  }

  if (!path.startsWith('/api/')) return null

  /* Settings, for the host (protocol 2.15.0): before the page's ticket rule, which it keeps itself. */
  const said = await settings(method, path, query, body, ticket)
  if (said) return said

  /* A session's program saying what it is doing. Before the page's ticket is
     asked for, because it does not have one: see "One door is not the page's". */
  if (path === '/api/state') {
    if (method !== 'POST') return bad('this door takes POST', 405)
    /* `thread` is the conversation Codex says the hook is in: a session id, or nothing. */
    const thread = query.get('thread') ?? ''
    /* A subagent's thread and role, on SubagentStart and SubagentStop only (research.ts): checked again in `heard`. */
    const agent = query.get('agent')
    const took = theRuns().heard(
      query.get('session') ?? '',
      ticket,
      query.get('event') ?? '',
      PROGRAM.isId(thread) ? thread : null,
      agent ? { id: agent.slice(0, 64), type: query.get('type')?.slice(0, 64) ?? null } : null,
      /* The hook's own input, on PermissionRequest only: a few words of the tool and its command are kept (`waitingOf`), nothing else. */
      query.get('event') === 'PermissionRequest' ? body : undefined,
    )
    return took ? { status: 204, body: null } : bad('that is not a running session’s own report', 403)
  }

  /* What this module's record says about a place token (protocol 2.4.0): asked by the host, for
     a Kehikot door a session called with it. A program's door, like `/api/state`: the token is a
     pointer to a record, and grants nothing. With `facts=1`, what is known of the conversation
     beside its place (protocol 2.114.0), for the project's notice board. */
  if (path === '/api/kehikot/place' && method === 'GET') {
    const token = query.get('kehikot-place') ?? ''
    if (!PLACE_TOKEN.test(token)) return ok({ ok: true, place: null })
    return ok(await theRuns().recordedPlace(token, query.get('project'), query.get(PLACE_FACTS_PARAM) === '1'))
  }

  /* `agent.delivery` (protocol 2.96.0): the host knocks after it keeps a message in a project, and the
     module delivers to the conversations it runs there that have messages waiting (`messageDelivery`).
     The knock grants nothing: what a session may read is the host's to say when this module asks. */
  if (path === DELIVER_PATH)
    return deliveryReply(method, body, async (project, knock) => {
      /* A session in a turn asks at its next tool call (#558); one at its prompt is typed to, as before. */
      const root = projectRoot(project)
      theRuns().between.knocked(root.ok ? root.value : project)
      /* Only the sessions the knock names are asked about (protocol 2.162.0); none named, every one. */
      return (await theRuns().delivery?.tick(knock.sessions)) ?? 0
    })

  /* `$kehikot-here`, typed by a person in a Codex conversation (see here.ts): the skill
     posts the conversation's own id. A program's door, with no ticket, so the id is a claim, and
     it is believed only for a conversation Codex lists as running in a project the host
     holds. The answer is plain text, which the skill repeats word for word. */
  if (path === '/api/here') {
    if (method !== 'POST') return bad('this door takes POST', 405)
    const runs = theRuns()
    const said = await here((query.get('session') ?? '').slice(0, 64), query.get('say') ?? '', {
      program: PROGRAM,
      showingIn: (project) => runs.showingIn(project),
      knownProjects: () => runs.knownProjects(),
      hostHas: (folder) => hostCheck.says(folder),
      told: (project, assigned) => runs.told(project, assigned),
    })
    return { status: 200, body: null, raw: { bytes: `${said}\n`, type: 'text/plain; charset=utf-8' } }
  }

  /* A session's own hooks, through `context.sh` (see context.ts): at its start and at each prompt,
     what it is to be told of its place and the modules on its kehikko — and the filing of it under
     the place it was started at. A program's door like `/api/state`: what it must carry is the
     session's place token, which this module wrote into that session's own plugin. The answer is
     what Codex reads from a hook, or nothing (204). */
  if (path === '/api/context') {
    if (method !== 'POST') return bad('this door takes POST', 405)
    const said = await theRuns().context(query.get('event') ?? '', (query.get('session') ?? '').slice(0, 64), ticket)
    return said ? { status: 200, body: null, raw: { bytes: JSON.stringify(said), type: 'application/json' } } : { status: 204, body: null }
  }

  /* A session's own shell hook, through `guard.sh` (protocol 2.61.0, see `guard` in context.ts):
     before each command of the session or its subagents, whether a module placed on its kehikko
     guards it. Carries the session's place token like `/api/context`; the hook's input is the body,
     of which only the tool's input is read and none is kept. The answer is what Codex reads from a
     PreToolUse hook, or nothing (204): the command runs as written. */
  if (path === '/api/guard') {
    if (method !== 'POST') return bad('this door takes POST', 405)
    const said = await theRuns().guard((query.get('session') ?? '').slice(0, 64), ticket, body, query.get('direct') === '1')
    /* The session's guards cannot be known yet (Kehikot is restarting): guard.sh asks again rather than let the command through unguarded. */
    if (said === 'unknown') return { status: 503, body: { ok: false, error: 'Kehikot is not answering yet; ask again in a moment.' } }
    return said ? { status: 200, body: null, raw: { bytes: JSON.stringify(said), type: 'application/json' } } : { status: 204, body: null }
  }

  /* Every other door under /api, the read included: see "Reads carry the ticket too". */
  const refused = refuseTicket(ticket, TICKET)
  if (refused) return refused

  /* Where one conversation is, for the page that shows it alone (`agent.tasks`'s view, `/app?session=`, protocol
     2.121.0): ANY conversation this module keeps, by its own id. One running here is attached to; one the record of
     the project the host's greeting names keeps is opened at its place (resumed). A read, through the page's ticket. */
  if (path === '/api/task' && method === 'GET') {
    const session = query.get('session') ?? ''
    if (!PROGRAM.isId(session)) return bad('that is not a session id')
    const run = theRuns().find(session)
    if (run && !run.ended) return ok({ ok: true, at: { running: true } })
    const kept = keptAt(query.get('projectPath'), session)
    return ok({ ok: true, at: kept ? { running: false, ...kept } : null })
  }

  if (path === '/api/place' && method === 'GET') {
    const id = query.get('projectId') ?? ''
    const said = await listing(query.get('projectPath') ?? '', query.get('key') ?? '', undefined, undefined, PROJECT_ID.test(id) ? id : null)
    return said.ok ? ok(said) : bad(said.error)
  }

  /* Bring the entries an older release filed under this kehikko's row number
     across to its key (see `rekey` in record.ts). A write, so a POST: the read
     above never moves anything. */
  if (path === '/api/rekey' && method === 'POST') {
    const said = (typeof body?.kehikko === 'object' && body.kehikko !== null ? body.kehikko : {}) as { key?: unknown; name?: unknown; id?: unknown }
    if (!isKehikkoKey(said.key)) return bad('that is not a kehikko’s key')
    const written = rekey(typeof body?.projectPath === 'string' ? body.projectPath : null, {
      key: said.key,
      name: typeof said.name === 'string' ? said.name.slice(0, 120) : '',
      id: typeof said.id === 'number' && Number.isSafeInteger(said.id) ? said.id : undefined,
    })
    return written.ok ? ok({ ok: true, moved: written.value.moved }) : bad(written.error)
  }

  /* "What this conversation was told" (context.ts): the last notes a conversation of this project was
     given by its hooks, and what was added at prompts since, as plain text for the page to show. A
     person's read, through the page's ticket; no MCP tool reads it. */
  if (path === '/api/told' && method === 'GET') {
    const said = theRuns().toldFor(query.get('projectPath'), (query.get('session') ?? '').slice(0, 64))
    return ok({ ok: true, told: said })
  }

  /* This project's settings for this module: "Resume conversations cut off by a restart". A
     person's, through the page's ticket; no MCP tool reads or changes them. */
  if (path === '/api/settings' && method === 'GET') {
    const root = projectRoot(query.get('projectPath'))
    if (!root.ok) return bad(root.error)
    return ok({ ok: true, settings: readSettings(root.value) })
  }
  if (path === '/api/settings' && method === 'POST') {
    const project = typeof body?.projectPath === 'string' ? body.projectPath : null
    const change = Object.entries(body ?? {}).filter(([key]) => key !== 'projectPath')
    if (!change.length) return bad('say which setting changes: resumeCutOff, model, effort, approvals or folders')
    for (const [key, value] of change) {
      const issue = settingIssue(key, value)
      if (issue) return bad(issue)
    }
    const written = writeSettings(project, { ...readSettings(project), ...Object.fromEntries(change) })
    const root = projectRoot(project)
    if (written.ok && root.ok) theRuns().settingsSaved(root.value)
    return written.ok ? ok({ ok: true, settings: written.value }) : bad(written.error)
  }

  /* End a running session, because a person chose that one. Never asked OF a
     person: nothing is refused for want of one being ended (see live.ts). */
  if (path === '/api/end' && method === 'POST') {
    const id = typeof body?.session === 'string' ? body.session : ''
    if (!PROGRAM.isId(id)) return bad('that is not a session id')
    return ok({ ok: true, ended: theRuns().end(id) })
  }

  /* Resume a running session in its project's new folder, because a person pressed that: the
     folder was renamed while it ran. Refused while it is working (see `restartIn` in live.ts). */
  if (path === '/api/restart' && method === 'POST') {
    const id = typeof body?.session === 'string' ? body.session : ''
    if (!PROGRAM.isId(id)) return bad('that is not a session id')
    const done = theRuns().restartIn(id, body?.why === 'doors' ? 'doors' : body?.why === 'folders' ? 'folders' : 'moved')
    return done === true ? ok({ ok: true }) : bad(done, 409)
  }

  /* A person's say about where a conversation belongs: "Make this the kehikko's own" for the one on
     screen (`own`). `$kehikot-here` assigns through its own door below. */
  if (path === '/api/assign' && method === 'POST') {
    const id = typeof body?.session === 'string' ? body.session : ''
    const key = typeof body?.key === 'string' ? body.key : ''
    const place = readPlaceKey(key)
    if (!PROGRAM.isId(id)) return bad('that is not a session id')
    if (!place) return bad('that is not a place')
    const names = (typeof body?.names === 'object' && body.names !== null ? body.names : {}) as { kehikko?: unknown }
    const written = assign(typeof body?.projectPath === 'string' ? body.projectPath : null, { ...place, ...(typeof names.kehikko === 'string' ? { kehikkoName: names.kehikko.slice(0, 120) } : {}) }, id, { own: body?.own === true })
    if (written.ok) theRuns().recorded()
    return written.ok ? ok({ ok: true }) : bad(written.error)
  }

  /* What this page has on screen: its project, its place, and whether its kehikko has a Codex
     container — what `$kehikot-here` assigns to. Said by the page on every change and as its feed
     opens; kept only while that feed is open. */
  if (path === '/api/showing' && method === 'POST') {
    const page = typeof body?.page === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.page) ? body.page : null
    if (!page) return bad('that is not a page')
    const key = typeof body?.key === 'string' ? body.key : ''
    const place = readPlaceKey(key)
    const root = place ? projectRoot(typeof body?.projectPath === 'string' ? body.projectPath : null) : null
    if (!place || !root?.ok) {
      theRuns().show(page, null)
      return ok({ ok: true, showing: false })
    }
    const names = Array.isArray(body?.partNames) ? body.partNames.slice(0, place.parts.length).map((one) => (typeof one === 'string' ? one.slice(0, 120) : '')) : []
    const kept = theRuns().show(page, {
      projectPath: root.value,
      key,
      place: {
        ...place,
        ...(typeof body?.kehikkoName === 'string' ? { kehikkoName: body.kehikkoName.slice(0, 120) } : {}),
        ...(names.length === place.parts.length && names.every(Boolean) ? { partNames: names } : {}),
      },
      onScreen: body?.onScreen === true,
    })
    /* Not kept when the page's feed is not open: it says it again as the feed opens. */
    return ok({ ok: true, showing: kept })
  }

  /* Which doors a running session would be given now that it was not: the line offering a restart. */
  if (path === '/api/doors' && method === 'GET') {
    const id = query.get('session') ?? ''
    if (!PROGRAM.isId(id)) return bad('that is not a session id')
    return ok({ ok: true, changed: await theRuns().doorsChanged(id) })
  }

  /* Take a session off a place. The session is kept, and so is its transcript:
     it goes back among the ones that can be attached. */
  if (path === '/api/detach' && method === 'POST') {
    const id = typeof body?.session === 'string' ? body.session : ''
    const key = typeof body?.key === 'string' ? body.key : ''
    if (!PROGRAM.isId(id)) return bad('that is not a session id')
    const written = detach(typeof body?.projectPath === 'string' ? body.projectPath : null, key, id)
    return written.ok ? ok({ ok: true }) : bad(written.error)
  }

  return bad('not here', 404)
}

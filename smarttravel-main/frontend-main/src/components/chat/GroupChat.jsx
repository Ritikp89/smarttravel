import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BookOpen, MapPin, MessageSquare, Plus, Search, Send, Users, Wallet, SearchCheck, PiggyBank } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../../context/authContext'
import { useLanguage } from '../../context/LanguageContext'
import { groupChatApi } from '../../services/api'
import { Empty, ErrorBox, formatDate, PageHeader, Spinner } from '../ui'

const displayName = (user, t = (text) => text) => user?.name || t('Traveler')
const CHAT_LINK = /(https?:\/\/[^\s]+|\/(?:trips|explore)\/[^\s]+)/g

function Avatar({ user, size = 'sm' }) {
  const { t } = useLanguage()
  const initials = displayName(user, t)
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-paper',
        size === 'lg' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs'
      )}
      style={{ backgroundColor: user?.avatarColor || '#c9532a' }}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}

function Message({ message, own }) {
  const { locale, t } = useLanguage()
  const content = message.content.split(CHAT_LINK).map((part, index) => {
    if (/^https?:\/\//i.test(part)) {
      const label = part.includes('google.com/maps') ? t('Open map') : t('Open shared link')
      return <a key={`${part}-${index}`} href={part} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">{label}</a>
    }
    if (/^\/(?:trips|explore)\//.test(part)) {
      const label = part.includes('/split')
        ? t('Open cost split')
        : part.includes('tab=budget')
          ? t('Open trip budget')
          : part.startsWith('/explore/')
            ? t('View destination')
            : t('Open trip plan')
      return <Link key={`${part}-${index}`} to={part} className="font-medium underline underline-offset-2">{label}</Link>
    }
    return <span key={index}>{part}</span>
  })

  return (
    <div className={clsx('flex items-end gap-2', own ? 'justify-end' : 'justify-start')}>
      {!own && <Avatar user={message.sender} />}
      <div className={clsx('max-w-[82%] sm:max-w-[70%]', own && 'text-right')}>
        {!own && <p className="mb-1 px-1 text-xs text-stone">{displayName(message.sender, t)}</p>}
        <p
          className={clsx(
            'whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm',
            own ? 'rounded-br-md bg-ink text-paper' : 'rounded-bl-md border border-sand bg-white text-ink'
          )}
        >
          {content}
        </p>
        <time className="mt-1 block px-1 text-[10px] text-stone" dateTime={message.createdAt}>
          {formatDate(message.createdAt, 'MMM d, p', locale)}
        </time>
      </div>
      {own && <Avatar user={message.sender} />}
    </div>
  )
}

export default function GroupChat() {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedRoomId = searchParams.get('trip') || ''
  const [rooms, setRooms] = useState(null)
  const [roomsError, setRoomsError] = useState(null)
  const [roomsRefresh, setRoomsRefresh] = useState(0)
  const [messageState, setMessageState] = useState({ roomId: '', items: [], error: null })
  const [messageText, setMessageText] = useState('')
  const [roomQuery, setRoomQuery] = useState('')
  const [sending, setSending] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState(null)
  const [inviteNotice, setInviteNotice] = useState('')
  const endRef = useRef(null)

  useEffect(() => {
    let active = true
    groupChatApi
      .rooms()
      .then((availableRooms) => {
        if (!active) return
        setRooms(availableRooms)
        setRoomsError(null)
      })
      .catch((error) => {
        if (active) setRoomsError(error)
      })

    return () => {
      active = false
    }
  }, [roomsRefresh])

  useEffect(() => {
    const timer = window.setInterval(() => setRoomsRefresh((current) => current + 1), 12000)
    return () => window.clearInterval(timer)
  }, [])

  const selectedRoomId = useMemo(() => {
    if (!rooms) return ''
    if (requestedRoomId && rooms.some((room) => room._id === requestedRoomId)) return requestedRoomId
    return rooms[0]?._id || ''
  }, [rooms, requestedRoomId])
  const messages = useMemo(
    () => (messageState.roomId === selectedRoomId ? messageState.items : []),
    [messageState, selectedRoomId]
  )
  const messagesError = messageState.roomId === selectedRoomId ? messageState.error : null

  const activeRoom = useMemo(
    () => rooms?.find((room) => room._id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  )
  const visibleRooms = useMemo(() => {
    const query = roomQuery.trim().toLowerCase()
    if (!query) return rooms || []
    return (rooms || []).filter((room) => [
      room.title,
      room.destination?.name,
      room.destination?.country,
      room.owner?.name,
      ...(room.members || []).map((member) => member.name),
    ].some((value) => value?.toLowerCase().includes(query)))
  }, [rooms, roomQuery])

  useEffect(() => {
    if (!selectedRoomId) return undefined

    let active = true
    let loading = false
    const refresh = async () => {
      if (loading) return
      loading = true
      try {
        const latest = await groupChatApi.messages(selectedRoomId)
        if (active) {
          setMessageState((current) => {
            const unchanged =
              current.roomId === selectedRoomId &&
              current.error === null &&
              current.items.length === latest.length &&
              current.items.at(-1)?._id === latest.at(-1)?._id
            return unchanged ? current : { roomId: selectedRoomId, items: latest, error: null }
          })
        }
      } catch (error) {
        if (active) {
          setMessageState((current) => ({
            roomId: selectedRoomId,
            items: current.roomId === selectedRoomId ? current.items : [],
            error,
          }))
        }
      } finally {
        loading = false
      }
    }

    refresh()
    const timer = window.setInterval(refresh, 4000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [selectedRoomId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, selectedRoomId])

  const selectRoom = (id) => {
    setRooms((current) => current?.map((room) => (
      room._id === id ? { ...room, unreadCount: 0 } : room
    )))
    setSearchParams({ trip: id }, { replace: true })
  }

  const sendContent = async (rawContent) => {
    const content = rawContent.trim()
    if (!content || sending || !selectedRoomId) return

    setSending(true)
    try {
      const saved = await groupChatApi.sendMessage(selectedRoomId, content)
      setMessageState((current) => {
        const currentMessages = current.roomId === selectedRoomId ? current.items : []
        return {
          roomId: selectedRoomId,
          items: currentMessages.some((message) => message._id === saved._id)
            ? currentMessages
            : [...currentMessages, saved],
          error: null,
        }
      })
      setMessageText('')
    } catch (error) {
      setMessageState({ roomId: selectedRoomId, items: messages, error })
    } finally {
      setSending(false)
    }
  }

  const send = async (event) => {
    event.preventDefault()
    await sendContent(messageText)
  }

  const shareLocation = () => {
    const destination = activeRoom?.destination
    if (!destination) return
    const { lat, lng } = destination.coordinates || {}
    const hasCoordinates = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && (Number(lat) !== 0 || Number(lng) !== 0)
    const query = hasCoordinates
      ? `${lat},${lng}`
      : [destination.name, destination.country].filter(Boolean).join(', ')
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    sendContent(`${t('Destination location')}: ${mapUrl}`)
  }

  const shareTripPlan = () => {
    if (activeRoom) sendContent(`${t('Shared trip plan')}: /trips/${activeRoom._id}`)
  }

  const shareBudget = () => {
    if (!activeRoom) return
    sendContent(`${t('Budget discussion')}: /trips/${activeRoom._id}?tab=budget · /trips/${activeRoom._id}/split`)
  }

  const invite = async (event) => {
    event.preventDefault()
    if (!inviteEmail.trim() || inviting || !activeRoom) return

    setInviting(true)
    setInviteError(null)
    setInviteNotice('')
    try {
      await groupChatApi.inviteMember(activeRoom._id, inviteEmail)
      setInviteEmail('')
      setInviteNotice('Traveler added to the group chat.')
      setRoomsRefresh((current) => current + 1)
    } catch (error) {
      setInviteError(error)
    } finally {
      setInviting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader
        eyebrow="Travel together"
        title="Group chat"
        aside={<Link to="/trips/new" className="btn-primary"><Plus size={16} /> {t('Create group trip')}</Link>}
      >
        A separate space to coordinate with everyone on a trip.
      </PageHeader>

      {roomsError && rooms && <div className="mb-4"><ErrorBox error={roomsError} onRetry={() => setRoomsRefresh((current) => current + 1)} /></div>}
      {!rooms ? (
        roomsError
          ? <ErrorBox error={roomsError} onRetry={() => setRoomsRefresh((current) => current + 1)} />
          : <Spinner label="Loading your group chats…" />
      ) : rooms.length === 0 ? (
        <Empty title="No group chats yet" illustration="💬" action={<Link to="/trips/new" className="btn-primary"><Plus size={16} /> {t('Create group trip')}</Link>}>
          Group chats belong to trips. Create a trip to open its shared conversation, then invite travelers.
        </Empty>
      ) : (
        <section className="depth-panel grid min-h-[620px] overflow-hidden rounded-2xl border border-sand/70 bg-white/80 md:h-[78vh] md:max-h-[900px] md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="border-b border-sand/70 bg-cream/50 md:flex md:min-h-0 md:flex-col md:overflow-hidden md:border-b-0 md:border-r">
            <div className="flex items-center justify-between border-b border-sand/70 px-4 py-4">
              <div>
                <h2 className="font-semibold">{t('Your trip groups')}</h2>
                <p className="mt-0.5 text-xs text-stone">{rooms.length} {t(rooms.length === 1 ? 'conversation' : 'conversations')}</p>
              </div>
              <Link to="/trips/new" className="grid h-9 w-9 place-items-center rounded-full bg-white text-clay-700 hover:bg-cream" aria-label={t('Create group trip')}>
                <Plus size={17} />
              </Link>
            </div>
            <label className="relative block px-3 pt-3">
              <Search size={15} className="absolute left-6 top-1/2 mt-1.5 -translate-y-1/2 text-stone" />
              <input
                type="search"
                className="input !pl-9 !py-2 text-sm"
                value={roomQuery}
                onChange={(event) => setRoomQuery(event.target.value)}
                placeholder={t('Search trip groups')}
                aria-label={t('Search trip groups')}
              />
            </label>
            <div className="flex gap-2 overflow-x-auto p-3 md:block md:min-h-0 md:flex-1 md:space-y-1 md:overflow-x-hidden md:overflow-y-auto">
              {visibleRooms.map((room) => (
                <button
                  key={room._id}
                  type="button"
                  onClick={() => selectRoom(room._id)}
                  className={clsx(
                    'min-w-52 rounded-xl p-3 text-left transition md:w-full',
                    selectedRoomId === room._id ? 'bg-ink text-paper' : 'hover:bg-white'
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="block truncate text-sm font-semibold">{room.title || room.destination?.name || t('Trip chat')}</span>
                    {room._id !== selectedRoomId && room.unreadCount > 0 && (
                      <span className={clsx('grid min-h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[10px] font-semibold', selectedRoomId === room._id ? 'bg-paper text-ink' : 'bg-clay-600 text-white')} aria-label={t('{count} unread messages', { count: room.unreadCount })}>
                        {room.unreadCount > 99 ? '99+' : room.unreadCount}
                      </span>
                    )}
                  </span>
                  <span className={clsx('mt-1 block truncate text-xs', selectedRoomId === room._id ? 'text-paper/70' : 'text-stone')}>
                    {room.destination?.name}{room.destination?.country ? `, ${room.destination.country}` : ''}
                  </span>
                  <span className={clsx('mt-2 flex items-center gap-1 text-[11px]', selectedRoomId === room._id ? 'text-paper/70' : 'text-stone')}>
                    <Users size={12} /> {(room.members?.length || 0) + 1} {t('travelers')}
                  </span>
                </button>
              ))}
              {visibleRooms.length === 0 && <p className="px-2 py-4 text-xs text-stone">{t('No groups match that search.')}</p>}
            </div>
          </aside>

          {activeRoom ? (
            <div className="flex min-h-[620px] min-w-0 flex-col">
              <header className="border-b border-sand/70 px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-semibold">{activeRoom.title || activeRoom.destination?.name || t('Trip chat')}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-stone">
                      <Users size={13} /> {activeRoom.owner?.name || t('Trip owner')} {t('and')} {activeRoom.members?.length || 0} {t('invited')}
                    </p>
                  </div>
                  <Link to={`/trips/${activeRoom._id}`} className="btn-secondary !py-1.5">
                    <BookOpen size={15} /> {t('Open trip plan')}
                  </Link>
                  <Link to={`/trips/${activeRoom._id}/split`} className="btn-secondary !py-1.5">
                    <Wallet size={15} /> {t('Split costs')}
                  </Link>
                  <Link to={`/trips/${activeRoom._id}/prices`} className="btn-secondary !py-1.5">
                    <SearchCheck size={15} /> {t('Price watch')}
                  </Link>
                  <Link to={`/trips/${activeRoom._id}/savings`} className="btn-secondary !py-1.5">
                    <PiggyBank size={15} /> {t('Savings plan')}
                  </Link>
                  {activeRoom.isOwner && (
                    <details className="group relative">
                      <summary className="btn-secondary !py-1.5 list-none [&::-webkit-details-marker]:hidden">
                        <Plus size={15} /> {t('Invite')}
                      </summary>
                      <form onSubmit={invite} className="absolute right-0 z-10 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-sand bg-paper p-4 shadow-lift">
                        <label htmlFor="invite-email" className="label">{t('Invite by account email')}</label>
                        <div className="flex gap-2">
                          <input
                            id="invite-email"
                            type="email"
                            className="input !py-2"
                            value={inviteEmail}
                            onChange={(event) => setInviteEmail(event.target.value)}
                            placeholder="traveler@example.com"
                            required
                          />
                          <button type="submit" className="btn-primary !px-3" disabled={inviting}>
                            {inviting ? '…' : t('Add')}
                          </button>
                        </div>
                        <p className="mt-2 text-[11px] text-stone">{t('They need an account to join this trip chat.')}</p>
                        {inviteError && <p className="mt-2 text-xs text-clay-700">{t(inviteError.message)}</p>}
                        {inviteNotice && <p className="mt-2 text-xs text-moss-700">{t(inviteNotice)}</p>}
                      </form>
                    </details>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[activeRoom.owner, ...(activeRoom.members || [])].map((member) => (
                    <span key={member._id} className="inline-flex items-center gap-1.5 rounded-full bg-cream px-2 py-1 text-xs text-soot">
                      <Avatar user={member} />
                      {displayName(member, t)}
                    </span>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2" aria-label={t('Share trip details')}>
                  <button type="button" className="btn-secondary !py-1.5" onClick={shareLocation} disabled={!activeRoom.destination}>
                    <MapPin size={14} /> {t('Share location')}
                  </button>
                  <button type="button" className="btn-secondary !py-1.5" onClick={shareTripPlan}>
                    <BookOpen size={14} /> {t('Share itinerary')}
                  </button>
                  <button type="button" className="btn-secondary !py-1.5" onClick={shareBudget}>
                    <Wallet size={14} /> {t('Discuss budget')}
                  </button>
                </div>
              </header>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6" role="log" aria-live="polite" aria-relevant="additions">
                {messagesError && <ErrorBox error={messagesError} />}
                {messages.length === 0 && !messagesError ? (
                  <div className="flex h-full min-h-56 flex-col items-center justify-center text-center">
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-cream text-clay-600"><MessageSquare size={20} /></span>
                    <h3 className="mt-3 font-semibold">{t('Start the conversation')}</h3>
                    <p className="mt-1 text-sm text-stone">{t('Share plans, questions, and updates with the group.')}</p>
                  </div>
                ) : (
                  messages.map((message) => (
                    <Message key={message._id} message={message} own={String(message.sender?._id) === String(user?._id)} />
                  ))
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={send} className="flex items-end gap-2 border-t border-sand/70 p-3 sm:p-4">
                <textarea
                  className="input min-h-11 max-h-32 resize-y !py-2.5"
                  value={messageText}
                  onChange={(event) => setMessageText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      send(event)
                    }
                  }}
                  placeholder={t('Message the trip group…')}
                  aria-label={t('Message the trip group')}
                  maxLength={2000}
                  rows={1}
                />
                <button type="submit" className="btn-primary !h-11 !w-11 !shrink-0 !px-0" disabled={sending || !messageText.trim()} aria-label={t('Send message')}>
                  <Send size={16} />
                </button>
              </form>
            </div>
          ) : (
            <div className="flex min-h-[620px] items-center justify-center text-sm text-stone">{t('Choose a trip group to open its chat.')}</div>
          )}
        </section>
      )}
    </div>
  )
}

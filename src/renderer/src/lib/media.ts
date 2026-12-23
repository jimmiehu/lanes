import { extOf, nameOf, type MediaRef } from '../../../shared/media'
import { t } from '../../../shared/i18n'
import { openWritten } from './openFile'

/*
 * A FILE A NOTE EMBEDS, DRAWN — one drawing for READ and WRITE alike.
 *
 * READ draws it in a React block (Doc's MediaEmbed) and WRITE in a CodeMirror
 * widget under its line (editorLive's MediaWidget); both hand this a box and
 * get the same thing in it, so the two surfaces never disagree about a
 * picture. Plain DOM for that reason: a widget is not a React tree.
 *
 *  - a picture, a sound or a film: from `lanes-media:`, main's own scheme
 *    for the vault (src/main/media.ts), found as main finds it;
 *  - a document — or a picture or film this Mac cannot draw: a card that
 *    opens it in its own app;
 *  - a picture on the web: a link to it, opened in the browser, never
 *    fetched — Lanes makes no network calls;
 *  - nowhere: says so, quietly.
 */

export interface MediaOpts {
  /** The note it is in: where a path that starts beside the note starts. */
  note: string
  /** A click on a picture — WRITE's, which puts the caret on its line. */
  onPick?: (e: MouseEvent) => void
  /** Its height changed — a picture arrived, or a card took its place. */
  onSize?: () => void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/** "640 B", "84 KB", "2.3 MB" — a photo's, a film's or a PDF's size. */
function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** A card for a file opened in its own app: what it is, its name, its size. */
function card(name: string, path: string, size: number | null, note: string): HTMLElement {
  const b = el('button', 'lanes-media-file')
  b.type = 'button'
  b.dataset.mediaFile = path
  b.title = t('Open “{name}” in its own app', { name })
  b.append(
    el('span', 'lanes-media-kind', (extOf(name) || t('file')).toUpperCase()),
    el('span', 'lanes-media-name', name),
    ...(size !== null ? [el('span', 'lanes-media-size', sizeLabel(size))] : []),
    el('span', 'lanes-media-open', t('Open'))
  )
  b.addEventListener('mousedown', (e) => e.stopPropagation())
  b.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    void openWritten(path, note)
  })
  return b
}

/** A quiet line in the picture's place: still looking, or not there. */
const said = (text: string): HTMLElement => el('div', 'lanes-media-said', text)

/**
 * Draws `ref` into `host`, as the note `opts.note` embeds it. Returns what
 * takes it down again; nothing arriving after that is drawn.
 */
export function mountMedia(host: HTMLElement, ref: MediaRef, opts: MediaOpts): () => void {
  let live = true
  host.classList.add('lanes-media')
  host.dataset.embed = '1'
  host.dataset.media = ref.target
  host.replaceChildren()
  const name = nameOf(ref.target)
  const sized = (): void => {
    if (live) opts.onSize?.()
  }

  if (ref.web) {
    let site = ref.target
    try {
      site = new URL(ref.target).host
    } catch {
      /* the address as written */
    }
    const a = el('a', 'lanes-media-web')
    a.href = ref.target
    a.target = '_blank'
    a.rel = 'noreferrer'
    a.dataset.mediaWeb = '1'
    a.title = t('A picture on the web. Lanes does not load it; a click opens it in your browser.')
    a.append(el('span', 'lanes-media-kind', t('web')), el('span', 'lanes-media-name', ref.alt || name || site), el('span', 'lanes-media-size', site))
    a.addEventListener('mousedown', (e) => e.stopPropagation())
    host.append(a)
    return () => {
      live = false
    }
  }

  const picture = (src: string, onFail: () => void): void => {
    const img = el('img', 'lanes-media-img')
    img.alt = ref.alt || name
    img.draggable = false
    img.decoding = 'async'
    if (ref.width) img.style.width = `${ref.width}px`
    img.addEventListener('load', sized)
    img.addEventListener('error', onFail)
    if (opts.onPick) {
      img.addEventListener('mousedown', (e) => e.preventDefault())
      img.addEventListener('click', (e) => opts.onPick?.(e))
    }
    host.replaceChildren(img)
    img.src = src
  }

  if (/^data:image\//i.test(ref.target)) {
    picture(ref.target, () => {
      host.replaceChildren(said(t('This picture could not be drawn.')))
      sized()
    })
    return () => {
      live = false
    }
  }

  host.append(said(t('Loading {label}…', { label: name })))
  void window.lanes.mediaFind(ref.target, opts.note).then((got) => {
    if (!live) return
    if (!got) {
      host.replaceChildren(said(t('Could not find “{label}”.', { label: name })))
      sized()
      return
    }
    const fallBack = (): void => {
      if (!live) return
      host.replaceChildren(card(nameOf(got.path), got.path, got.size, opts.note))
      sized()
    }
    if (got.kind === 'file' || !got.url) return fallBack()
    if (got.kind === 'image') return picture(got.url, fallBack)
    const player = el(got.kind === 'audio' ? 'audio' : 'video', got.kind === 'audio' ? 'lanes-media-audio' : 'lanes-media-video')
    player.controls = true
    player.preload = 'metadata'
    if (player instanceof HTMLVideoElement) {
      player.playsInline = true
      if (ref.width) player.style.width = `${ref.width}px`
      player.addEventListener('loadedmetadata', sized)
    }
    player.addEventListener('error', fallBack)
    player.addEventListener('mousedown', (e) => e.stopPropagation())
    player.src = got.url
    host.replaceChildren(player)
    sized()
  })
  return () => {
    live = false
    // A film or a sound still playing stops with its block.
    for (const p of host.querySelectorAll('audio, video')) (p as HTMLMediaElement).pause()
  }
}


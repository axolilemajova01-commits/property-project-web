import { useState } from 'react'
import { ChevronLeft, ChevronRight, Upload } from 'lucide-react'
import { photoLimits, type ManagedPhoto } from './shared'
import { Photo } from './ui'

/** One large photo with the rest underneath. With a single photo it is just the photo. */
export function Gallery({ photos, name }: { photos: string[]; name: string }) {
  const [picked, setPicked] = useState(0)
  const index = Math.min(picked, Math.max(0, photos.length - 1))
  if (photos.length < 2)
    return <Photo src={photos[0] ?? ''} alt={name} sizes="(max-width: 740px) 100vw, 860px" />
  const step = (delta: number) => setPicked((index + delta + photos.length) % photos.length)
  return (
    <section className="gallery" aria-label={'Photos of ' + name}>
      <div className="gallery-main">
        <Photo
          src={photos[index]}
          alt={name + ', photo ' + (index + 1) + ' of ' + photos.length}
          sizes="(max-width: 740px) 100vw, 860px"
        />
        <div className="gallery-steps">
          <button type="button" className="icon-button" aria-label="Previous photo" onClick={() => step(-1)}>
            <ChevronLeft size={20} />
          </button>
          <span aria-live="polite">
            {index + 1} of {photos.length}
          </span>
          <button type="button" className="icon-button" aria-label="Next photo" onClick={() => step(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <ul>
        {photos.map((photo, i) => (
          <li key={photo}>
            <button
              type="button"
              aria-label={'Show photo ' + (i + 1)}
              aria-current={i === index}
              onClick={() => setPicked(i)}
            >
              <Photo src={photo} alt="" sizes="120px" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Why a chosen file can't be uploaded, or '' if it can. The API checks again. */
function problemWith(file: File) {
  if (!photoLimits.types.includes(file.type)) return file.name + ': use a JPG, PNG or WebP photo.'
  if (file.size > photoLimits.maxBytes) return file.name + ': this photo is over 10 MB.'
  return ''
}

/** Lets a provider add, order and remove one set of photos: the property's, or a room type's. */
export function PhotoManager({
  title,
  help,
  photos,
  max,
  upload,
  reorder,
  remove,
}: {
  title: string
  help: string
  photos: ManagedPhoto[]
  max: number
  upload: (file: File) => Promise<unknown>
  reorder: (photoIds: string[]) => Promise<unknown>
  remove: (photoId: string) => Promise<unknown>
}) {
  const [progress, setProgress] = useState('')
  const [problems, setProblems] = useState<string[]>([])
  const [removing, setRemoving] = useState('')
  const [dragging, setDragging] = useState(false)
  const busy = progress !== ''
  const space = max - photos.length

  async function add(files: File[]) {
    if (busy || !files.length) return
    const found = files.map(problemWith).filter(Boolean)
    const good = files.filter(file => !problemWith(file))
    if (good.length > space) found.push('There was space for ' + space + ' more, so the rest weren’t added.')
    const sending = good.slice(0, space)
    for (const [i, file] of sending.entries()) {
      setProgress('Uploading ' + (i + 1) + ' of ' + sending.length + '…')
      try {
        await upload(file)
      } catch (error) {
        found.push(file.name + ': ' + (error instanceof Error ? error.message : 'could not be uploaded.'))
      }
    }
    setProgress('')
    setProblems(found)
  }
  async function change(action: () => Promise<unknown>) {
    if (busy) return
    setProgress('Saving…')
    setProblems([])
    try {
      await action()
    } catch (error) {
      setProblems([error instanceof Error ? error.message : 'Could not save your change. Try again.'])
    } finally {
      setProgress('')
      setRemoving('')
    }
  }
  function place(from: number, to: number) {
    const ids = photos.map(photo => photo.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    void change(() => reorder(ids))
  }

  return (
    <section className="panel photo-manager">
      <div>
        <h2>{title}</h2>
        <p>{help}</p>
        <p>
          {photos.length} of {max} added
        </p>
      </div>
      {photos.length > 0 && (
        <ul className="photo-tiles">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <Photo src={photo.url} alt={title + ' ' + (i + 1)} sizes="300px" />
              {i === 0 ? (
                <b>Main photo</b>
              ) : (
                <button type="button" className="plain" disabled={busy} onClick={() => place(i, 0)}>
                  Make main photo
                </button>
              )}
              <div className="actions">
                {removing === photo.id ? (
                  <>
                    <button
                      type="button"
                      className="outline"
                      autoFocus
                      disabled={busy}
                      onClick={() => void change(() => remove(photo.id))}
                    >
                      Yes, remove
                    </button>
                    <button type="button" className="plain" onClick={() => setRemoving('')}>
                      Keep
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'Move photo ' + (i + 1) + ' earlier'}
                      disabled={busy || i === 0}
                      onClick={() => place(i, i - 1)}
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'Move photo ' + (i + 1) + ' later'}
                      disabled={busy || i === photos.length - 1}
                      onClick={() => place(i, i + 1)}
                    >
                      <ChevronRight size={18} />
                    </button>
                    <button
                      type="button"
                      className="plain"
                      disabled={busy}
                      onClick={() => setRemoving(photo.id)}
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {space > 0 ? (
        <label
          className={'photo-drop' + (dragging ? ' dragging' : '')}
          onDragOver={event => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => {
            event.preventDefault()
            setDragging(false)
            void add([...event.dataTransfer.files])
          }}
        >
          <input
            className="visually-hidden"
            type="file"
            multiple
            accept={photoLimits.types.join(',')}
            disabled={busy}
            onChange={event => {
              const files = [...(event.target.files ?? [])]
              event.target.value = '' // So the same file can be chosen again.
              void add(files)
            }}
          />
          <Upload size={22} aria-hidden="true" />
          <span>
            <b>{progress || 'Choose photos'}</b>
            <small>or drag them here. JPG, PNG or WebP, up to 10 MB each.</small>
          </span>
        </label>
      ) : (
        <p>That’s the most you can have here. Remove one to add another.</p>
      )}
      <p className="visually-hidden" role="status">
        {progress}
      </p>
      {problems.length > 0 && (
        <div role="alert" className="error">
          {problems.map(problem => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
      )}
    </section>
  )
}
